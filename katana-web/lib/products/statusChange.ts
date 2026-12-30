/**
 * 商品の状態が変わったときに ProductHistory（STATUS_CHANGE）へ記録する値。
 * 販売中に戻すと Product.soldAt は消えるので、前の販売日時は、この履歴にだけ残る。
 * 取込で変わったときは、どの取込かを importJobId に残す。
 */
export function toSoldHistory(soldAt: Date, importJobId?: string) {
  return {
    oldValue: { status: "ACTIVE" },
    newValue: { status: "SOLD", soldAt: soldAt.toISOString(), ...(importJobId && { importJobId }) },
  };
}

export function toRelistedHistory(previousSoldAt: Date | null, importJobId?: string) {
  return {
    oldValue: { status: "SOLD", soldAt: previousSoldAt?.toISOString() ?? null },
    newValue: { status: "ACTIVE", soldAt: null, ...(importJobId && { importJobId }) },
  };
}
