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
const MARKET = ["lib/market-analytics/currentMetrics.ts", "lib/market-analytics/priceTrend.ts", "lib/market-analytics/soldMetrics.ts"];

/** 自店の商品：非表示の商品を除く条件（deletedAt: null）を持つ */
const OWN_VISIBLE_ONLY = ["lib/dashboard/dashboardData.ts", "lib/products/list.ts"];

/** 自店の商品：非表示の商品の扱いが、まだ決まった形になっていない（docs/PLAN-product-hiding.md の Step 3-3・3-4 で直す） */
const PENDING = [
  "actions/product-import/confirm.ts",
  "actions/products/markSold.ts",
  "actions/products/relistProduct.ts",
  "actions/products/updateProduct.ts",
  "lib/product-import/preview.ts",
  "lib/products/detail.ts",
  "lib/products/edit.ts",
];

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

    expect(readers.sort()).toEqual([...MARKET, ...OWN_VISIBLE_ONLY, ...PENDING].sort());
  });

  it.each(MARKET)("%s は、共通の条件で非表示の商品を除く", (file) => {
    const functions = code(file).split(/^export async function /m).slice(1);
    const readers = functions.filter((source) => countReads(source) > 0);

    expect(readers.length).toBeGreaterThan(0);
    for (const source of readers) expect(source).toMatch(/\bmarketFilter(Where|Sql)\(filters\)/);
  });

  it.each(OWN_VISIBLE_ONLY)("%s は、非表示の商品を除く条件を持つ", (file) => {
    expect(code(file)).toContain("deletedAt: null");
  });
});
