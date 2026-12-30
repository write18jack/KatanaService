import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { product: { findUnique: vi.fn() }, $transaction: vi.fn() } }));

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";
import { relistProduct } from "./relistProduct";

const SOLD_AT = new Date("2026-12-20T01:02:03Z");
const NOT_SOLD = { error: "この商品はすでに販売中か、ほかの操作で変更されました。画面を読み直してください。" };
const tx = { product: { updateMany: vi.fn() }, productHistory: { create: vi.fn() } };
const findUnique = vi.mocked(prisma.product.findUnique);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getAuthContext).mockResolvedValue({ ok: true, context: { userId: "user-a", shopId: "shop-a", role: "STORE" } });
  findUnique.mockResolvedValue({ status: "SOLD", soldAt: SOLD_AT } as never);
  tx.product.updateMany.mockResolvedValue({ count: 1 });
  vi.mocked(prisma.$transaction).mockImplementation((async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)) as never);
});

describe("relistProduct", () => {
  it("販売済みの自店の商品を販売中に戻し、前の販売日時を履歴に残す", async () => {
    await expect(relistProduct("product-1")).resolves.toEqual({ success: true });

    expect(findUnique.mock.calls[0][0].where).toEqual({ id: "product-1", shopId: "shop-a" });
    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { id: "product-1", shopId: "shop-a", deletedAt: null, status: "SOLD", soldAt: SOLD_AT },
      data: { status: "ACTIVE", soldAt: null, updatedById: "user-a" },
    });
    expect(tx.productHistory.create).toHaveBeenCalledWith({
      data: {
        productId: "product-1",
        action: "STATUS_CHANGE",
        changedById: "user-a",
        oldValue: { status: "SOLD", soldAt: SOLD_AT.toISOString() },
        newValue: { status: "ACTIVE", soldAt: null },
      },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/dashboard/products/[productId]", "page");
  });

  it.each(["UNAUTHENTICATED", "USER_NOT_FOUND", "SHOP_INACTIVE", "SESSION_REVOKED"] as const)(
    "認可に失敗（%s）したら、商品を読まない",
    async (reason) => {
      vi.mocked(getAuthContext).mockResolvedValue({ ok: false, reason });

      await expect(relistProduct("product-1")).resolves.toEqual({ error: "認証が必要です。" });
      expect(findUnique).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it("他店の商品・ない商品は、見つからないとして拒否する", async () => {
    findUnique.mockResolvedValue(null);

    await expect(relistProduct("product-of-shop-b")).resolves.toEqual({ error: "商品が見つかりません。" });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("非表示の商品は変えない", async () => {
    findUnique.mockResolvedValue({ status: "SOLD", soldAt: SOLD_AT, deletedAt: new Date() } as never);

    await expect(relistProduct("product-1")).resolves.toEqual({
      error: "非表示の商品は変更できません。先に「表示に戻す」を行ってください。",
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("販売中の商品は変えない", async () => {
    findUnique.mockResolvedValue({ status: "ACTIVE", soldAt: null } as never);

    await expect(relistProduct("product-1")).resolves.toEqual(NOT_SOLD);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("読んだ後にほかの操作で変わっていたら、履歴を作らずに止める", async () => {
    tx.product.updateMany.mockResolvedValue({ count: 0 });

    await expect(relistProduct("product-1")).resolves.toEqual(NOT_SOLD);
    expect(tx.productHistory.create).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("履歴の作成に失敗したら、例外をそのまま伝える（transaction ごと取り消される）", async () => {
    tx.productHistory.create.mockRejectedValue(new Error("history failed"));

    await expect(relistProduct("product-1")).rejects.toThrow("history failed");
  });
});
