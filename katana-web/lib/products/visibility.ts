/** 非表示の商品（deletedAt あり）を変更しようとしたときの案内。先に表示に戻してもらう */
export const HIDDEN_PRODUCT_ERROR = "非表示の商品は変更できません。先に「表示に戻す」を行ってください。";

/** 非表示にした・表示に戻したときに、ProductHistory（DELETE・RESTORE）へ記録する値 */
export function toHiddenHistory(deletedAt: Date) {
  return { oldValue: { deletedAt: null }, newValue: { deletedAt: deletedAt.toISOString() } };
}

export function toRestoredHistory(previousDeletedAt: Date) {
  return { oldValue: { deletedAt: previousDeletedAt.toISOString() }, newValue: { deletedAt: null } };
}
