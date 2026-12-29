import { z } from "zod";
import {
  BLADE_LENGTH_MAX,
  CURVATURE_MAX,
  PRICE_MAX,
  PRODUCT_CODE_MAX_LENGTH,
  PRODUCT_TITLE_MAX_LENGTH,
} from "@/lib/products/limits";

/** 全角の数字などを半角にし、3桁区切りのカンマを除く（区切りの位置が違えば、除かずに検証でエラーにする） */
function normalizeNumber(value: string): string {
  const text = value.trim().normalize("NFKC");
  return /^\d{1,3}(,\d{3})+$/.test(text) ? text.replaceAll(",", "") : text;
}

const price = z.string().superRefine((value, ctx) => {
  const text = normalizeNumber(value);
  if (text === "") return;
  if (!/^\d+$/.test(text) || Number(text) < 1) {
    ctx.addIssue({ code: "custom", message: "価格は1以上の整数で入力してください" });
  } else if (Number(text) > PRICE_MAX) {
    ctx.addIssue({ code: "custom", message: `価格は${PRICE_MAX.toLocaleString("ja-JP")}以下で入力してください` });
  }
});

/** 小数第2位までの長さ（cm）。DB の列は第3位以下を丸めるので、入力の時点で止める */
function centimeters(label: string, max: number, allowZero: boolean) {
  return z.string().superRefine((value, ctx) => {
    const text = normalizeNumber(value);
    if (text === "") return;
    if (!/^\d+(\.\d{1,2})?$/.test(text) || (!allowZero && Number(text) === 0)) {
      const range = allowZero ? "0以上の" : "0より大きい";
      ctx.addIssue({ code: "custom", message: `${label}は${range}数値（小数第2位まで）で入力してください` });
    } else if (Number(text) > max) {
      ctx.addIssue({ code: "custom", message: `${label}は${max}以下で入力してください` });
    }
  });
}

/**
 * 画面から商品を登録するときの入力。フォームと Server Action の両方で使う（docs/PLAN-product-management.md）。
 * - 必須は、管理番号・品名・種類・区分（取込と同じ）。ほかは空欄でよく、保存のときに null にする（toProductData）。
 * - マスタの ID が有効かどうかは、DB を読んで Server Action の側で確かめる。
 */
export const createProductSchema = z.object({
  productCode: z
    .string()
    .trim()
    .min(1, "管理番号は必須です")
    .max(PRODUCT_CODE_MAX_LENGTH, `管理番号は${PRODUCT_CODE_MAX_LENGTH}文字以内で入力してください`),
  title: z
    .string()
    .trim()
    .min(1, "品名は必須です")
    .max(PRODUCT_TITLE_MAX_LENGTH, `品名は${PRODUCT_TITLE_MAX_LENGTH}文字以内で入力してください`),
  price,
  categoryId: z.string().min(1, "種類を選んでください"),
  swordEraId: z.string().min(1, "区分を選んでください"),
  makerId: z.string(),
  appraiserId: z.string(),
  gradeId: z.string(),
  rankId: z.string(),
  periodId: z.string(),
  provinceId: z.string(),
  bladeLength: centimeters("刃長", BLADE_LENGTH_MAX, false),
  curvature: centimeters("反り", CURVATURE_MAX, true),
});

/** 画面から商品を編集するときの入力。管理番号は受け取らない（変えられない） */
export const updateProductSchema = createProductSchema.omit({ productCode: true });

export type ProductFormValues = z.infer<typeof createProductSchema>;

const numberOrNull = (value: string) => {
  const text = normalizeNumber(value);
  return text === "" ? null : Number(text);
};

/** 検証済みの入力を、DB に保存する値にする（管理番号は含めない） */
export function toProductData(values: Omit<ProductFormValues, "productCode">) {
  return {
    title: values.title,
    categoryId: values.categoryId,
    swordEraId: values.swordEraId,
    makerId: values.makerId || null,
    appraiserId: values.appraiserId || null,
    gradeId: values.gradeId || null,
    rankId: values.rankId || null,
    periodId: values.periodId || null,
    provinceId: values.provinceId || null,
    price: numberOrNull(values.price),
    bladeLength: numberOrNull(values.bladeLength),
    curvature: numberOrNull(values.curvature),
  };
}
