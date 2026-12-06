"use server";

import bcrypt from "bcryptjs";
import { changePasswordSchema } from "@/actions/validation/account-schema";
import { getAuthContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";

export type ChangePasswordResult = { success?: string; error?: string };

const PERMISSION_ERROR = "この操作を行う権限がありません。";
const CURRENT_PASSWORD_ERROR = "現在のパスワードが正しくありません。";

/** ユーザーの作成・最初の ADMIN と同じハッシュのコスト（data/user.ts の bcrypt.compare で照合する） */
const BCRYPT_COST = 10;

/**
 * ログインしているユーザーが、自分のパスワードを変える（docs/PLAN-password-change.md）。
 * - 認可は DB の最新の状態で行う（ユーザーがいて、所属店舗が有効なこと。role は問わない）。拒否の理由は利用者に出さない。
 * - 変えるのは、DB 由来の userId のユーザーだけ（入力の userId などは受け取らない）。
 * - 現在のパスワードを確かめてから変える。確かめた後にパスワードが変わっていたら、変えない
 *   （読んだときのハッシュを条件にして書き換える）。
 * - パスワードとハッシュは、返り値やログに出さない。
 * - 今のセッションは、そのまま使える。ほかのセッション（JWT）は、期限まで無効にならない（D4）。
 * - DB 障害などの例外は捕捉せずに伝播させる。
 */
export async function changePassword(values: unknown): Promise<ChangePasswordResult> {
  const authResult = await getAuthContext();
  if (!authResult.ok) {
    return { error: PERMISSION_ERROR };
  }

  const parsed = changePasswordSchema.safeParse(values);
  if (!parsed.success) {
    return { error: "入力内容が正しくありません。" };
  }
  const { currentPassword, newPassword } = parsed.data;
  const { userId } = authResult.context;

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { password: true } });
  if (!user) {
    return { error: PERMISSION_ERROR };
  }

  const isCurrentPasswordMatch = await bcrypt.compare(currentPassword, user.password);
  if (!isCurrentPasswordMatch) {
    return { error: CURRENT_PASSWORD_ERROR };
  }

  const hashedPassword = await bcrypt.hash(newPassword, BCRYPT_COST);
  const { count } = await prisma.user.updateMany({
    where: { id: userId, password: user.password },
    data: { password: hashedPassword },
  });
  if (count !== 1) {
    // 確かめた後に、ほかの操作でパスワードが変わった（またはユーザーがいなくなった）
    return { error: CURRENT_PASSWORD_ERROR };
  }

  return { success: "パスワードを変更しました。" };
}
