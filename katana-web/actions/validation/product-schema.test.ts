import { describe, expect, it } from "vitest";
import { createProductSchema, toProductData, type ProductFormValues } from "./product-schema";

const VALID: ProductFormValues = {
  productCode: " A-001 ",
  title: " 無銘 ",
  price: "",
  categoryId: "category-1",
  swordEraId: "era-1",
  makerId: "",
  appraiserId: "",
  gradeId: "",
  rankId: "",
  periodId: "",
  provinceId: "",
  bladeLength: "",
  curvature: "",
};

function errorsOf(values: Partial<ProductFormValues>) {
  const result = createProductSchema.safeParse({ ...VALID, ...values });
  return result.success ? [] : result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
}

function dataOf(values: Partial<ProductFormValues>) {
  return toProductData(createProductSchema.parse({ ...VALID, ...values }));
}

describe("createProductSchema", () => {
  it("必須の4項目だけで通り、前後の空白を除く。空欄は null にする", () => {
    const parsed = createProductSchema.parse(VALID);
    expect(parsed).toMatchObject({ productCode: "A-001", title: "無銘" });
    expect(toProductData(parsed)).toEqual({
      title: "無銘",
      categoryId: "category-1",
      swordEraId: "era-1",
      makerId: null,
      appraiserId: null,
      gradeId: null,
      rankId: null,
      periodId: null,
      provinceId: null,
      price: null,
      bladeLength: null,
      curvature: null,
    });
  });

  it.each([
    [{ productCode: "  " }, "productCode: 管理番号は必須です"],
    [{ productCode: "a".repeat(101) }, "productCode: 管理番号は100文字以内で入力してください"],
    [{ title: "" }, "title: 品名は必須です"],
    [{ title: "あ".repeat(256) }, "title: 品名は255文字以内で入力してください"],
    [{ categoryId: "" }, "categoryId: 種類を選んでください"],
    [{ swordEraId: "" }, "swordEraId: 区分を選んでください"],
  ])("必須と文字数：%j はエラー", (values, message) => {
    expect(errorsOf(values)).toEqual([message]);
  });

  it.each([
    ["1", 1],
    ["1500000", 1500000],
    ["1,500,000", 1500000],
    ["１５００００", 150000],
    ["2147483647", 2147483647],
  ])("価格 %s は %d になる", (price, expected) => {
    expect(dataOf({ price }).price).toBe(expected);
  });

  it.each(["0", "-1", "1.5", "1,5", "150万", "1e6", "0x10"])("価格 %s はエラー", (price) => {
    expect(errorsOf({ price })).toEqual(["price: 価格は1以上の整数で入力してください"]);
  });

  it("価格は、DB の列の上限を超えるとエラー", () => {
    expect(errorsOf({ price: "2147483648" })).toEqual(["price: 価格は2,147,483,647以下で入力してください"]);
  });

  it("刃長と反りは、小数第2位まで。反りだけ 0 を許す", () => {
    expect(dataOf({ bladeLength: "70.55", curvature: "0" })).toMatchObject({ bladeLength: 70.55, curvature: 0 });
    expect(dataOf({ bladeLength: "999.99", curvature: "99.99" })).toMatchObject({ bladeLength: 999.99, curvature: 99.99 });
    expect(errorsOf({ bladeLength: "0" })).toEqual(["bladeLength: 刃長は0より大きい数値（小数第2位まで）で入力してください"]);
    expect(errorsOf({ bladeLength: "70.555" })).toHaveLength(1);
    expect(errorsOf({ bladeLength: "1000" })).toEqual(["bladeLength: 刃長は999.99以下で入力してください"]);
    expect(errorsOf({ curvature: "-1" })).toEqual(["curvature: 反りは0以上の数値（小数第2位まで）で入力してください"]);
    expect(errorsOf({ curvature: "100" })).toEqual(["curvature: 反りは99.99以下で入力してください"]);
  });
});
