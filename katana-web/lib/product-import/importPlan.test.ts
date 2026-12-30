import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";

// 判定は純粋関数。masterCache.ts が読み込む本物の Prisma クライアントだけを避ける
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import {
  buildImportPlan,
  getImportPlanKey,
  isLargeSoldChange,
  type ImportPlanProduct,
  type ImportPlanRow,
} from "./importPlan";
import type { MasterCaches } from "./masterCache";

const masters: MasterCaches = {
  categories: new Map([["刀", "category-1"]]),
  makers: new Map(),
  appraisers: new Map(),
  grades: new Map(),
  periods: new Map(),
  provinces: new Map(),
  swordEras: new Map([["古刀", "era-1"]]),
  ranks: new Map(),
};

function product(productCode: string, values: Partial<ImportPlanProduct> = {}): ImportPlanProduct {
  return {
    id: `id-${productCode}`,
    productCode,
    status: "ACTIVE",
    deletedAt: null,
    title: "無銘",
    categoryId: "category-1",
    makerId: null,
    appraiserId: null,
    gradeId: null,
    rankId: null,
    periodId: null,
    provinceId: null,
    swordEraId: "era-1",
    price: null,
    bladeLength: null,
    curvature: null,
    ...values,
  };
}

let rowNumber = 1;
function row(productCode: string | null, raw: Record<string, string> = {}, values: Partial<ImportPlanRow> = {}): ImportPlanRow {
  rowNumber += 1;
  return {
    id: `row-${productCode}`,
    rowNumber,
    productCode,
    status: "SUCCESS",
    rawData: { product_code: productCode ?? "", name: "無銘", category: "刀", sword_era: "古刀", ...raw },
    ...values,
  };
}

const plan = (rows: ImportPlanRow[], products: ImportPlanProduct[], mode: "FULL" | "PARTIAL" = "FULL") =>
  buildImportPlan({ mode, rows, products, masters });
const codes = (products: ImportPlanProduct[]) => products.map((p) => p.productCode);

describe("buildImportPlan：SOLD にする商品", () => {
  it("全在庫では、ファイルにない販売中の商品だけを SOLD にする", () => {
    const result = plan([row("A")], [product("A"), product("B"), product("C", { status: "SOLD" })]);
    expect(codes(result.sold)).toEqual(["B"]);
    expect(result.activeCount).toBe(2);
  });

  it("追加・更新だけでは、SOLD にしない", () => {
    expect(plan([row("A")], [product("A"), product("B")], "PARTIAL").sold).toEqual([]);
  });

  it("エラーの行の商品は、SOLD にしない", () => {
    const result = plan([row("A", {}, { status: "ERROR" })], [product("A"), product("B")]);
    expect(codes(result.sold)).toEqual(["B"]);
    expect(result.matches).toEqual([]);
  });

  it("再検証でエラーになった行の商品も、SOLD にしない", () => {
    const result = plan([row("A", { category: "廃止した種類" })], [product("A")]);
    expect(result.sold).toEqual([]);
    expect(result.matches).toEqual([]);
    expect(result.invalidRows).toEqual([{ rowId: "row-A", message: "種類がマスタと一致しません: 廃止した種類" }]);
  });

  it("元のデータがない行は、エラーとして扱い、SOLD にしない", () => {
    const result = plan([row("A", {}, { rawData: null })], [product("A")]);
    expect(result.sold).toEqual([]);
    expect(result.invalidRows).toHaveLength(1);
  });

  it("全角・半角だけが違う管理番号の商品は、SOLD にしない（一致はせず、新しい商品になる）", () => {
    const result = plan([row("Ａ－１")], [product("A-1")]);
    expect(result.sold).toEqual([]);
    expect(result.creates.map((c) => c.data.productCode)).toEqual(["Ａ－１"]);
  });
});

describe("buildImportPlan：管理番号が読めない行", () => {
  it("管理番号が空のエラーの行の行番号を返す。空白だけの行（SKIPPED）は数えない", () => {
    const result = plan(
      [
        row(null, {}, { status: "ERROR", rowNumber: 5 }),
        row(null, {}, { status: "SKIPPED", rowNumber: 6 }),
        row("A", {}, { status: "ERROR", rowNumber: 7 }),
      ],
      [],
    );
    expect(result.unreadableRowNumbers).toEqual([5]);
  });
});

