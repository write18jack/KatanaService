"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { createProductSchema, toProductData } from "@/actions/validation/product-schema";
import { getAuthContext } from "@/lib/auth/context";
import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import { prisma } from "@/lib/prisma";
import { shouldRecordPriceChange } from "@/lib/product-import/priceHistory";
import { findMasterError } from "@/lib/products/masters";
import { toProductSnapshot } from "@/lib/products/snapshot";

export type CreateProductResult = { productId: string; error?: undefined } | { error: string };

const CODE_TAKEN_ERROR = "この管理番号の商品は、すでに登録されています。";
const CODE_HIDDEN_ERROR =
  "この管理番号は、非表示の商品が使っています。商品の一覧で「非表示」を選んでその商品を開き、表示に戻してから編集してください。";

/**
 * 自店の商品を1件登録する（状態は ACTIVE）。
 * - 認可は DB の最新の状態で行い、店舗は DB 由来の shopId に固定する（入力の shopId・status などは受け取らない）。
 * - 商品・価格の履歴（価格があるとき）・変更の履歴を、1つのトランザクションで書く。取込の新規登録と同じ形にする。
 * - 管理番号は店舗の中で一意。重複は DB の一意制約で確かめる（同時の登録でも片方だけが通る）。
 *   非表示の商品と重なったときは、一覧に出ていない理由が分かるように、別の案内を返す。
 * - DB 障害などの例外は捕捉せずに伝播させる。
 */
export async function createProduct(values: unknown): Promise<CreateProductResult> {
  const authResult = await getAuthContext();
  if (!authResult.ok) {
    return { error: "この操作を行う権限がありません。" };
  }
  const { userId, shopId } = authResult.context;

  const parsed = createProductSchema.safeParse(values);
  if (!parsed.success) {
    return { error: "入力内容が正しくありません。" };
  }
  const { productCode, ...rest } = parsed.data;
  const data = toProductData(rest);

  const masterError = findMasterError(data, await getMarketFilterMasters());
  if (masterError) {
    return { error: masterError };
  }

  let productId: string;
  try {
    productId = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          ...data,
          productCode,
          shopId,
          status: "ACTIVE",
          listedAt: new Date(),
          createdById: userId,
          updatedById: userId,
        },
        select: { id: true },
      });

      if (shouldRecordPriceChange(null, data.price)) {
        await tx.priceHistory.create({
          data: { productId: product.id, oldPrice: null, newPrice: data.price },
        });
      }

      await tx.productHistory.create({
        data: {
          productId: product.id,
          action: "CREATE",
          changedById: userId,
          oldValue: Prisma.JsonNull,
          newValue: toProductSnapshot(data),
        },
      });

      return product.id;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await prisma.product.findUnique({
        where: { shopId_productCode: { shopId, productCode } },
        select: { deletedAt: true },
      });
      if (existing?.deletedAt) return { error: CODE_HIDDEN_ERROR };
      return { error: CODE_TAKEN_ERROR };
    }
    throw error;
  }

  revalidatePath("/[locale]/dashboard/products", "page");

  return { productId };
}
