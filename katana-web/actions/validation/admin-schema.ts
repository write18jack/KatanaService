import { z } from "zod";

/**
 * 管理者が店舗を作るときの入力（docs/PLAN-admin-onboarding.md の Step 3-3）。
 * 店舗名だけが必須。連絡先は任意で、空欄は保存のときに null にする。
 * 同じ名前の店舗は許す（D5）。画面のフォームと Server Action の両方で使う。
 */
export const createShopSchema = z.object({
  name: z.string().trim().min(1, "店舗名は必須です").max(100, "店舗名は100文字以内で入力してください"),
  email: z
    .string()
    .trim()
    .max(254, "メールアドレスは254文字以内で入力してください")
    .refine((value) => value === "" || z.email().safeParse(value).success, "メールアドレスの形式が正しくありません"),
  phone: z.string().trim().max(30, "電話番号は30文字以内で入力してください"),
  address: z.string().trim().max(200, "住所は200文字以内で入力してください"),
});

export type CreateShopInput = z.infer<typeof createShopSchema>;
