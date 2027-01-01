import type { MarketFilterKey } from "@/lib/dashboard/marketFilters";

/** 8つの市場条件の表示名（翻訳ファイルの ProductDetail.fields のキー） */
export const MARKET_FILTER_LABEL_KEYS = {
  categoryId: "category",
  gradeId: "grade",
  rankId: "rank",
  periodId: "period",
  provinceId: "province",
  swordEraId: "swordEra",
  makerId: "maker",
  appraiserId: "appraiser",
} as const satisfies Record<MarketFilterKey, string>;
