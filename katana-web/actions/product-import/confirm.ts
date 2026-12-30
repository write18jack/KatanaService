"use server";

import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";
import { buildImportPlan, getImportPlanKey, type ImportPlan } from "@/lib/product-import/importPlan";
import { loadMasterCaches } from "@/lib/product-import/masterCache";
import { hasNewerCompletedImport } from "@/lib/product-import/newerImport";
import { shouldRecordPriceChange } from "@/lib/product-import/priceHistory";
import { toProductSnapshot } from "@/lib/products/snapshot";
import { toRelistedHistory, toSoldHistory } from "@/lib/products/statusChange";

/** planChanged：プレビューの後に対象が変わった。画面は一覧を読み直して、もう一度確かめてもらう */
type ConfirmImportResult = { success?: string; error?: string; planChanged?: boolean };

const confirmInputSchema = z.object({
  mode: z.enum(["FULL", "PARTIAL"]),
  planKey: z.string().min(1),
});
/** 店舗が選んだ種類と、プレビューで見せた対象を表す値（getImportPlanKey） */
export type ConfirmImportInput = z.infer<typeof confirmInputSchema>;

/** 1回の SQL に渡す件数。PostgreSQL のパラメータ数の上限を超えないように分ける */
const WRITE_CHUNK_SIZE = 500;

const HIDDEN_ROW_MESSAGE = "非表示の商品のため、取り込みませんでした。";

/** 条件付き更新でジョブの実行権（PENDING → PROCESSING）を取得できなかったことを示す */
class ImportJobNotClaimableError extends Error {}

/** 確定してよい条件を満たさないため、何も書かずに止めたことを示す。ジョブは PENDING のまま残る */
class ImportBlockedError extends Error {
  constructor(
    message: string,
    readonly planChanged = false,
  ) {
    super(message);
  }
}

function chunk<T>(items: readonly T[]): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += WRITE_CHUNK_SIZE) chunks.push(items.slice(i, i + WRITE_CHUNK_SIZE));
  return chunks;
}

type StoredProduct = Prisma.ProductGetPayload<object>;

/** 判定の結果を、商品・価格の履歴・変更の履歴・取込の行へ書く */
async function applyImportPlan(
  tx: Prisma.TransactionClient,
  plan: ImportPlan<StoredProduct>,
  { shopId, userId, importJobId, now }: { shopId: string; userId: string; importJobId: string; now: Date },
): Promise<{ soldCount: number; relistedCount: number }> {
  const priceChanges: Prisma.PriceHistoryCreateManyInput[] = [];
  const productChanges: Prisma.ProductHistoryCreateManyInput[] = [];
  let relistedCount = 0;

  for (const row of plan.invalidRows) {
    await tx.importRow.update({
      where: { id: row.rowId },
      data: { status: "ERROR", message: row.message },
    });
  }

  for (const rows of chunk(plan.hidden)) {
    await tx.importRow.updateMany({
      where: { id: { in: rows.map((row) => row.rowId) }, importJobId },
      data: { status: "SKIPPED", message: HIDDEN_ROW_MESSAGE },
    });
  }

  const newProducts = plan.creates.map(({ data }) => {
    const id = randomUUID();
    const newValue = toProductSnapshot(data);
    if (shouldRecordPriceChange(null, data.price)) {
      priceChanges.push({ productId: id, oldPrice: null, newPrice: data.price });
    }
    productChanges.push({
      productId: id,
      action: "IMPORT",
      changedById: userId,
      oldValue: Prisma.JsonNull,
      newValue,
    });
    return {
      id,
      shopId,
      productCode: data.productCode,
      ...newValue,
      createdById: userId,
      updatedById: userId,
      status: "ACTIVE" as const,
      listedAt: now,
    };
  });
  for (const data of chunk(newProducts)) await tx.product.createMany({ data });

  for (const { product, data, changed, relist } of plan.matches) {
    // 内容も状態も変わらない商品は書き換えず、履歴も増やさない（載っていたことは ImportRow に残る）
    if (!changed && !relist) continue;

    const newValue = toProductSnapshot(data);
    await tx.product.update({
      where: { id: product.id },
      data: {
        ...(changed && newValue),
        ...(relist && { status: "ACTIVE" as const, soldAt: null }),
        updatedById: userId,
      },
    });

    if (changed) {
      if (shouldRecordPriceChange(product.price, data.price)) {
        priceChanges.push({ productId: product.id, oldPrice: product.price, newPrice: data.price });
      }
      productChanges.push({
        productId: product.id,
        action: "IMPORT",
        changedById: userId,
        oldValue: toProductSnapshot(product),
        newValue,
      });
    }
    if (relist) {
      relistedCount += 1;
      productChanges.push({
        productId: product.id,
        action: "STATUS_CHANGE",
        changedById: userId,
        ...toRelistedHistory(product.soldAt, importJobId),
      });
    }
  }

  for (const products of chunk(plan.sold)) {
    const { count } = await tx.product.updateMany({
      where: { id: { in: products.map((product) => product.id) }, shopId, status: "ACTIVE" },
      data: { status: "SOLD", soldAt: now, updatedById: userId },
    });
    if (count !== products.length) {
      throw new Error("Some products to be marked as SOLD were not ACTIVE");
    }
  }
  for (const product of plan.sold) {
    productChanges.push({
      productId: product.id,
      action: "STATUS_CHANGE",
      changedById: userId,
      ...toSoldHistory(now, importJobId),
    });
  }

  for (const data of chunk(priceChanges)) await tx.priceHistory.createMany({ data });
  for (const data of chunk(productChanges)) await tx.productHistory.createMany({ data });

  return { soldCount: plan.sold.length, relistedCount };
}

