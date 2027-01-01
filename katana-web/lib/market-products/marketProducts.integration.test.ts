import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getMarketInventoryCount } from "@/lib/market-analytics/currentMetrics";
import {
  cleanupMarketTestFixture,
  createMarketTestFixture,
  type MarketTestFixture,
} from "@/lib/market-analytics/testHelpers";
import { prisma } from "@/lib/prisma";
import { getMarketProductDetail } from "./detail";
import { getMarketProductList, MARKET_PRODUCTS_PER_PAGE } from "./list";
import { DEFAULT_MARKET_PRODUCT_LIST_PARAMS, type MarketProductListParams } from "./listParams";

/**
 * 市場の商品の検索と詳細を、本物の PostgreSQL で確かめる（モックのテストでは、SQL が動くことと、並び順は分からない）。
 * 条件はテストで作ったマスタで絞るので、DB にあるほかの商品には左右されない。作ったものは afterAll で消す。
 */
describe("市場の商品の検索（integration, real Postgres）", () => {
  const suffix = randomUUID();
  let fixture: MarketTestFixture;
  let otherShopId: string;

  /** id は並び順を確かめるために指定する */
  const product = (id: string, overrides: Partial<Prisma.ProductCreateManyInput> = {}): Prisma.ProductCreateManyInput => ({
    id: `${id}-${suffix}`,
    shopId: fixture.shopId,
    productCode: `TEST-${id}-${suffix}`,
    title: "テスト商品",
    categoryId: fixture.categoryId,
    swordEraId: fixture.swordEraId,
    ...overrides,
  });

  const list = (changes: Partial<MarketProductListParams>) =>
    getMarketProductList(fixture.shopId, { ...DEFAULT_MARKET_PRODUCT_LIST_PARAMS, ...changes });

  /** 作ったときの短い id に戻す */
  const ids = (products: { id: string }[]) => products.map(({ id }) => id.replace(`-${suffix}`, ""));

  beforeAll(async () => {
    fixture = await createMarketTestFixture();
    otherShopId = (await prisma.shop.create({ data: { name: `テスト他店 ${suffix}` } })).id;
  });

  afterAll(async () => {
    await prisma.product.deleteMany({ where: { shopId: { in: [fixture.shopId, fixture.inactiveShopId, otherShopId] } } });
    await prisma.shop.delete({ where: { id: otherShopId } });
    await cleanupMarketTestFixture(fixture, []);
  });

  it("販売中・SOLD を分け、非表示の商品と無効な店舗の商品を除く。件数はダッシュボードの市場在庫数と一致する", async () => {
    const filters = { gradeId: fixture.gradeId };
    await prisma.product.createMany({
      data: [
        product("visible-own", filters),
        product("visible-other", { ...filters, shopId: otherShopId, price: 100 }),
        product("visible-sold", { ...filters, status: "SOLD", soldAt: new Date() }),
        product("visible-hidden", { ...filters, deletedAt: new Date() }),
        product("visible-hidden-sold", { ...filters, status: "SOLD", soldAt: new Date(), deletedAt: new Date() }),
        product("visible-inactive", { ...filters, shopId: fixture.inactiveShopId }),
        product("visible-no-grade"),
      ],
    });

    const active = await list({ filters });
    expect(ids(active.products)).toEqual(["visible-other", "visible-own"]);
    expect(active.products.map(({ isOwn }) => isOwn)).toEqual([false, true]);
    expect(active.total).toBe(2);
    await expect(getMarketInventoryCount(filters)).resolves.toBe(2);

    const sold = await list({ filters, status: "SOLD" });
    expect(ids(sold.products)).toEqual(["visible-sold"]);
    expect(sold.total).toBe(1);
  });

  it("8つの条件は、すべて AND で効く", async () => {
    const filters = {
      categoryId: fixture.altCategoryId, gradeId: fixture.gradeId, rankId: fixture.rankId, periodId: fixture.periodId,
      provinceId: fixture.provinceId, swordEraId: fixture.swordEraId, makerId: fixture.makerId, appraiserId: fixture.appraiserId,
    };
    await prisma.product.createMany({
      data: [product("and-all", filters), product("and-without-maker", { ...filters, makerId: null })],
    });

    expect(ids((await list({ filters })).products)).toEqual(["and-all"]);
    await expect(getMarketInventoryCount(filters)).resolves.toBe(1);
  });

  it("掲載の順は、日本時間の年月の新しい順。同じ月の中は、日時ではなく id の順で、掲載日のない商品は最後", async () => {
    const filters = { rankId: fixture.rankId, categoryId: fixture.categoryId };
    await prisma.product.createMany({
      data: [
        product("month-none", filters),
        product("month-a", { ...filters, listedAt: new Date("2026-11-30T15:00:00Z") }), // 日本時間の 12/1 0:00
        product("month-b", { ...filters, listedAt: new Date("2026-12-31T14:59:59Z") }), // 日本時間の 12/31 23:59
        product("month-0", { ...filters, listedAt: new Date("2026-11-30T14:59:59Z") }), // 日本時間の 11/30 23:59
        product("month-z", { ...filters, listedAt: new Date("2026-12-31T15:00:00Z") }), // 日本時間の 1/1 0:00
      ],
    });

    const { products } = await list({ filters });
    expect(ids(products)).toEqual(["month-z", "month-a", "month-b", "month-0", "month-none"]);
    expect(products.map(({ listedMonth }) => listedMonth)).toEqual(["2027/01", "2026/12", "2026/12", "2026/11", null]);
  });

  it("価格の範囲は両端を含み、価格のない商品を除く。並べ替えでは、価格のない商品はどちらの順でも最後", async () => {
    const filters = { periodId: fixture.periodId, categoryId: fixture.categoryId };
    await prisma.product.createMany({
      data: [
        product("price-none", filters),
        product("price-0", { ...filters, price: 0 }),
        product("price-100", { ...filters, price: 100 }),
        product("price-200", { ...filters, price: 200 }),
        product("price-max", { ...filters, price: 2_147_483_647 }),
      ],
    });

    expect(ids((await list({ filters, sort: "price_asc" })).products)).toEqual([
      "price-0", "price-100", "price-200", "price-max", "price-none",
    ]);
    expect(ids((await list({ filters, sort: "price_desc" })).products)).toEqual([
      "price-max", "price-200", "price-100", "price-0", "price-none",
    ]);
    const range = await list({ filters, sort: "price_asc", minPrice: 100, maxPrice: 200 });
    expect(ids(range.products)).toEqual(["price-100", "price-200"]);
    expect(range.total).toBe(2);
    expect(ids((await list({ filters, sort: "price_asc", minPrice: 0 })).products)).toHaveLength(4);
    expect(ids((await list({ filters, maxPrice: 2_147_483_647 })).products)).toHaveLength(4);
  });

  it("品名の検索は、大文字と小文字を区別せず、記号を普通の文字として探す。管理番号は探さない", async () => {
    const filters = { provinceId: fixture.provinceId, categoryId: fixture.categoryId };
    await prisma.product.createMany({
      data: [
        product("title-percent", { ...filters, title: "Bizen 100%_'\\ 銘" }),
        product("title-other", { ...filters, title: "BIZEN 100XX 銘" }),
      ],
    });

    expect(ids((await list({ filters, q: "bizen" })).products)).toEqual(["title-other", "title-percent"]);
    for (const q of ["100%", "%_", "_'\\"]) {
      expect(ids((await list({ filters, q })).products)).toEqual(["title-percent"]);
    }
    expect((await list({ filters, q: "TEST-title" })).total).toBe(0);
  });

  it("詳細：見られる商品だけを返し、非表示・無効な店舗・存在しない商品は、どれも null", async () => {
    await prisma.product.createMany({
      data: [
        product("detail-other", {
          shopId: otherShopId, status: "SOLD", price: 500, bladeLength: "70.5", makerId: fixture.makerId,
          listedAt: new Date("2026-11-30T15:00:00Z"), soldAt: new Date("2026-12-31T15:00:00Z"),
        }),
        product("detail-hidden", { deletedAt: new Date() }),
        product("detail-inactive", { shopId: fixture.inactiveShopId }),
      ],
    });
    const detail = (id: string, viewer = fixture.shopId) => getMarketProductDetail(viewer, `${id}-${suffix}`);

    await expect(detail("detail-other")).resolves.toMatchObject({
      status: "SOLD", price: 500, bladeLength: 70.5, maker: expect.stringContaining("テスト刀匠"),
      listedMonth: "2026/12", soldMonth: "2027/01", isOwn: false,
    });
    await expect(detail("detail-other", otherShopId)).resolves.toMatchObject({ isOwn: true });
    // 自店の商品でも、非表示なら市場の画面には出さない
    await expect(detail("detail-hidden")).resolves.toBeNull();
    await expect(detail("detail-inactive", fixture.inactiveShopId)).resolves.toBeNull();
    await expect(detail("detail-missing")).resolves.toBeNull();
  });

  it(
    "20,000件：ページをまたいでも重なりや抜けがなく、どの検索も2秒以内に終わる",
    async () => {
      const ROWS = 20_000;
      const LIMIT_MS = 2_000;
      const filters = { makerId: fixture.makerId, categoryId: fixture.categoryId };
      // 1回の取込と同じように、掲載日時はすべて同じ
      const listedAt = new Date("2026-12-15T00:00:00Z");
      await prisma.product.createMany({
        data: Array.from({ length: ROWS }, (_, i) =>
          product(`bulk-${String(i).padStart(5, "0")}`, {
            ...filters, listedAt, price: i % 10 === 0 ? null : (i % 500) * 1000, title: `刀 銘 番号${i}`,
            shopId: i % 2 === 0 ? fixture.shopId : otherShopId, bladeLength: "70.5",
          }),
        ),
      });

      const timings: { label: string; ms: number }[] = [];
      const timed = async (label: string, changes: Partial<MarketProductListParams>) => {
        const start = performance.now();
        const result = await list({ filters, ...changes });
        timings.push({ label, ms: Math.round(performance.now() - start) });
        return result;
      };

      const pages = [await timed("1ページ目", {}), await timed("2ページ目", { page: 2 }), await timed("3ページ目", { page: 3 })];
      expect(pages.flatMap(({ products }) => ids(products))).toEqual(
        Array.from({ length: MARKET_PRODUCTS_PER_PAGE * 3 }, (_, i) => `bulk-${String(i).padStart(5, "0")}`),
      );
      expect(pages[0]).toMatchObject({ total: ROWS, totalPages: ROWS / MARKET_PRODUCTS_PER_PAGE });

      const last = await timed("最後のページ", { page: 999_999 });
      expect(last.page).toBe(ROWS / MARKET_PRODUCTS_PER_PAGE);
      expect(ids(last.products).at(-1)).toBe("bulk-19999");

      const byPrice = [
        await timed("価格の安い順", { sort: "price_asc" }),
        await timed("価格の安い順の2ページ目", { sort: "price_asc", page: 2 }),
      ].flatMap(({ products }) => ids(products));
      expect(new Set(byPrice).size).toBe(MARKET_PRODUCTS_PER_PAGE * 2);

      expect((await timed("品名の検索", { q: "番号19999" })).total).toBe(1);
      expect((await timed("価格の範囲", { minPrice: 100_000, maxPrice: 200_000, sort: "price_desc" })).total).toBeGreaterThan(0);

      console.info(`[market products ${ROWS} rows]\n${timings.map(({ label, ms }) => `${label}: ${ms}ms`).join("\n")}`);
      for (const { label, ms } of timings) expect(ms, label).toBeLessThan(LIMIT_MS);
    },
    120_000,
  );
});
