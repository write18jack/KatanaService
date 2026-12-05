"use server";

import { revalidatePath } from "next/cache";
import { createShopSchema } from "@/actions/validation/admin-schema";
import { getAdminContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";

export type CreateShopResult = { success?: string; error?: string };

/**
 * 管理者が店舗を作る。作った店舗は有効（Shop.isActive の既定値）で、ユーザーはまだいない。
 * 認可は DB の最新の role で行う（JWT の role は使わない）。拒否の理由は利用者に出さない。
 * 入力の値のうち、店舗名と連絡先だけを使う（isActive などほかの値は受け取らない）。
 * DB 障害などの例外は捕捉せずに伝播させる。
 */
export async function createShop(values: unknown): Promise<CreateShopResult> {
  const authResult = await getAdminContext();
  if (!authResult.ok) {
    return { error: "この操作を行う権限がありません。" };
  }

  const parsed = createShopSchema.safeParse(values);
  if (!parsed.success) {
    return { error: "入力内容が正しくありません。" };
  }

  const { name, email, phone, address } = parsed.data;
  await prisma.shop.create({
    data: {
      name,
      email: email === "" ? null : email,
      phone: phone === "" ? null : phone,
      address: address === "" ? null : address,
    },
    select: { id: true },
  });

  revalidatePath("/[locale]/dashboard/admin/shops", "page");

  return { success: "店舗を作成しました。" };
}
