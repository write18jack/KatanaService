/**
 * 商品の値の上限。取込（validateRow）と、画面からの登録・編集で共通に使う。
 * 数値の上限は DB の列に合わせる（prisma/schema.prisma の Product）。超えた値を書き込むと DB のエラーになり、
 * 取込では、同じトランザクションのほかの行もすべて取り消される。
 */
export const PRODUCT_CODE_MAX_LENGTH = 100;
export const PRODUCT_TITLE_MAX_LENGTH = 255;
/** PostgreSQL の INTEGER の最大値 */
export const PRICE_MAX = 2_147_483_647;
/** Decimal(5, 2) */
export const BLADE_LENGTH_MAX = 999.99;
/** Decimal(4, 2) */
export const CURVATURE_MAX = 99.99;
