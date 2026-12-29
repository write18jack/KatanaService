import { MARKET_FILTER_FIELDS, type MarketFilterKey, type MarketFilterMasterOptions } from "@/lib/dashboard/marketFilters";

type MasterIds = Record<MarketFilterKey, string | null>;

/**
 * 商品のマスタの ID が、有効なマスタにあるかを確かめ、ないものがあれば利用者向けのエラーの文言を返す。
 * current（編集する商品の今の値）と同じ ID は、マスタが無効になっていても許す。
 */
export function findMasterError(data: MasterIds, masters: MarketFilterMasterOptions, current?: MasterIds): string | null {
  const invalid = MARKET_FILTER_FIELDS.find(
    ({ key }) =>
      data[key] !== null && data[key] !== current?.[key] && !masters[key].some((option) => option.id === data[key]),
  );
  return invalid ? `${invalid.label}の選択が正しくありません。画面を読み直して、選び直してください。` : null;
}
