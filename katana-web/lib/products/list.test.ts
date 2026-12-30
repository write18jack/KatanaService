import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { product: { count: vi.fn(), findMany: vi.fn() } } }));

import { prisma } from "@/lib/prisma";
import { getOwnProductList } from "./list";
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
