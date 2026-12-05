"use server";

import { Prisma, type UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { createShopUserSchema } from "@/actions/validation/admin-schema";
import { getAdminContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";

export type CreateShopUserResult = { success?: string; error?: string };

const EMAIL_TAKEN_ERROR = "このメールアドレスは、すでに使われています。";

/** 自己登録・最初の ADMIN と同じハッシュのコスト（data/user.ts の bcrypt.compare で照合する） */
const BCRYPT_COST = 10;

/**
 * 管理者が、指定した店舗にユーザー（role は STORE に固定）を作る。
 * - 認可は DB の最新の role で行う（JWT の role は使わない）。拒否の理由は利用者に出さない。
 * - 入力からは名前・メール・初期パスワードだけを使う（role・shopId などは受け取らない）。
 * - 無効の店舗にも作れる（そのユーザーは、店舗が有効になるまでログインできない）。
 * - パスワードはハッシュにしてから保存し、返り値やログに出さない。
 * - DB 障害などの例外は捕捉せずに伝播させる（メールの重複による一意制約の違反だけは、入力のエラーとして返す）。
 */
export async function createShopUser(shopId: unknown, values: unknown): Promise<CreateShopUserResult> {
  const authResult = await getAdminContext();
  if (!authResult.ok) {
    return { error: "この操作を行う権限がありません。" };
  }

  const parsed = createShopUserSchema.safeParse(values);
  if (typeof shopId !== "string" || shopId === "" || !parsed.success) {
    return { error: "入力内容が正しくありません。" };
  }
  const { name, email, password } = parsed.data;

  const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { id: true } });
  if (!shop) {
    return { error: "店舗が見つかりません。" };
  }

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    return { error: EMAIL_TAKEN_ERROR };
  }

  const hashedPassword = await bcrypt.hash(password, BCRYPT_COST);
  const role: UserRole = "STORE";

  try {
    await prisma.user.create({
      data: { name, email, password: hashedPassword, role, shopId: shop.id },
      select: { id: true },
    });
  } catch (error) {
    // 確認の後に、同じメールのユーザーが別に作られた場合
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: EMAIL_TAKEN_ERROR };
    }
    throw error;
  }

  revalidatePath("/[locale]/dashboard/admin/shops/[shopId]", "page");
  revalidatePath("/[locale]/dashboard/admin/shops", "page");

  return { success: "ユーザーを作成しました。" };
}
