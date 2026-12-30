import type { ProductStatus } from "@prisma/client";
import type { MarketFilterMasterOptions, RawSearchParams } from "@/lib/dashboard/marketFilters";
import { PRODUCT_TITLE_MAX_LENGTH } from "./limits";

/**
 * 商品一覧の検索の条件と URL の変換。Client Component からも使うので、Prisma などのサーバー専用のものは読み込まない。
 */
const PRODUCT_STATUSES = ["ACTIVE", "SOLD"] as const satisfies readonly ProductStatus[];

/** 状態の絞り込み。HIDDEN は商品の状態ではなく、非表示の商品（販売中・販売済みの両方）だけを出す */
export const PRODUCT_LIST_STATUSES = [...PRODUCT_STATUSES, "HIDDEN"] as const;
export type ProductListStatus = (typeof PRODUCT_LIST_STATUSES)[number];

export const PRODUCT_SORTS = [
  "created_desc",
  "created_asc",
  "price_desc",
  "price_asc",
  "title_asc",
  "title_desc",
] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const DEFAULT_PRODUCT_SORT: ProductSort = "created_desc";

export type ProductListParams = {
  q: string;
  /** null は「すべて」。非表示の商品は含まない */
  status: ProductListStatus | null;
  categoryId: string | null;
  swordEraId: string | null;
  sort: ProductSort;
  page: number;
};

export type ProductListMasters = Pick<MarketFilterMasterOptions, "categoryId" | "swordEraId">;

/** URL の値を検証して、一覧の条件にする。正しくない値（同じキーの重複を含む）は、指定がないものとして扱う */
export function parseProductListParams(raw: RawSearchParams, masters: ProductListMasters): ProductListParams {
  const text = (key: string) => {
    const value = raw[key];
    return typeof value === "string" ? value.trim() : "";
  };
  const oneOf = <T extends string>(key: string, allowed: readonly T[]) =>
    allowed.find((value) => value === text(key)) ?? null;
  const masterId = (key: keyof ProductListMasters) =>
    masters[key].find((option) => option.id === text(key))?.id ?? null;

  return {
    q: text("q").slice(0, PRODUCT_TITLE_MAX_LENGTH),
    status: oneOf("status", PRODUCT_LIST_STATUSES),
    categoryId: masterId("categoryId"),
    swordEraId: masterId("swordEraId"),
    sort: oneOf("sort", PRODUCT_SORTS) ?? DEFAULT_PRODUCT_SORT,
    page: /^[1-9]\d{0,5}$/.test(text("page")) ? Number(text("page")) : 1,
  };
}

/** 検索か絞り込みの条件があるか（並べ替えとページは含めない） */
export function hasProductListFilter(params: ProductListParams): boolean {
  return params.q !== "" || params.status !== null || params.categoryId !== null || params.swordEraId !== null;
}

/** 条件を一覧の URL にする（言語は付けない）。既定の値は URL に書かない */
export function buildProductListHref(params: ProductListParams): string {
  const query = new URLSearchParams();
  if (params.q) query.set("q", params.q);
  if (params.status) query.set("status", params.status);
  if (params.categoryId) query.set("categoryId", params.categoryId);
  if (params.swordEraId) query.set("swordEraId", params.swordEraId);
  if (params.sort !== DEFAULT_PRODUCT_SORT) query.set("sort", params.sort);
  if (params.page > 1) query.set("page", String(params.page));
  const qs = query.toString();
  return qs ? `/dashboard/products?${qs}` : "/dashboard/products";
}
