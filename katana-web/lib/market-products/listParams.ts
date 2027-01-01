import type { ProductStatus } from "@prisma/client";
import {
  MARKET_FILTER_FIELDS,
  resolveMarketFilters,
  type MarketFilterKey,
  type MarketFilterMasterOptions,
  type RawSearchParams,
} from "@/lib/dashboard/marketFilters";
import type { MarketFilters } from "@/lib/market-analytics/types";
import { PRICE_MAX, PRODUCT_TITLE_MAX_LENGTH } from "@/lib/products/limits";

/**
 * 市場の商品検索の条件と URL の変換。Client Component からも使うので、Prisma などのサーバー専用のものは読み込まない。
 * 店舗と管理番号は、条件にしない（どの店舗の商品かを探れるため。docs/PLAN-market-product-search.md の D2）。
 */
export const MARKET_PRODUCT_STATUSES = ["ACTIVE", "SOLD"] as const satisfies readonly ProductStatus[];
export type MarketProductStatus = (typeof MARKET_PRODUCT_STATUSES)[number];
export const DEFAULT_MARKET_PRODUCT_STATUS: MarketProductStatus = "ACTIVE";

export const MARKET_PRODUCT_SORTS = ["listed_desc", "price_asc", "price_desc"] as const;
export type MarketProductSort = (typeof MARKET_PRODUCT_SORTS)[number];
export const DEFAULT_MARKET_PRODUCT_SORT: MarketProductSort = "listed_desc";

export type MarketProductListParams = {
  /** ダッシュボードの市場条件と同じ8つの条件 */
  filters: MarketFilters;
  /** 品名の検索 */
  q: string;
  status: MarketProductStatus;
  /** 価格の範囲（両端を含む）。null は指定なし */
  minPrice: number | null;
  maxPrice: number | null;
  sort: MarketProductSort;
  page: number;
};

/** 何も指定していないときの条件 */
export const DEFAULT_MARKET_PRODUCT_LIST_PARAMS: MarketProductListParams = {
  filters: {},
  q: "",
  status: DEFAULT_MARKET_PRODUCT_STATUS,
  minPrice: null,
  maxPrice: null,
  sort: DEFAULT_MARKET_PRODUCT_SORT,
  page: 1,
};

export type MarketProductInvalidKey = MarketFilterKey | "minPrice" | "maxPrice";

/**
 * URL の値を検証して、検索の条件にする。
 * 8つの条件と価格は、無効なら外して invalidKeys に入れる（条件が効いていないことを画面で伝えるため）。
 * ほかの正しくない値（同じキーの重複を含む）は、指定がないものとして扱う。
 */
export function parseMarketProductListParams(
  raw: RawSearchParams,
  masters: MarketFilterMasterOptions,
): { params: MarketProductListParams; invalidKeys: MarketProductInvalidKey[] } {
  const { filters, invalidKeys: invalidFilterKeys } = resolveMarketFilters(raw, masters);
  const invalidKeys: MarketProductInvalidKey[] = [...invalidFilterKeys];

  const text = (key: string) => {
    const value = raw[key];
    return typeof value === "string" ? value.trim() : "";
  };
  const oneOf = <T extends string>(key: string, allowed: readonly T[]) =>
    allowed.find((value) => value === text(key)) ?? null;
  const price = (key: "minPrice" | "maxPrice") => {
    // 空の入力欄は、指定がないものとして扱う。全角の数字と桁区切りのカンマは、登録の画面と同じように受け付ける
    if (text(key) === "" && !Array.isArray(raw[key])) return null;
    const value = text(key).normalize("NFKC").replaceAll(",", "");
    if (/^\d+$/.test(value) && Number(value) <= PRICE_MAX) return Number(value);
    invalidKeys.push(key);
    return null;
  };

  let minPrice = price("minPrice");
  let maxPrice = price("maxPrice");
  // 下限が上限より大きいときは、どちらが誤りか分からないので、両方とも外す
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    minPrice = null;
    maxPrice = null;
    invalidKeys.push("minPrice", "maxPrice");
  }

  return {
    params: {
      filters,
      q: text("q").slice(0, PRODUCT_TITLE_MAX_LENGTH),
      status: oneOf("status", MARKET_PRODUCT_STATUSES) ?? DEFAULT_MARKET_PRODUCT_STATUS,
      minPrice,
      maxPrice,
      sort: oneOf("sort", MARKET_PRODUCT_SORTS) ?? DEFAULT_MARKET_PRODUCT_SORT,
      page: /^[1-9]\d{0,5}$/.test(text("page")) ? Number(text("page")) : 1,
    },
    invalidKeys,
  };
}

/** URL にする条件。価格は、入力欄の文字のままでも渡せる（検証は、URL を読むときにサーバー側で行う） */
type MarketProductListQuery = Omit<MarketProductListParams, "minPrice" | "maxPrice"> & {
  minPrice: number | string | null;
  maxPrice: number | string | null;
};

/** 条件を一覧の URL にする（言語は付けない）。既定の値は URL に書かない */
export function buildMarketProductListHref(params: MarketProductListQuery): string {
  const query = new URLSearchParams();
  for (const { key } of MARKET_FILTER_FIELDS) {
    const id = params.filters[key];
    if (id) query.set(key, id);
  }
  if (params.q) query.set("q", params.q);
  if (params.status !== DEFAULT_MARKET_PRODUCT_STATUS) query.set("status", params.status);
  if (params.minPrice !== null && params.minPrice !== "") query.set("minPrice", String(params.minPrice));
  if (params.maxPrice !== null && params.maxPrice !== "") query.set("maxPrice", String(params.maxPrice));
  if (params.sort !== DEFAULT_MARKET_PRODUCT_SORT) query.set("sort", params.sort);
  if (params.page > 1) query.set("page", String(params.page));
  const qs = query.toString();
  return qs ? `/dashboard/market?${qs}` : "/dashboard/market";
}
