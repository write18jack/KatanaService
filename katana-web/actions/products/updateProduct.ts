"use server";

import { revalidatePath } from "next/cache";
import { toProductData, updateProductSchema } from "@/actions/validation/product-schema";
import { getAuthContext } from "@/lib/auth/context";
import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import { prisma } from "@/lib/prisma";
import { shouldRecordPriceChange } from "@/lib/product-import/priceHistory";
import { findMasterError } from "@/lib/products/masters";
import { toProductSnapshot } from "@/lib/products/snapshot";
import { HIDDEN_PRODUCT_ERROR } from "@/lib/products/visibility";

export type UpdateProductResult = { productId: string; unchanged: boolean; error?: undefined } | { error: string };

const NOT_FOUND_ERROR = "商品が見つかりません。";
const SOLD_ERROR = "販売済みの商品は編集できません。";
const CONFLICT_ERROR =
  "編集している間に、この商品がほかの操作で変更されました。画面を読み直して、もう一度編集してください。";

/** 条件付き更新が1件にならなかったことを示す（transactionをrollbackさせるために投げる） */
class ProductChangedError extends Error {}

/**
 * 自店の販売中の商品を編集する。管理番号は変えられない（取込が、管理番号で同じ商品かどうかを判断するため）。
 * - 認可は DB の最新の状態で行う。他店の商品は、ない商品と同じ扱いにする。
 * - expectedUpdatedAt は、編集の画面を開いたときの商品の updatedAt（ISO 形式）。その後に取込やほかの人の操作で
 *   変わっていたら、上書きしない。
 * - 商品・価格の履歴（価格が変わったとき）・変更の履歴を、1つのトランザクションで書く。何も変わっていなければ書かない。
 * - DB 障害などの例外は捕捉せずに伝播させる。
 */
export async function updateProduct(
  productId: unknown,
  expectedUpdatedAt: unknown,
  values: unknown,
): Promise<UpdateProductResult> {
  const authResult = await getAuthContext();
  if (!authResult.ok) {
    return { error: "この操作を行う権限がありません。" };
  }
  const { userId, shopId } = authResult.context;

  const parsed = updateProductSchema.safeParse(values);
  if (typeof productId !== "string" || typeof expectedUpdatedAt !== "string" || !parsed.success) {
    return { error: "入力内容が正しくありません。" };
  }
  const data = toProductData(parsed.data);

  const product = await prisma.product.findUnique({
    where: { id: productId, shopId },
    select: {
      id: true,
      status: true,
      deletedAt: true,
      updatedAt: true,
      title: true,
      categoryId: true,
      makerId: true,
      appraiserId: true,
      gradeId: true,
      rankId: true,
      periodId: true,
      provinceId: true,
      swordEraId: true,
      price: true,
      bladeLength: true,
      curvature: true,
    },
  });
  if (!product) {
    return { error: NOT_FOUND_ERROR };
  }
  if (product.deletedAt) {
    return { error: HIDDEN_PRODUCT_ERROR };
  }
  if (product.status !== "ACTIVE") {
    return { error: SOLD_ERROR };
  }
  if (product.updatedAt.toISOString() !== expectedUpdatedAt) {
    return { error: CONFLICT_ERROR };
  }

  const oldValue = toProductSnapshot(product);
  const newValue = toProductSnapshot(data);
  if (JSON.stringify(oldValue) === JSON.stringify(newValue)) {
    return { productId: product.id, unchanged: true };
  }

  const masterError = findMasterError(data, await getMarketFilterMasters(), product);
  if (masterError) {
    return { error: masterError };
  }

  try {
    await prisma.$transaction(async (tx) => {
      // 読んだ後に変わっていたら（販売済み・非表示になった場合も含む）、条件に一致せず0件になる
      const { count } = await tx.product.updateMany({
        where: { id: product.id, shopId, deletedAt: null, status: "ACTIVE", updatedAt: product.updatedAt },
        data: { ...data, updatedById: userId },
      });
      if (count !== 1) {
        throw new ProductChangedError();
      }

      if (shouldRecordPriceChange(product.price, data.price)) {
        await tx.priceHistory.create({
          data: { productId: product.id, oldPrice: product.price, newPrice: data.price },
        });
      }

      await tx.productHistory.create({
        data: { productId: product.id, action: "UPDATE", changedById: userId, oldValue, newValue },
      });
    });
  } catch (error) {
    if (error instanceof ProductChangedError) {
      return { error: CONFLICT_ERROR };
    }
    throw error;
  }

  revalidatePath("/[locale]/dashboard/products", "page");
  revalidatePath("/[locale]/dashboard/products/[productId]", "page");

  return { productId: product.id, unchanged: false };
}
