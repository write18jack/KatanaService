"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";
import { toHiddenHistory, toRestoredHistory } from "@/lib/products/visibility";

export type ProductVisibilityResult = { success: true; error?: undefined } | { error: string };

const CHANGED_ERROR = "この商品は、ほかの操作で変更されました。画面を読み直して、もう一度確かめてください。";

/** 条件付き更新が1件にならなかったことを示す（transactionをrollbackさせるために投げる） */
class ProductChangedError extends Error {}

/**
 * 間違えて登録した自店の商品を、非表示にする。販売中・販売済みのどちらでもできる。
 * 商品と履歴は DB に残し、一覧・市場の集計（過去の時点を含む）・取込の対象から除く。
 * 状態・販売日時は変えないので、restoreProduct で元のまま戻せる。
 */
export async function hideProduct(productId: string): Promise<ProductVisibilityResult> {
  return changeVisibility(productId, "HIDE");
}

/** 非表示の自店の商品を、非表示にする前の状態・販売日時のまま、表示に戻す */
export async function restoreProduct(productId: string): Promise<ProductVisibilityResult> {
  return changeVisibility(productId, "RESTORE");
}

async function changeVisibility(productId: string, operation: "HIDE" | "RESTORE"): Promise<ProductVisibilityResult> {
  // 認可はDBの最新状態で行う（JWTの shopId・role はログイン時点の値のため使わない）
  const authResult = await getAuthContext();
  if (!authResult.ok) {
    return { error: "認証が必要です。" };
  }
  const { userId, shopId } = authResult.context;

  // 他店舗の商品はDB取得の時点で除外する（存在しない商品と同じ扱いになる）
  const product = await prisma.product.findUnique({
    where: { id: productId, shopId },
    select: { deletedAt: true, updatedAt: true },
  });
  if (!product) {
    return { error: "商品が見つかりません。" };
  }

  let data: Prisma.ProductUncheckedUpdateManyInput;
  let history: Pick<Prisma.ProductHistoryUncheckedCreateInput, "action" | "oldValue" | "newValue">;
  if (operation === "HIDE") {
    if (product.deletedAt) return { error: "この商品は、すでに非表示です。" };
    const deletedAt = new Date();
    data = { deletedAt, deletedById: userId };
    history = { action: "DELETE", ...toHiddenHistory(deletedAt) };
  } else {
    if (!product.deletedAt) return { error: "この商品は、すでに表示されています。" };
    data = { deletedAt: null, deletedById: null };
    history = { action: "RESTORE", ...toRestoredHistory(product.deletedAt) };
  }

  try {
    await prisma.$transaction(async (tx) => {
      // 読んだ後に、編集・取込・もう1つの同じ操作で変わっていたら、条件に一致せず0件になる
      const { count } = await tx.product.updateMany({
        where: { id: productId, shopId, deletedAt: product.deletedAt, updatedAt: product.updatedAt },
        data: { ...data, updatedById: userId },
      });
      if (count !== 1) {
        throw new ProductChangedError();
      }

      await tx.productHistory.create({ data: { productId, changedById: userId, ...history } });
    });
  } catch (error) {
    if (error instanceof ProductChangedError) {
      return { error: CHANGED_ERROR };
    }
    throw error;
  }

  revalidatePath("/[locale]/dashboard/products", "page");
  revalidatePath("/[locale]/dashboard/products/[productId]", "page");

  return { success: true };
}