/**
 * 検証済みImportJobを確定し、店舗が選んだ種類（全在庫／追加・更新だけ）で商品へ反映する。
 * Product / PriceHistory / ProductHistory / ImportJob(+ImportRow) の整合性を
 * 1トランザクションで保証する。
 * プレビューの一覧は表示のためだけに使い、対象は、ここで DB の最新の状態から判定し直す。
 */
export async function confirmImport(
  importJobId: string,
  input: ConfirmImportInput,
): Promise<ConfirmImportResult> {
  // 認可はDBの最新状態で行う（JWTの shopId・role はログイン時点の値のため使わない）
  const authResult = await getAuthContext();
  if (!authResult.ok) {
    return { error: "認証が必要です。" };
  }
  const { userId, shopId } = authResult.context;

  const parsedInput = confirmInputSchema.safeParse(input);
  if (!parsedInput.success) {
    return { error: "取込の種類を選んでください。" };
  }
  const { mode, planKey } = parsedInput.data;

  // 他店舗のジョブはDB取得の時点で除外する（存在しないジョブと同じ扱いになる）
  const importJob = await prisma.importJob.findUnique({
    where: { id: importJobId, shopId },
    include: { rows: true },
  });

  if (!importJob || importJob.shopId !== shopId) {
    return { error: "取込ジョブが見つかりません。" };
  }

  if (importJob.status !== "PENDING") {
    return { error: "このジョブはすでに処理済みです。" };
  }

  const masters = await loadMasterCaches();
  // 実行権を取得したか。rollback後はDB上の実行権を失っているため、FAILED記録の可否判断にだけ使う
  let claimed = false;

  try {
    await prisma.$transaction(
      async (tx) => {
        // 同時確定対策: PENDINGのジョブだけを条件付きでPROCESSINGにし、1件取れたリクエストだけが反映する。
        // 先行リクエストが確定済みなら条件に一致せず0件になる。
        const claim = await tx.importJob.updateMany({
          where: { id: importJobId, shopId, status: "PENDING" },
          data: { status: "PROCESSING" },
        });
        if (claim.count !== 1) {
          throw new ImportJobNotClaimableError();
        }
        claimed = true;

        // 店舗の行をロックして、同じ店舗の取込の確定と、商品の登録を待たせる
        // （商品の追加は、外部キーのために店舗の行の共有ロックを取る）。
        // 続けて商品の行をロックし、編集や「販売済みにする」を、この確定が終わるまで待たせる。
        await tx.$queryRaw`SELECT "id" FROM "Shop" WHERE "id" = ${shopId} FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "shopId" = ${shopId} ORDER BY "id" FOR UPDATE`;

        const products = await tx.product.findMany({ where: { shopId } });
        const plan = buildImportPlan({ mode, rows: importJob.rows, products, masters });

        if (mode === "FULL") {
          if (plan.unreadableRowNumbers.length > 0) {
            throw new ImportBlockedError(
              "商品コードが読めない行があるため、「全在庫」では取り込めません。ファイルを直すか、「追加・更新だけ」を選んでください。",
            );
          }
          if (await hasNewerCompletedImport(tx, shopId, importJob)) {
            throw new ImportBlockedError(
              "アップロードの後に別の取込が確定しているため、「全在庫」では取り込めません。最新のファイルをもう一度アップロードしてください。",
              true,
            );
          }
        }
        if (getImportPlanKey(plan) !== planKey) {
          throw new ImportBlockedError(
            "プレビューを表示した後に、対象の商品が変わりました。一覧をもう一度確かめてください。",
            true,
          );
        }

        const now = new Date();
        const counts = await applyImportPlan(tx, plan, { shopId, userId, importJobId, now });

        const completed = await tx.importJob.updateMany({
          where: { id: importJobId, shopId, status: "PROCESSING" },
          data: { status: "COMPLETED", completedAt: now, mode, ...counts },
        });
        if (completed.count !== 1) {
          throw new Error("ImportJob was not in PROCESSING state at completion");
        }
      },
      { timeout: 30000 },
    );
  } catch (error) {
    if (error instanceof ImportJobNotClaimableError) {
      return { error: "このジョブはすでに処理済みです。" };
    }
    if (error instanceof ImportBlockedError) {
      return { error: error.message, planChanged: error.planChanged };
    }
    console.error("Import confirm error:", error);
    if (claimed) {
      // rollbackでPENDINGへ戻っている場合だけFAILEDにする。
      // 他リクエストが確定済み（COMPLETED）・処理中（PROCESSING）のジョブは上書きしない。
      await prisma.importJob.updateMany({
        where: { id: importJobId, shopId, status: "PENDING" },
        data: { status: "FAILED", completedAt: new Date() },
      });
    }
    return { error: "取込の確定処理に失敗しました。" };
  }

  revalidatePath("/[locale]/dashboard/products", "page");
  revalidatePath("/[locale]/dashboard/products/[productId]", "page");
  revalidatePath("/[locale]/dashboard/import/[jobId]", "page");

  return { success: "取込を確定しました。" };
}
