import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

// 認可の結果だけをモックする。DB の照合そのものは lib/auth/context.test.ts で検証する
vi.mock("@/lib/auth/context", () => ({ getAuthContext: vi.fn() }));

vi.mock("@/lib/dashboard/marketFilterMasters", () => ({ getMarketFilterMasters: vi.fn() }));

const tx = vi.hoisted(() => ({
  product: { updateMany: vi.fn() },
  priceHistory: { create: vi.fn() },
  productHistory: { create: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: { product: { findUnique: vi.fn() }, $transaction: vi.fn() } }));

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import { prisma } from "@/lib/prisma";
import { updateProduct } from "./updateProduct";

const mockedAuthContext = vi.mocked(getAuthContext);
const mockedMasters = vi.mocked(getMarketFilterMasters);
const mockedFindUnique = vi.mocked(prisma.product.findUnique);
const mockedTransaction = vi.mocked(prisma.$transaction);

const UPDATED_AT = new Date("2026-12-02T00:00:00.123Z");
const OPENED_AT = UPDATED_AT.toISOString();
const CURRENT = {
  id: "product-1",
  status: "ACTIVE",
  updatedAt: UPDATED_AT,
  title: "無銘",
  categoryId: "category-1",
  swordEraId: "era-1",
  makerId: "maker-inactive",
  appraiserId: null,
  gradeId: null,
  rankId: null,
  periodId: null,
  provinceId: null,
  price: 1500000,
  bladeLength: new Prisma.Decimal("70.50"),
  curvature: null,
};
/** 今の値と同じ入力 */
const SAME = {
  title: "無銘",
  price: "1500000",
  categoryId: "category-1",
  swordEraId: "era-1",
  makerId: "maker-inactive",
  appraiserId: "",
  gradeId: "",
  rankId: "",
  periodId: "",
  provinceId: "",
  bladeLength: "70.5",
  curvature: "",
};
const CONFLICT = expect.stringContaining("ほかの操作で変更されました");

beforeEach(() => {
  vi.clearAllMocks();
  mockedAuthContext.mockResolvedValue({ ok: true, context: { userId: "user-a", shopId: "shop-a", role: "STORE" } });
  mockedMasters.mockResolvedValue({
    categoryId: [{ id: "category-1", name: "刀" }],
    swordEraId: [{ id: "era-1", name: "古刀" }],
    makerId: [{ id: "maker-1", name: "正宗" }],
    gradeId: [], rankId: [], periodId: [], provinceId: [], appraiserId: [],
  });
  mockedFindUnique.mockResolvedValue(CURRENT as never);
  tx.product.updateMany.mockResolvedValue({ count: 1 });
  mockedTransaction.mockImplementation((async (run: (client: typeof tx) => unknown) => run(tx)) as never);
});

function expectNothingWritten() {
  expect(mockedTransaction).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
}

describe("updateProduct", () => {
  it.each(["UNAUTHENTICATED", "USER_NOT_FOUND", "SESSION_REVOKED", "SHOP_INACTIVE"] as const)(
    "認可に失敗（%s）したら、理由を出さずに拒否し、商品を読まない",
    async (reason) => {
      mockedAuthContext.mockResolvedValue({ ok: false, reason });

      await expect(updateProduct("product-1", OPENED_AT, SAME)).resolves.toEqual({ error: "この操作を行う権限がありません。" });
      expect(mockedFindUnique).not.toHaveBeenCalled();
      expectNothingWritten();
    },
  );

  it.each([
    [{ not: "id" }, OPENED_AT, SAME],
    ["product-1", undefined, SAME],
    ["product-1", OPENED_AT, { ...SAME, title: "" }],
    ["product-1", OPENED_AT, null],
  ])("入力が正しくなければ（%j, %j, %j）、商品を読まずに拒否する", async (id, openedAt, values) => {
    await expect(updateProduct(id, openedAt, values)).resolves.toEqual({ error: "入力内容が正しくありません。" });
    expect(mockedFindUnique).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it("DB 由来の店舗で絞って読む。なければ（他店の商品を含む）、見つからないとだけ返す", async () => {
    mockedFindUnique.mockResolvedValue(null);

    await expect(updateProduct("product-b", OPENED_AT, { ...SAME, shopId: "shop-b" })).resolves.toEqual({
      error: "商品が見つかりません。",
    });
    expect(mockedFindUnique.mock.calls[0][0].where).toEqual({ id: "product-b", shopId: "shop-a" });
    expectNothingWritten();
  });

  it("非表示の商品は編集できない", async () => {
    mockedFindUnique.mockResolvedValue({ ...CURRENT, deletedAt: new Date() } as never);

    await expect(updateProduct("product-1", OPENED_AT, { ...SAME, price: "1" })).resolves.toEqual({
      error: "非表示の商品は変更できません。先に「表示に戻す」を行ってください。",
    });
    expectNothingWritten();
  });

  it("販売済みの商品は編集できない", async () => {
    mockedFindUnique.mockResolvedValue({ ...CURRENT, status: "SOLD" } as never);

    await expect(updateProduct("product-1", OPENED_AT, { ...SAME, price: "1" })).resolves.toEqual({
      error: "販売済みの商品は編集できません。",
    });
    expectNothingWritten();
  });

  it("画面を開いた後に商品が変わっていたら、上書きしない", async () => {
    await expect(updateProduct("product-1", "2026-12-01T00:00:00.000Z", { ...SAME, price: "1" })).resolves.toEqual({
      error: CONFLICT,
    });
    expectNothingWritten();
  });

  it("何も変わっていなければ、書き込まない", async () => {
    await expect(updateProduct("product-1", OPENED_AT, SAME)).resolves.toEqual({ productId: "product-1", unchanged: true });
    expectNothingWritten();
  });

  it("価格を変えたら、商品・価格の履歴・変更の履歴を1つのトランザクションで書く", async () => {
    await expect(updateProduct("product-1", OPENED_AT, { ...SAME, price: "1,400,000" })).resolves.toEqual({
      productId: "product-1",
      unchanged: false,
    });

    expect(mockedTransaction).toHaveBeenCalledTimes(1);
    const update = tx.product.updateMany.mock.calls[0][0];
    // 読んだ後の変更（販売済みになることを含む）も、条件で止める
    expect(update.where).toEqual({ id: "product-1", shopId: "shop-a", deletedAt: null, status: "ACTIVE", updatedAt: UPDATED_AT });
    expect(update.data).toMatchObject({ title: "無銘", price: 1400000, bladeLength: 70.5, updatedById: "user-a" });
    expect(tx.priceHistory.create).toHaveBeenCalledWith({
      data: { productId: "product-1", oldPrice: 1500000, newPrice: 1400000 },
    });
    expect(tx.productHistory.create.mock.calls[0][0].data).toMatchObject({
      productId: "product-1",
      action: "UPDATE",
      changedById: "user-a",
      oldValue: { price: 1500000, bladeLength: 70.5 },
      newValue: { price: 1400000, bladeLength: 70.5 },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/dashboard/products", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/dashboard/products/[productId]", "page");
  });

  it("価格を空にしたら、価格なしになったことを履歴に残す", async () => {
    await updateProduct("product-1", OPENED_AT, { ...SAME, price: "" });

    expect(tx.priceHistory.create).toHaveBeenCalledWith({ data: { productId: "product-1", oldPrice: 1500000, newPrice: null } });
  });

  it("価格以外だけを変えたら、価格の履歴は作らない", async () => {
    await updateProduct("product-1", OPENED_AT, { ...SAME, title: "無銘 古備前" });

    expect(tx.priceHistory.create).not.toHaveBeenCalled();
    expect(tx.productHistory.create).toHaveBeenCalledTimes(1);
  });

  it("管理番号・状態・店舗などは、送られても変えない", async () => {
    await updateProduct("product-1", OPENED_AT, {
      ...SAME, title: "変更", productCode: "B-999", status: "SOLD", soldAt: new Date(), shopId: "shop-b",
    });

    const { data } = tx.product.updateMany.mock.calls[0][0];
    for (const key of ["productCode", "status", "soldAt", "shopId"]) expect(data).not.toHaveProperty(key);
  });

  it("マスタ：今の値は無効になっていても保存でき、新しく選ぶ値は有効なマスタに限る", async () => {
    await expect(updateProduct("product-1", OPENED_AT, { ...SAME, title: "変更" })).resolves.toMatchObject({ unchanged: false });

    vi.clearAllMocks();
    const result = await updateProduct("product-1", OPENED_AT, { ...SAME, makerId: "maker-other" });
    expect(result.error).toContain("作者・刀匠の選択が正しくありません。");
    expectNothingWritten();
  });

  it("読んだ直後にほかの操作で変わったら、履歴を書かずに止める", async () => {
    tx.product.updateMany.mockResolvedValue({ count: 0 });

    await expect(updateProduct("product-1", OPENED_AT, { ...SAME, price: "1" })).resolves.toEqual({ error: CONFLICT });
    expect(tx.priceHistory.create).not.toHaveBeenCalled();
    expect(tx.productHistory.create).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("DB の例外は、そのまま伝える", async () => {
    tx.productHistory.create.mockRejectedValueOnce(new Error("db down"));

    await expect(updateProduct("product-1", OPENED_AT, { ...SAME, price: "1" })).rejects.toThrow("db down");
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
