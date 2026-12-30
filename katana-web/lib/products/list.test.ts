import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { product: { count: vi.fn(), findMany: vi.fn() } } }));

import { prisma } from "@/lib/prisma";
import { getOwnProductList, hasHiddenProducts } from "./list";
import type { ProductListParams } from "./listParams";

const mockedCount = vi.mocked(prisma.product.count);
const mockedFindMany = vi.mocked(prisma.product.findMany);
const DEFAULTS: ProductListParams = {
  q: "", status: null, categoryId: null, swordEraId: null, sort: "created_desc", page: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockedCount.mockResolvedValue(120);
  mockedFindMany.mockResolvedValue([]);
});

describe("getOwnProductList", () => {
  it("条件がなければ、自店の商品（非表示を除く）を新しい順に50件読む", async () => {
    await expect(getOwnProductList("shop-a", DEFAULTS)).resolves.toEqual({ products: [], total: 120, page: 1, totalPages: 3 });

    expect(mockedCount).toHaveBeenCalledWith({ where: { shopId: "shop-a", deletedAt: null } });
    expect(mockedFindMany.mock.calls[0][0]).toMatchObject({
      where: { shopId: "shop-a", deletedAt: null }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: 0, take: 50,
    });
  });

  it("検索（管理番号か品名）と絞り込みは、店舗の条件に AND で加える。件数と一覧で同じ条件を使う", async () => {
    await getOwnProductList("shop-a", { ...DEFAULTS, q: "a-0", status: "ACTIVE", categoryId: "category-1", swordEraId: "era-1" });

    const where = {
      shopId: "shop-a",
      deletedAt: null,
      status: "ACTIVE",
      categoryId: "category-1",
      swordEraId: "era-1",
      OR: [
        { productCode: { contains: "a-0", mode: "insensitive" } },
        { title: { contains: "a-0", mode: "insensitive" } },
      ],
    };
    expect(mockedCount).toHaveBeenCalledWith({ where });
    expect(mockedFindMany.mock.calls[0][0]?.where).toEqual(where);
  });

  it("状態に HIDDEN を選ぶと、状態によらず非表示の商品だけを読む", async () => {
    const row = { id: "p-1", productCode: "A-001", title: "無銘", price: null, status: "SOLD" };
    mockedFindMany.mockResolvedValue([{ ...row, deletedAt: new Date() }] as never);

    const { products } = await getOwnProductList("shop-a", { ...DEFAULTS, status: "HIDDEN" });

    expect(mockedCount).toHaveBeenCalledWith({ where: { shopId: "shop-a", deletedAt: { not: null } } });
    expect(mockedFindMany.mock.calls[0][0]?.where).toEqual({ shopId: "shop-a", deletedAt: { not: null } });
    expect(products).toEqual([{ ...row, isHidden: true }]);
  });

  it.each(["price_asc", "price_desc"] as const)("%s では、価格のない商品を最後に置く", async (sort) => {
    await getOwnProductList("shop-a", { ...DEFAULTS, sort });

    expect(mockedFindMany.mock.calls[0][0]?.orderBy).toEqual([
      { price: { sort: sort === "price_asc" ? "asc" : "desc", nulls: "last" } },
      { id: "asc" },
    ]);
  });

  it("範囲を超えるページは最後のページに、0件なら1ページ目にする", async () => {
    await expect(getOwnProductList("shop-a", { ...DEFAULTS, page: 99 })).resolves.toMatchObject({ page: 3 });
    expect(mockedFindMany.mock.calls[0][0]?.skip).toBe(100);

    mockedCount.mockResolvedValue(0);
    await expect(getOwnProductList("shop-a", { ...DEFAULTS, page: 99 })).resolves.toMatchObject({ page: 1, totalPages: 1 });
  });
});

it.each([
  [0, false],
  [1, true],
])("hasHiddenProducts：自店の非表示の商品が %i 件なら %s", async (count, expected) => {
  mockedCount.mockResolvedValue(count);

  await expect(hasHiddenProducts("shop-a")).resolves.toBe(expected);
  expect(mockedCount).toHaveBeenCalledWith({ where: { shopId: "shop-a", deletedAt: { not: null } }, take: 1 });
});
