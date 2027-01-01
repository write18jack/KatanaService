import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 商品（Product）を「読み取る」コードの棚卸し。非表示の商品（deletedAt あり）の除き忘れを防ぐ。
 * 新しい読み取り経路を足したら、非表示の商品をどう扱うかを決めてから、ここへ追記する。
 * 市場の集計は、必ず marketFilterWhere か marketFilterSql（どちらも非表示の商品を除く）を通す。
 */
const ROOT = path.resolve(__dirname, "../..");
const SCAN_DIRS = ["app", "actions", "lib", "data", "components"];
const EXCLUDE = [/\.test\.tsx?$/, /^lib\/generated\//, /^lib\/testing\//, /^lib\/market-analytics\/testHelpers\.ts$/];

const READ_PATTERNS = [
  /\.product\.(find|count|aggregate|groupBy)/g,
  /\b(FROM|JOIN)\s+"Product"/g,
  // Shop・マスタなどから、関連の商品を読む形
  /\bproducts\s*:\s*(true\b|\{\s*(select|include|where|orderBy|take)\b)/g,
];

/** 市場の集計：読み取りの数だけ、非表示の商品を除く共通の条件を使う */
const MARKET = [
  "lib/market-analytics/currentMetrics.ts",
  "lib/market-analytics/priceTrend.ts",
  "lib/market-analytics/soldMetrics.ts",
  "lib/market-products/list.ts",
];

/** 市場の商品の詳細：非表示の商品と、無効な店舗の商品を除く条件を持つ */
const MARKET_DETAIL = ["lib/market-products/detail.ts"];

/** 自店の商品：非表示の商品を除く条件（deletedAt: null）を持つ */
const OWN_VISIBLE_ONLY = ["lib/dashboard/dashboardData.ts", "lib/products/list.ts"];

/** 自店の商品：非表示の商品も読む。読んだ後の扱いは、右の説明のとおり */
const HANDLES_HIDDEN: Record<string, string> = {
  "actions/product-import/confirm.ts": "buildImportPlan が非表示の商品を分け、行を SKIPPED にする",
  "actions/products/createProduct.ts": "管理番号の重複が、非表示の商品によるものかを確かめる",
  "actions/products/markSold.ts": "非表示の商品なら拒む",
  "actions/products/productVisibility.ts": "非表示にする・表示に戻す",
  "actions/products/relistProduct.ts": "非表示の商品なら拒む",
  "actions/products/updateProduct.ts": "非表示の商品なら拒む",
  "lib/product-import/preview.ts": "buildImportPlan が非表示の商品を分け、一覧で見せる",
  "lib/products/detail.ts": "表示に戻せるように、非表示の日時と一緒に返す",
  "lib/products/edit.ts": "非表示の日時も返し、編集のページが詳細へ移す",
};

function sourceFiles(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(path.join(ROOT, dir));
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const relative = path.posix.join(dir, entry);
    if (statSync(path.join(ROOT, relative)).isDirectory()) return sourceFiles(relative);
    return /\.(ts|tsx)$/.test(entry) && !EXCLUDE.some((re) => re.test(relative)) ? [relative] : [];
  });
}

/** コメントを除いたソース */
const code = (file: string) =>
  readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

const countReads = (source: string) => READ_PATTERNS.reduce((sum, re) => sum + (source.match(re)?.length ?? 0), 0);

describe("商品の読み取り経路", () => {
  it("商品を読み取るコードは、非表示の商品の扱いを確かめた経路だけ", () => {
    const readers = SCAN_DIRS.flatMap(sourceFiles).filter((file) => countReads(code(file)) > 0);

    expect(readers.sort()).toEqual([...MARKET, ...MARKET_DETAIL, ...OWN_VISIBLE_ONLY, ...Object.keys(HANDLES_HIDDEN)].sort());
  });

  it.each(MARKET)("%s は、共通の条件で非表示の商品を除く", (file) => {
    const functions = code(file).split(/^export async function /m).slice(1);
    const readers = functions.filter((source) => countReads(source) > 0);

    expect(readers.length).toBeGreaterThan(0);
    for (const source of readers) expect(source).toMatch(/\bmarketFilter(Where|Sql)\(filters\)/);
  });

  it.each(MARKET_DETAIL)("%s は、非表示の商品と無効な店舗の商品を除く条件を持つ", (file) => {
    expect(code(file)).toContain("deletedAt: null, shop: { isActive: true }");
  });

  it.each(OWN_VISIBLE_ONLY)("%s は、非表示の商品を除く条件を持つ", (file) => {
    expect(code(file)).toContain("deletedAt: null");
  });
});
