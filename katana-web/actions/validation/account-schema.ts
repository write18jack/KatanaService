import { z } from "zod";

/**
 * bcrypt が照合に使うのは、パスワードの先頭の72バイトまで（bcryptjs 3 は、超えた分を黙って使わない）。
 * 新しいパスワードは、この範囲に収める（docs/PLAN-password-change.md の D3）。
 */
export const PASSWORD_MAX_BYTES = 72;

/** UTF-8 でのバイト数。ブラウザ（フォームの検証）とサーバーで同じ結果になるように、TextEncoder で数える */
function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * 本人がパスワードを変えるときの入力（Step 3-1）。画面のフォームと Server Action の両方で使う。
 * - 新しいパスワードは、ほかと同じ8文字以上に加えて、72バイト以内で、現在のパスワードと違うこと。
 * - 確認の欄は、新しいパスワードと一致すること。
 * 一致の確認などの refine は、各欄に文字数のエラーがあっても動く（zod 4 の既定）。値を比べるだけなので、それで困ることはない。
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "現在のパスワードを入力してください"),
    newPassword: z
      .string()
      .min(8, "パスワードは8文字以上で入力してください")
      .refine(
        (value) => utf8ByteLength(value) <= PASSWORD_MAX_BYTES,
        "パスワードは72バイト以内で入力してください（半角英数字なら72文字、日本語なら24文字まで）",
      ),
    confirmPassword: z.string().min(1, "確認のため、新しいパスワードをもう一度入力してください"),
  })
  .refine((values) => values.confirmPassword === values.newPassword, {
    path: ["confirmPassword"],
    message: "新しいパスワードが一致しません",
  })
  .refine((values) => values.newPassword !== values.currentPassword, {
    path: ["newPassword"],
    message: "現在のパスワードと違うパスワードを入力してください",
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
