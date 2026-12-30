/**
 * ImportJobの状態・結果の表示ロジック（純粋関数のみ）。
 * Dashboardの取り込み履歴と、Import詳細画面の両方から使う。
 */

export type ImportStatusTone = "pending" | "processing" | "completed" | "failed" | "unknown";

const STATUS_LABELS: Record<string, { label: string; tone: ImportStatusTone }> = {
  // PENDINGは「検証済みで、ユーザーの確定操作を待っている」状態
  PENDING: { label: "確認待ち", tone: "pending" },
  PROCESSING: { label: "処理中", tone: "processing" },
  COMPLETED: { label: "完了", tone: "completed" },
  FAILED: { label: "失敗", tone: "failed" },
};

/** 未知のstatusは捨てずに、DBの値をそのままラベルとして表示する。 */
export function getImportStatusDisplay(status: string): { label: string; tone: ImportStatusTone } {
  return STATUS_LABELS[status] ?? { label: status, tone: "unknown" };
}

/** 確定処理後のImportRowをstatus別にDB側で数えた結果。 */
export type ImportRowCounts = { success: number; error: number; skipped: number };

export type ImportResultInput = {
  status: string;
  /** 以下3つはアップロード時の検証で記録され、確定後も更新されない */
  totalRows: number;
  successRows: number;
  errorRows: number;
  /** COMPLETEDのジョブのみ取得する。ImportRowの記録が無い場合はnull（0件とは区別する） */
  rowCounts: ImportRowCounts | null;
} & ImportModeResult;

/** 確定のときに記録される、取込の種類と件数。確定の前と、記録を始める前のジョブはすべて null */
export type ImportModeResult = {
  mode: "FULL" | "PARTIAL" | null;
  soldCount: number | null;
  relistedCount: number | null;
};

const MODE_LABELS = { FULL: "全在庫", PARTIAL: "追加・更新だけ" } as const;

/** 確定した取込の種類と、SOLD・販売中に戻した件数。記録がなければ null */
export function describeImportMode({ mode, soldCount, relistedCount }: ImportModeResult): string | null {
  if (mode === null) return null;
  const count = (n: number | null) => `${(n ?? 0).toLocaleString("ja-JP")}件`;
  return [
    `種類：${MODE_LABELS[mode]}`,
    // 「追加・更新だけ」では SOLD にしないので、0件とは書かない
    ...(mode === "FULL" ? [`SOLD ${count(soldCount)}`] : []),
    `販売中に戻した商品 ${count(relistedCount)}`,
  ].join("・");
}

export type ImportResultDisplay = {
  primary: string;
  secondary: string | null;
  /** 取込の種類と、SOLD・販売中に戻した件数。記録がなければ null */
  mode: string | null;
};

const rows = (n: number) => `${n.toLocaleString("ja-JP")}行`;

/**
 * ImportJobの結果を、意味を取り違えないラベルで文章化する。
 * - 「検証OK」（アップロード時の検証を通過）と「反映」（商品へ実際に登録・更新）は別の数値として扱う。
 * - 「反映」の行数には、内容が今の商品と同じで、書き換えなかった行も含む。
 * - 新規登録/既存更新の内訳はDBに記録が無いため表示しない。
 */
export function describeImportResult(job: ImportResultInput): ImportResultDisplay {
  return { ...describeRows(job), mode: describeImportMode(job) };
}

function describeRows(job: ImportResultInput): Omit<ImportResultDisplay, "mode"> {
  const validation = `検証OK ${rows(job.successRows)}・エラー ${rows(job.errorRows)}・全 ${rows(job.totalRows)}`;

  switch (job.status) {
    case "COMPLETED":
      if (job.rowCounts === null) {
        return { primary: "反映行数の記録なし", secondary: `アップロード時: ${validation}` };
      }
      return {
        primary: `反映 ${rows(job.rowCounts.success)}`,
        secondary: `エラー ${rows(job.rowCounts.error)}・全 ${rows(job.totalRows)}`,
      };
    case "FAILED":
      // 確定処理は1トランザクションのため、失敗時は商品へ一切反映されない
      return { primary: "反映なし（商品は変更されていません）", secondary: `アップロード時: ${validation}` };
    case "PENDING":
      return { primary: "未反映（確定待ち）", secondary: validation };
    default:
      return { primary: "未反映", secondary: validation };
  }
}
