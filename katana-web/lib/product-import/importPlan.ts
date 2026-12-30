import { createHash } from "node:crypto";
import { Prisma, type ImportMode, type ImportRowStatus, type ProductStatus } from "@prisma/client";
import { toProductSnapshot } from "@/lib/products/snapshot";
import { normalizeMasterValue, type MasterCaches } from "./masterCache";
import { validateRow, type ImportRowInput, type ValidatedRowData } from "./validateRow";

/** 判定に使う、保存済みの取込の行（ImportRow） */
export type ImportPlanRow = {
  id: string;
  rowNumber: number;
  productCode: string | null;
  status: ImportRowStatus;
  rawData: unknown;
};

/** 判定に使う、自店の商品（SOLD と非表示を含む全件を渡す） */
export type ImportPlanProduct = Parameters<typeof toProductSnapshot>[0] & {
  id: string;
  productCode: string;
  status: ProductStatus;
  /** 非表示にした日時。null なら表示中 */
  deletedAt: Date | null;
};

export type ImportPlan<P extends ImportPlanProduct = ImportPlanProduct> = {
  mode: ImportMode;
  /** 新しく登録する行 */
  creates: { rowId: string; data: ValidatedRowData }[];
  /** 今ある商品と一致した行。changed が false なら内容は同じ、relist が true なら SOLD から販売中に戻す */
  matches: { rowId: string; product: P; data: ValidatedRowData; changed: boolean; relist: boolean }[];
  /** 非表示の商品と一致したので、取り込まない行 */
  hidden: { rowId: string; product: P }[];
  /** SOLD にする商品（全在庫のときだけ） */
  sold: P[];
  /** アップロードの後にマスタが変わるなどして、エラーになった行 */
  invalidRows: { rowId: string; message: string }[];
  /** 管理番号が読めないエラーの行の行番号。1件でもあれば、全在庫では確定できない */
  unreadableRowNumbers: number[];
  /** 取込の前の、販売中の商品の件数 */
  activeCount: number;
};

/** DB の列（小数2桁）に入る値にそろえる。ファイルの桁が多いだけの商品を、変更とみなさないため */
function toStoredDecimal(value: number | null): number | null {
  return value === null
    ? null
    : new Prisma.Decimal(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber();
}

function hasChanges(product: ImportPlanProduct, data: ValidatedRowData): boolean {
  const before = toProductSnapshot(product);
  const after = toProductSnapshot({
    ...data,
    bladeLength: toStoredDecimal(data.bladeLength),
    curvature: toStoredDecimal(data.curvature),
  });
  return (Object.keys(after) as (keyof typeof after)[]).some((key) => before[key] !== after[key]);
}

/**
 * 取込の行と自店の商品から、確定で行うことを決める。DB は使わない。
 * プレビューの表示と確定の処理の両方がこの関数を使い、見せた内容と行う内容がずれないようにする。
 *
 * - 今ある商品との一致は、書かれたとおりの管理番号で調べる。
 * - SOLD にするかどうかは、全角・半角の違いを除いて比べる（ファイルに載っている商品を SOLD にしない側に倒す）。
 * - 非表示の商品は、ファイルに載っていても取り込まない。更新も再掲載もせず、SOLD にもしない。
 * - エラーの行の商品は「ファイルに載っていた」とみなす。SOLD にせず、販売中にも戻さない。
 */
export function buildImportPlan<P extends ImportPlanProduct>({
  mode,
  rows,
  products,
  masters,
}: {
  mode: ImportMode;
  rows: readonly ImportPlanRow[];
  products: readonly P[];
  masters: MasterCaches;
}): ImportPlan<P> {
  const productByCode = new Map(products.map((product) => [product.productCode, product]));
  const activeProducts = products.filter((product) => product.status === "ACTIVE" && !product.deletedAt);
  const codesInFile = new Set<string>();

  const plan: ImportPlan<P> = {
    mode,
    creates: [],
    matches: [],
    hidden: [],
    sold: [],
    invalidRows: [],
    unreadableRowNumbers: [],
    activeCount: activeProducts.length,
  };

  for (const row of rows) {
    const code = normalizeMasterValue(row.productCode ?? "");
    if (code !== "") {
      codesInFile.add(code);
    } else if (row.status === "ERROR") {
      plan.unreadableRowNumbers.push(row.rowNumber);
    }

    if (row.status !== "SUCCESS") continue;

    // マスタが検証時から変更された可能性があるため再検証する
    const result = row.rawData
      ? validateRow(row.rawData as ImportRowInput, masters)
      : ({ status: "SKIPPED" } as const);
    if (result.status !== "SUCCESS") {
      plan.invalidRows.push({
        rowId: row.id,
        message:
          result.status === "ERROR" ? result.message : "確定時点で内容を検証できませんでした。",
      });
      continue;
    }

    const { data } = result;
    const product = productByCode.get(data.productCode);
    if (product?.deletedAt) {
      plan.hidden.push({ rowId: row.id, product });
    } else if (product) {
      plan.matches.push({
        rowId: row.id,
        product,
        data,
        changed: hasChanges(product, data),
        relist: product.status === "SOLD",
      });
    } else {
      plan.creates.push({ rowId: row.id, data });
    }
  }

  if (mode === "FULL") {
    plan.sold = activeProducts.filter(
      (product) => !codesInFile.has(normalizeMasterValue(product.productCode)),
    );
  }

  return plan;
}

/** 販売中の商品の半分以上が SOLD になるか（一部だけのファイルを、全在庫として取り込む間違いへの警告に使う） */
export function isLargeSoldChange(plan: Pick<ImportPlan, "sold" | "activeCount">): boolean {
  return plan.sold.length > 0 && plan.sold.length * 2 >= plan.activeCount;
}

/**
 * プレビューで見せた対象（SOLD になる商品・販売中に戻る商品・非表示のため取り込まない商品）を表す値。
 * 確定のときに判定し直した結果と比べ、違えば確定を止める。
 */
export function getImportPlanKey(plan: ImportPlan): string {
  const soldIds = plan.sold.map((product) => product.id).sort();
  const relistedIds = plan.matches
    .filter((match) => match.relist)
    .map((match) => match.product.id)
    .sort();
  const hiddenIds = plan.hidden.map((row) => row.product.id).sort();
  return createHash("sha256")
    .update(JSON.stringify([plan.mode, soldIds, relistedIds, hiddenIds]))
    .digest("hex");
}
