import { describe, expect, it } from "vitest";
import { buildProductListHref, hasProductListFilter, parseProductListParams, type ProductListParams } from "./listParams";

const MASTERS = { categoryId: [{ id: "category-1", name: "刀" }], swordEraId: [{ id: "era-1", name: "古刀" }] };
const DEFAULTS: ProductListParams = {
  q: "", status: null, categoryId: null, swordEraId: null, sort: "created_desc", page: 1,
};

describe("parseProductListParams", () => {
  it("指定がなければ、登録日の新しい順の1ページ目", () => {
    expect(parseProductListParams({}, MASTERS)).toEqual(DEFAULTS);
  });

  it("正しい値を条件にする", () => {
    const raw = { q: " 古備前 ", status: "SOLD", categoryId: "category-1", swordEraId: "era-1", sort: "price_asc", page: "3" };
    expect(parseProductListParams(raw, MASTERS)).toEqual({
      q: "古備前", status: "SOLD", categoryId: "category-1", swordEraId: "era-1", sort: "price_asc", page: 3,
    });
  });

  it.each([
    { status: "DELETED" },
    { status: ["ACTIVE", "SOLD"] },
    { q: ["a", "b"] },
    { categoryId: "era-1" },
    { swordEraId: "" },
    { sort: "shopId_asc" },
    { page: "0" },
    { page: "-1" },
    { page: "1.5" },
    { page: "99999999999" },
    { shopId: "shop-b" },
  ])("正しくない値や知らないキーは、指定がないものとして扱う（%j）", (raw) => {
    expect(parseProductListParams(raw, MASTERS)).toEqual(DEFAULTS);
  });
});

it("状態に HIDDEN（非表示の商品）を選べる", () => {
  const params = parseProductListParams({ status: "HIDDEN" }, MASTERS);
  expect(params).toEqual({ ...DEFAULTS, status: "HIDDEN" });
  expect(buildProductListHref(params)).toBe("/dashboard/products?status=HIDDEN");
  expect(hasProductListFilter(params)).toBe(true);
});

describe("buildProductListHref", () => {
  it("既定の値は URL に書かない", () => {
    expect(buildProductListHref(DEFAULTS)).toBe("/dashboard/products");
  });

  it("作った URL を読み直すと、同じ条件になる（記号を含む検索も）", () => {
    const params: ProductListParams = {
      q: "A&B=1 刀%", status: "ACTIVE", categoryId: "category-1", swordEraId: "era-1", sort: "title_desc", page: 2,
    };
    const query = new URLSearchParams(buildProductListHref(params).split("?")[1]);
    expect(parseProductListParams(Object.fromEntries(query), MASTERS)).toEqual(params);
  });
});

it("hasProductListFilter：並べ替えとページは、絞り込みに数えない", () => {
  expect(hasProductListFilter({ ...DEFAULTS, sort: "price_asc", page: 2 })).toBe(false);
  expect(hasProductListFilter({ ...DEFAULTS, q: "刀" })).toBe(true);
  expect(hasProductListFilter({ ...DEFAULTS, status: "SOLD" })).toBe(true);
});
