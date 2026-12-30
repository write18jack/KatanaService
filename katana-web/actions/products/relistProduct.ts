"use server";

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";
import { toRelistedHistory } from "@/lib/products/statusChange";
import { HIDDEN_PRODUCT_ERROR } from "@/lib/products/visibility";

export type RelistProductResult = { success: true; error?: undefined } | { error: string };

const NOT_SOLD = "この商品はすでに販売中か、ほかの操作で変更されました。画面を読み直してください。";

/** 条件付き更新が1件にならなかったことを示す（transactionをrollbackさせるために投げる） */
class ProductNotSoldError extends Error {}

/**
 * 販売済みの自店の商品を、販売中へ戻す（間違えて販売済みにしたとき、売れなかったとき）。
 * soldAt を消すので、市場の集計では、売れていなかったことになる。前の販売日時は ProductHistory に残す。
 * 取込で販売中に戻すとき（confirmImport）と、同じ値を書く。
 */
export async function relistProduct(productId: string): Promise<RelistProductResult> {
  // 認可はDBの最新状態で行う（JWTの shopId・role はログイン時点の値のため使わない）
  const authResult = await getAuthContext();
  if (!authResult.ok) {
    return { error: "認証が必要です。" };
  }
  const { userId, shopId } = authResult.context;

  // 他店舗の商品はDB取得の時点で除外する（存在しない商品と同じ扱いになる）
  const product = await prisma.product.findUnique({
    where: { id: productId, shopId },
    select: { status: true, soldAt: true, deletedAt: true },
  });
  if (!product) {
    return { error: "商品が見つかりません。" };
  }
  if (product.deletedAt) {
    return { error: HIDDEN_PRODUCT_ERROR };
  }
  if (product.status !== "SOLD") {
    return { error: NOT_SOLD };
  }

  try {
    await prisma.$transaction(async (tx) => {
      // 読んだときの soldAt も条件にして、履歴に残す前の販売日時が、実際に消した値と必ず同じになるようにする
      const { count } = await tx.product.updateMany({
        where: { id: productId, shopId, deletedAt: null, status: "SOLD", soldAt: product.soldAt },
        data: { status: "ACTIVE", soldAt: null, updatedById: userId },
      });
      if (count !== 1) {
        throw new ProductNotSoldError();
      }

      await tx.productHistory.create({
        data: {
          productId,
          action: "STATUS_CHANGE",
          changedById: userId,
          ...toRelistedHistory(product.soldAt),
        },
      });
    });
  } catch (error) {
    if (error instanceof ProductNotSoldError) {
      return { error: NOT_SOLD };
    }
    throw error;
  }

  revalidatePath("/[locale]/dashboard/products", "page");
  revalidatePath("/[locale]/dashboard/products/[productId]", "page");

  return { success: true };
}
