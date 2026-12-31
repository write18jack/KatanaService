import { describe, expect, it } from "vitest";
import type { MarketFilterMasterOptions } from "@/lib/dashboard/marketFilters";
import {
  buildMarketProductListHref,
  parseMarketProductListParams,
  type MarketProductListParams,
} from "./listParams";

const MASTERS: MarketFilterMasterOptions = {
  categoryId: [{ id: "category-1", name: "刀" }],
  gradeId: [{ id: "grade-1", name: "特別保存刀剣" }],
  rankId: [{ id: "rank-1", name: "A" }],
  periodId: [{ id: "period-1", name: "江戸後期" }],
  provinceId: [{ id: "province-1", name: "備前" }],
  swordEraId: [{ id: "era-1", name: "新刀" }],
  makerId: [{ id: "maker-1", name: "テスト刀匠" }],
  appraiserId: [{ id: "appraiser-1", name: "テスト鑑定者" }],
};
const DEFAULTS: MarketProductListParams = {
  filters: {}, q: "", status: "ACTIVE", minPrice: null, maxPrice: null, sort: "listed_desc", page: 1,
};
const FULL: MarketProductListParams = {
  filters: {
    categoryId: "category-1", gradeId: "grade-1", rankId: "rank-1", periodId: "period-1",
    provinceId: "province-1", swordEraId: "era-1", makerId: "maker-1", appraiserId: "appraiser-1",
  },
  q: "A&B=1 刀%", status: "SOLD", minPrice: 0, maxPrice: 1500000, sort: "price_asc", page: 2,
};

describe("parseMarketProductListParams", () => {
  it("指定がなければ、販売中の商品を掲載の新しい順に出す1ページ目", () => {
    expect(parseMarketProductListParams({}, MASTERS)).toEqual({ params: DEFAULTS, invalidKeys: [] });
  });

  it.each([
    { status: "HIDDEN" },
    { status: ["ACTIVE", "SOLD"] },
    { q: ["a", "b"] },
    { sort: "title_asc" },
    { page: "0" },
    { page: "1.5" },
    { page: "99999999999" },
    { minPrice: "", maxPrice: " " },
    { shopId: "shop-b" },
    { productCode: "A-001" },
  ])("正しくない値や知らないキーは、指定がないものとして扱う（%j）", (raw) => {
    expect(parseMarketProductListParams(raw, MASTERS)).toEqual({ params: DEFAULTS, invalidKeys: [] });
  });

  it("8つの条件の無効な値は、外して知らせる", () => {
    const { params, invalidKeys } = parseMarketProductListParams({ categoryId: "category-1", gradeId: "unknown" }, MASTERS);
    expect(params.filters).toEqual({ categoryId: "category-1" });
    expect(invalidKeys).toEqual(["gradeId"]);
  });

  it("価格は、全角の数字と桁区切りのカンマも受け付ける", () => {
    const { params, invalidKeys } = parseMarketProductListParams({ minPrice: "５００,０００", maxPrice: "2147483647" }, MASTERS);
    expect(params).toEqual({ ...DEFAULTS, minPrice: 500000, maxPrice: 2147483647 });
    expect(invalidKeys).toEqual([]);
  });

  it.each(["-1", "1.5", "abc", "1e6", "2147483648", ",", ["1", "2"]])("無効な価格は、外して知らせる（%j）", (value) => {
    const { params, invalidKeys } = parseMarketProductListParams({ minPrice: value, maxPrice: "100" }, MASTERS);
    expect(params).toEqual({ ...DEFAULTS, maxPrice: 100 });
    expect(invalidKeys).toEqual(["minPrice"]);
  });

  it("下限が上限より大きければ、両方とも外して知らせる。同じ値なら受け付ける", () => {
    expect(parseMarketProductListParams({ minPrice: "200", maxPrice: "100" }, MASTERS)).toEqual({
      params: DEFAULTS, invalidKeys: ["minPrice", "maxPrice"],
    });
    expect(parseMarketProductListParams({ minPrice: "100", maxPrice: "100" }, MASTERS).params).toEqual({
      ...DEFAULTS, minPrice: 100, maxPrice: 100,
    });
  });
});

describe("buildMarketProductListHref", () => {
  it("既定の値は URL に書かない", () => {
    expect(buildMarketProductListHref(DEFAULTS)).toBe("/dashboard/market");
  });

  it("価格は入力欄の文字のままでも渡せる。空なら書かない", () => {
    expect(buildMarketProductListHref({ ...DEFAULTS, minPrice: "", maxPrice: "abc" })).toBe("/dashboard/market?maxPrice=abc");
  });

  it("作った URL を読み直すと、同じ条件になる（記号を含む検索と、0円の下限も）", () => {
    const query = new URLSearchParams(buildMarketProductListHref(FULL).split("?")[1]);
    expect(parseMarketProductListParams(Object.fromEntries(query), MASTERS)).toEqual({ params: FULL, invalidKeys: [] });
  });
});
