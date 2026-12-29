import type { Prisma } from "@prisma/client";

/**
 * ProductHistory の oldValue / newValue に記録する、商品の値（取込・登録・編集で共通）。
 * 記録するのは、取込と画面で変えられる項目だけ。Decimal は数値にして、変更の前後を比べられるようにする。
 */
export function toProductSnapshot(data: {
  title: string;
  categoryId: string;
  makerId: string | null;
  appraiserId: string | null;
  gradeId: string | null;
  rankId: string | null;
  periodId: string | null;
  provinceId: string | null;
  swordEraId: string;
  price: number | null;
  bladeLength: Prisma.Decimal | number | null;
  curvature: Prisma.Decimal | number | null;
}) {
  return {
    title: data.title,
    categoryId: data.categoryId,
    makerId: data.makerId,
    appraiserId: data.appraiserId,
    gradeId: data.gradeId,
    rankId: data.rankId,
    periodId: data.periodId,
    provinceId: data.provinceId,
    swordEraId: data.swordEraId,
    price: data.price,
    bladeLength: data.bladeLength === null ? null : Number(data.bladeLength),
    curvature: data.curvature === null ? null : Number(data.curvature),
  };
}
