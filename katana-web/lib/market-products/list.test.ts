import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: vi.fn(), product: { findMany: vi.fn() } } }));

import { prisma } from "@/lib/prisma";
import { getMarketProductList } from "./list";
import type { MarketProductListParams } from "./listParams";

const mockedQueryRaw = vi.mocked(prisma.$queryRaw);
const mockedFindMany = vi.mocked(prisma.product.findMany);
const DEFAULTS: MarketProductListParams = {
  filters: {}, q: "", status: "ACTIVE", minPrice: null, maxPrice: null, sort: "listed_desc", page: 1,
};

const row = (id: string, shopId: string) => ({
  id, shopId, title: `品名 ${id}`, status: "ACTIVE", price: 1000,
  category: { name: "刀" }, swordEra: { name: "新刀" }, maker: null, grade: { name: "特別保存刀剣" },
  bladeLength: new Prisma.Decimal("70.5"), listedAt: new Date("2026-11-30T15:00:00Z"),
});

function mockRead(total: number, ids: string[], rows: unknown[]) {
  mockedQueryRaw.mockResolvedValueOnce([{ total }]).mockResolvedValueOnce(ids.map((id) => ({ id })));
  mockedFindMany.mockResolvedValue(rows as never);
}

/** n 回目の $queryRaw の SQL（空白をまとめたもの）と、渡した値 */
function query(n: number) {
  const [strings, ...values] = mockedQueryRaw.mock.calls[n] as unknown as [TemplateStringsArray, ...unknown[]];
  const built = Prisma.sql(strings, ...values);
  return { sql: built.sql.replace(/\s+/g, " ").trim(), values: built.values };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("getMarketProductList", () => {
  it("件数と一覧の両方で、無効な店舗と非表示の商品を除き、販売中の商品だけを読む", async () => {
    mockRead(0, [], []);
    await getMarketProductList("shop-a", DEFAULTS);

    for (const n of [0, 1]) {
      expect(query(n).sql).toContain('WHERE s."isActive" = true AND p.status = ?::"ProductStatus" AND p."deletedAt" IS NULL');
      expect(query(n).values[0]).toBe("ACTIVE");
      expect(query(n).sql).not.toMatch(/strpos|p\.price >=|p\.price <=/);
    }
    expect(mockedFindMany.mock.calls[0][0]?.where).toEqual({ id: { in: [] }, deletedAt: null, shop: { isActive: true } });
  });

  it("条件はすべて値として渡し、件数と一覧で同じ条件を使う。検索の対象は品名だけ", async () => {
    mockRead(0, [], []);
    await getMarketProductList("shop-a", {
      ...DEFAULTS, filters: { categoryId: "category-1" }, q: "100%'_", status: "SOLD", minPrice: 0, maxPrice: 500,
    });

    const values = ["SOLD", "category-1", "100%'_", 0, 500];
    expect(query(0).values).toEqual(values);
    expect(query(1).values).toEqual([...values, 50, 0]);
    for (const n of [0, 1]) {
      expect(query(n).sql).toContain(
        'AND p."categoryId" = ? AND strpos(lower(p.title), lower(?)) > 0 AND p.price >= ? AND p.price <= ?',
      );
      expect(query(n).sql).not.toContain("productCode");
    }
  });

  it.each([
    ["listed_desc", `ORDER BY date_trunc('month', p."listedAt" + INTERVAL '9 hours') DESC NULLS LAST, p.id ASC`],
    ["price_asc", "ORDER BY p.price ASC NULLS LAST, p.id ASC"],
    ["price_desc", "ORDER BY p.price DESC NULLS LAST, p.id ASC"],
  ] as const)("%s の並び順（掲載の順は年月まで。同じ値は id の順）", async (sort, orderBy) => {
    mockRead(0, [], []);
    await getMarketProductList("shop-a", { ...DEFAULTS, sort });

    expect(query(1).sql).toContain(orderBy);
  });

  it("画面に送る項目を固定する。店舗・管理番号・人・正確な日時を含めない", async () => {
    // 読み取りの順は、findMany の順ではなく、並べ替えた id の順にする
    mockRead(2, ["p-2", "p-1"], [row("p-1", "shop-a"), row("p-2", "shop-b")]);
    const result = await getMarketProductList("shop-a", DEFAULTS);

    const item = {
      status: "ACTIVE", price: 1000, category: "刀", swordEra: "新刀", maker: null, grade: "特別保存刀剣",
      bladeLength: 70.5, listedMonth: "2026/12",
    };
    expect(result).toStrictEqual({
      products: [
        { id: "p-2", title: "品名 p-2", ...item, isOwn: false },
        { id: "p-1", title: "品名 p-1", ...item, isOwn: true },
      ],
      total: 2, page: 1, totalPages: 1,
    });
    expect(Object.keys(mockedFindMany.mock.calls[0][0]?.select ?? {}).sort()).toEqual([
      "bladeLength", "category", "grade", "id", "listedAt", "maker", "price", "shopId", "status", "swordEra", "title",
    ]);
  });

  it("読み取りの間に見られなくなった商品は、出さない", async () => {
    mockRead(2, ["p-1", "p-2"], [row("p-2", "shop-b")]);

    const { products } = await getMarketProductList("shop-a", DEFAULTS);
    expect(products.map(({ id }) => id)).toEqual(["p-2"]);
  });

  it("範囲を超えるページは最後のページに、0件なら1ページ目にする", async () => {
    mockRead(120, [], []);
    await expect(getMarketProductList("shop-a", { ...DEFAULTS, page: 99 })).resolves.toMatchObject({ page: 3, totalPages: 3 });
    expect(query(1).values.slice(-2)).toEqual([50, 100]);

    mockRead(0, [], []);
    await expect(getMarketProductList("shop-a", { ...DEFAULTS, page: 99 })).resolves.toMatchObject({ page: 1, totalPages: 1 });
  });
});
