import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

// 認可の結果だけをモックする。DB の照合そのものは lib/auth/context.test.ts で検証する
vi.mock("@/lib/auth/context", () => ({ getAuthContext: vi.fn() }));

vi.mock("@/lib/dashboard/marketFilterMasters", () => ({ getMarketFilterMasters: vi.fn() }));

const tx = vi.hoisted(() => ({
  product: { create: vi.fn() },
  priceHistory: { create: vi.fn() },
  productHistory: { create: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: { product: { findUnique: vi.fn() }, $transaction: vi.fn() } }));

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import { prisma } from "@/lib/prisma";
import { createProduct } from "./createProduct";

const mockedAuthContext = vi.mocked(getAuthContext);
const mockedMasters = vi.mocked(getMarketFilterMasters);
const mockedTransaction = vi.mocked(prisma.$transaction);

const VALID = {
  productCode: "A-001",
  title: "無銘",
  price: "1,500,000",
  categoryId: "category-1",
  swordEraId: "era-1",
  makerId: "",
  appraiserId: "",
  gradeId: "grade-1",
  rankId: "",
  periodId: "",
  provinceId: "",
  bladeLength: "70.5",
  curvature: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  mockedAuthContext.mockResolvedValue({ ok: true, context: { userId: "user-a", shopId: "shop-a", role: "STORE" } });
  mockedMasters.mockResolvedValue({
    categoryId: [{ id: "category-1", name: "刀" }],
    swordEraId: [{ id: "era-1", name: "古刀" }],
    gradeId: [{ id: "grade-1", name: "重要刀剣" }],
    rankId: [],
    periodId: [],
    provinceId: [],
    makerId: [],
    appraiserId: [],
  });
  tx.product.create.mockResolvedValue({ id: "product-new" });
  mockedTransaction.mockImplementation((async (run: (client: typeof tx) => unknown) => run(tx)) as never);
});

function expectNothingWritten() {
  expect(mockedTransaction).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
}

describe("createProduct", () => {
  it.each(["UNAUTHENTICATED", "USER_NOT_FOUND", "SESSION_REVOKED", "SHOP_INACTIVE"] as const)(
    "認可に失敗（%s）したら、理由を出さずに拒否し、DB を読み書きしない",
    async (reason) => {
      mockedAuthContext.mockResolvedValue({ ok: false, reason });

      await expect(createProduct(VALID)).resolves.toEqual({ error: "この操作を行う権限がありません。" });
      expect(mockedMasters).not.toHaveBeenCalled();
      expectNothingWritten();
    },
  );

  it.each([[null], [{}], [{ ...VALID, title: "" }], [{ ...VALID, price: "-1" }], [{ ...VALID, categoryId: 1 }]])(
    "入力が正しくなければ（%j）、書き込まない",
    async (values) => {
      await expect(createProduct(values)).resolves.toEqual({ error: "入力内容が正しくありません。" });
      expectNothingWritten();
    },
  );

  it.each([
    ["categoryId", "種類"],
    ["gradeId", "格付け"],
    ["makerId", "作者・刀匠"],
  ])("有効なマスタにない %s は、書き込まずに拒否する", async (key, label) => {
    const result = await createProduct({ ...VALID, [key]: "unknown-id" });

    expect(result.error).toContain(`${label}の選択が正しくありません。`);
    expectNothingWritten();
  });

  it("商品・価格の履歴・変更の履歴を、1つのトランザクションで書く", async () => {
    await expect(createProduct(VALID)).resolves.toEqual({ productId: "product-new" });

    expect(mockedTransaction).toHaveBeenCalledTimes(1);
    expect(tx.product.create.mock.calls[0][0].data).toEqual({
      productCode: "A-001",
      title: "無銘",
      price: 1500000,
      categoryId: "category-1",
      swordEraId: "era-1",
      makerId: null,
      appraiserId: null,
      gradeId: "grade-1",
      rankId: null,
      periodId: null,
      provinceId: null,
      bladeLength: 70.5,
      curvature: null,
      shopId: "shop-a",
      status: "ACTIVE",
      listedAt: expect.any(Date),
      createdById: "user-a",
      updatedById: "user-a",
    });
    expect(tx.priceHistory.create).toHaveBeenCalledWith({
      data: { productId: "product-new", oldPrice: null, newPrice: 1500000 },
    });
    expect(tx.productHistory.create).toHaveBeenCalledTimes(1);
    expect(tx.productHistory.create.mock.calls[0][0].data).toMatchObject({
      productId: "product-new",
      action: "CREATE",
      changedById: "user-a",
      oldValue: Prisma.JsonNull,
      newValue: { title: "無銘", price: 1500000, bladeLength: 70.5 },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/dashboard/products", "page");
  });

  it("価格が空欄なら、価格の履歴は作らない", async () => {
    await createProduct({ ...VALID, price: "" });

    expect(tx.product.create.mock.calls[0][0].data.price).toBeNull();
    expect(tx.priceHistory.create).not.toHaveBeenCalled();
    expect(tx.productHistory.create).toHaveBeenCalledTimes(1);
  });

  it("入力の shopId・status・soldAt などは使わない", async () => {
    await createProduct({ ...VALID, shopId: "shop-b", status: "SOLD", soldAt: new Date(), createdById: "user-b", id: "chosen" });

    const data = tx.product.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ shopId: "shop-a", status: "ACTIVE", createdById: "user-a" });
    expect(data).not.toHaveProperty("soldAt");
    expect(data).not.toHaveProperty("id");
  });

  it("管理番号が自店の商品と重なったら、入力のエラーとして返す", async () => {
    tx.product.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" }),
    );

    await expect(createProduct(VALID)).resolves.toEqual({ error: "この管理番号の商品は、すでに登録されています。" });
    expect(tx.productHistory.create).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("管理番号が自店の非表示の商品と重なったら、表示に戻す方法を案内する", async () => {
    tx.product.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" }),
    );
    vi.mocked(prisma.product.findUnique).mockResolvedValueOnce({ deletedAt: new Date() } as never);

    await expect(createProduct(VALID)).resolves.toEqual({ error: expect.stringContaining("非表示の商品が使っています") });
    expect(prisma.product.findUnique).toHaveBeenCalledWith({
      where: { shopId_productCode: { shopId: "shop-a", productCode: "A-001" } },
      select: { deletedAt: true },
    });
  });

  it("履歴の書き込みに失敗したら、例外を伝える（トランザクションごと取り消される）", async () => {
    tx.productHistory.create.mockRejectedValueOnce(new Error("db down"));

    await expect(createProduct(VALID)).rejects.toThrow("db down");
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
