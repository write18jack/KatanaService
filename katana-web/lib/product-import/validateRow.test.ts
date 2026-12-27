import { describe, expect, it, vi } from "vitest";

// validateRow は純粋関数。masterCache.ts が読み込む本物の Prisma クライアントだけを避ける
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import type { MasterCaches } from "./masterCache";
import { validateRow, type ImportRowInput } from "./validateRow";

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

function validate(values: ImportRowInput) {
  return validateRow({ product_code: "A-001", name: "無銘", category: "刀", sword_era: "古刀", ...values }, masters);
}

describe("validateRow: 値の上限（DBの列に合わせる）", () => {
  it.each([
    ["price", "2147483647", { price: 2147483647 }],
    ["blade_length", "999.99", { bladeLength: 999.99 }],
    ["curvature", "99.99", { curvature: 99.99 }],
    ["product_code", "a".repeat(100), { productCode: "a".repeat(100) }],
    ["name", "あ".repeat(255), { title: "あ".repeat(255) }],
  ])("%s は上限ちょうどなら通る", (column, value, expected) => {
    expect(validate({ [column]: value })).toMatchObject({ status: "SUCCESS", data: expected });
  });

  it.each([
    ["price", "2147483648", "販売価格は2,147,483,647以下で入力してください: 2147483648"],
    // 999.995 は、DB で小数第2位に丸めると 1000.00 になり、列に入らない
    ["blade_length", "999.995", "刃長は999.99以下で入力してください: 999.995"],
    ["blade_length", "1000", "刃長は999.99以下で入力してください: 1000"],
    ["curvature", "99.995", "反りは99.99以下で入力してください: 99.995"],
    ["curvature", "100", "反りは99.99以下で入力してください: 100"],
    ["product_code", "a".repeat(101), "商品コードは100文字以内で入力してください。"],
    ["name", "あ".repeat(256), "品名は255文字以内で入力してください。"],
  ])("%s が上限を超えたら、その行をエラーにする（%s）", (column, value, message) => {
    expect(validate({ [column]: value })).toEqual({ status: "ERROR", message });
  });

  it("価格・刃長・反りが空欄なら、これまでどおり null にする", () => {
    expect(validate({})).toMatchObject({ status: "SUCCESS", data: { price: null, bladeLength: null, curvature: null } });
  });

  it.each([
    ["price", "0"],
    ["price", "1.5"],
    ["blade_length", "0"],
    ["curvature", "-1"],
  ])("%s の下限などの検証は変わらない（%s はエラー）", (column, value) => {
    expect(validate({ [column]: value }).status).toBe("ERROR");
  });
});
