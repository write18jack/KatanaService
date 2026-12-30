import type { ImportMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildImportPlan,
  getImportPlanKey,
  isLargeSoldChange,
  type ImportPlan,
  type ImportPlanProduct,
  type ImportPlanRow,
} from "./importPlan";
import { loadMasterCaches } from "./masterCache";
import { hasNewerCompletedImport } from "./newerImport";

export type ImportPreviewProduct = { id: string; productCode: string; title: string };

/** 種類ごとの、確定したときに起きること。Client Component へ渡すので、画面に出す値だけを持つ */
export type ImportModePreview = {
  planKey: string;
  createCount: number;
  updateCount: number;
  unchangedCount: number;
  invalidCount: number;
  relisted: ImportPreviewProduct[];
  sold: ImportPreviewProduct[];
  /** 非表示のため取り込まない商品 */
  hidden: ImportPreviewProduct[];
  activeCount: number;
  isLargeSold: boolean;
};

export type ImportPreview = Record<ImportMode, ImportModePreview> & {
  /** 商品コードが読めないエラーの行。1件でもあれば、全在庫では確定できない */
  unreadableRowNumbers: number[];
  /** アップロードの後に別の取込が確定した。全在庫では確定できない */
  hasNewerImport: boolean;
};

const toPreviewProduct = ({ id, productCode, title }: ImportPlanProduct): ImportPreviewProduct => ({
  id,
  productCode,
  title,
});

function toModePreview(plan: ImportPlan): ImportModePreview {
  return {
    planKey: getImportPlanKey(plan),
    createCount: plan.creates.length,
    updateCount: plan.matches.filter((match) => match.changed).length,
    unchangedCount: plan.matches.filter((match) => !match.changed && !match.relist).length,
    invalidCount: plan.invalidRows.length,
    relisted: plan.matches.filter((match) => match.relist).map((match) => toPreviewProduct(match.product)),
    sold: plan.sold.map(toPreviewProduct),
    hidden: plan.hidden.map((row) => toPreviewProduct(row.product)),
    activeCount: plan.activeCount,
    isLargeSold: isLargeSoldChange(plan),
  };
}

/**
 * 確定待ちのジョブについて、「全在庫」と「追加・更新だけ」のそれぞれで何が起きるかを調べる。読み取りだけ。
 * 認可はしないので、shopId には requireDashboardContext() が返す DB 由来の値を、job には自店のジョブを渡すこと。
 */
export async function getImportPreview(
  shopId: string,
  job: { id: string; createdAt: Date; rows: ImportPlanRow[] },
): Promise<ImportPreview> {
  const [masters, products, hasNewerImport] = await Promise.all([
    loadMasterCaches(),
    prisma.product.findMany({ where: { shopId }, orderBy: { productCode: "asc" } }),
    hasNewerCompletedImport(prisma, shopId, job),
  ]);
  const input = { rows: job.rows, products, masters };
  const full = buildImportPlan({ ...input, mode: "FULL" });

  return {
    FULL: toModePreview(full),
    PARTIAL: toModePreview(buildImportPlan({ ...input, mode: "PARTIAL" })),
    unreadableRowNumbers: full.unreadableRowNumbers,
    hasNewerImport,
  };
}