describe("buildImportPlan：新規・更新・販売中に戻す", () => {
  it.each(["FULL", "PARTIAL"] as const)("SOLD の商品が載っていたら、販売中に戻す（%s）", (mode) => {
    const [match] = plan([row("A")], [product("A", { status: "SOLD" })], mode).matches;
    expect(match).toMatchObject({ relist: true, changed: false });
  });

  it("SOLD の商品がエラーの行にあるときは、販売中に戻さない", () => {
    const result = plan([row("A", {}, { status: "ERROR" })], [product("A", { status: "SOLD" })]);
    expect(result.matches).toEqual([]);
  });

  it("今ある商品にない管理番号は、新規にする", () => {
    const result = plan([row("NEW", { price: "1000" })], []);
    expect(result.creates).toEqual([
      { rowId: "row-NEW", data: expect.objectContaining({ productCode: "NEW", price: 1000 }) },
    ]);
  });

  it("内容が違えば changed、同じなら変更なしにする", () => {
    const same = product("A", { price: 1000, bladeLength: new Prisma.Decimal("70.50") });
    expect(plan([row("A", { price: "1000", blade_length: "70.5" })], [same]).matches[0].changed).toBe(false);
    expect(plan([row("A", { price: "900", blade_length: "70.5" })], [same]).matches[0].changed).toBe(true);
    expect(plan([row("A", { price: "1000" })], [same]).matches[0].changed).toBe(true);
  });

  it("DB に入る小数2桁の値で比べる（四捨五入）", () => {
    const stored = product("A", { curvature: new Prisma.Decimal("1.01") });
    expect(plan([row("A", { curvature: "1.005" })], [stored]).matches[0].changed).toBe(false);
    expect(plan([row("A", { curvature: "1.004" })], [stored]).matches[0].changed).toBe(true);
  });
});

describe("buildImportPlan：非表示の商品", () => {
  const deletedAt = new Date("2026-12-30T00:00:00Z");

  it.each(["ACTIVE", "SOLD"] as const)("載っていても、更新も再掲載も新規登録もしない（%s）", (status) => {
    const hidden = product("A", { status, deletedAt });
    const result = plan([row("A", { price: "5" })], [hidden]);
    expect(result.hidden).toEqual([{ rowId: "row-A", product: hidden }]);
    expect(result).toMatchObject({ matches: [], creates: [], sold: [] });
  });

  it("全在庫で載っていなくても SOLD にせず、販売中の件数にも数えない", () => {
    const result = plan([row("A")], [product("A"), product("B", { deletedAt })]);
    expect(result).toMatchObject({ sold: [], hidden: [], activeCount: 1 });
  });
});

describe("isLargeSoldChange", () => {
  it.each([
    [0, 0, false],
    [0, 4, false],
    [1, 3, false],
    [2, 4, true],
    [1, 1, true],
  ])("SOLD %i 件・販売中 %i 件 → %s", (sold, activeCount, expected) => {
    const products = Array.from({ length: sold }, (_, i) => product(`P${i}`));
    expect(isLargeSoldChange({ sold: products, activeCount })).toBe(expected);
  });
});

describe("getImportPlanKey", () => {
  const products = [product("A"), product("B"), product("C"), product("D", { status: "SOLD" })];

  it("対象が同じなら、商品の並びや、ほかの商品の内容が変わっても同じ", () => {
    const key = getImportPlanKey(plan([row("A")], products));
    expect(getImportPlanKey(plan([row("A", { price: "5" })], [...products].reverse()))).toBe(key);
  });

  it("載っている商品が非表示になると変わる", () => {
    const hidden = products.map((p) => (p.productCode === "A" ? { ...p, deletedAt: new Date() } : p));
    expect(getImportPlanKey(plan([row("A")], hidden))).not.toBe(getImportPlanKey(plan([row("A")], products)));
  });

  it("SOLD になる商品・販売中に戻る商品・種類のどれかが違えば変わる", () => {
    const keys = [
      plan([row("A")], products),
      plan([row("A"), row("B")], products),
      plan([row("A"), row("D")], products),
      plan([row("A")], products, "PARTIAL"),
    ].map(getImportPlanKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
