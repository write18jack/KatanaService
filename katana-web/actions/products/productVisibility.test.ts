import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { product: { findUnique: vi.fn() }, $transaction: vi.fn() } }));

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";
import { hideProduct, restoreProduct } from "./productVisibility";

const NOW = new Date("2026-12-30T09:00:00Z");
const UPDATED_AT = new Date("2026-12-20T01:02:03Z");
const DELETED_AT = new Date("2026-12-25T00:00:00Z");
const VISIBLE = { deletedAt: null, updatedAt: UPDATED_AT };
const HIDDEN = { deletedAt: DELETED_AT, updatedAt: UPDATED_AT };
const CHANGED = { error: expect.stringContaining("ほかの操作で変更されました") };
const tx = { product: { updateMany: vi.fn() }, productHistory: { create: vi.fn() } };
const findUnique = vi.mocked(prisma.product.findUnique);

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: NOW });
  vi.mocked(getAuthContext).mockResolvedValue({ ok: true, context: { userId: "user-a", shopId: "shop-a", role: "STORE" } });
  tx.product.updateMany.mockResolvedValue({ count: 1 });
  vi.mocked(prisma.$transaction).mockImplementation((async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)) as never);
  return () => vi.useRealTimers();
});

const cases = [
  { name: "hideProduct", run: hideProduct, before: VISIBLE, already: HIDDEN, alreadyError: "この商品は、すでに非表示です。" },
  { name: "restoreProduct", run: restoreProduct, before: HIDDEN, already: VISIBLE, alreadyError: "この商品は、すでに表示されています。" },
];

describe("hideProduct", () => {
  it("非表示の日時と操作した人だけを書き、状態・販売日時は変えず、履歴を残す", async () => {
    findUnique.mockResolvedValue(VISIBLE as never);

    await expect(hideProduct("product-1")).resolves.toEqual({ success: true });

    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { id: "product-1", shopId: "shop-a", deletedAt: null, updatedAt: UPDATED_AT },
      data: { deletedAt: NOW, deletedById: "user-a", updatedById: "user-a" },
    });
    expect(tx.productHistory.create).toHaveBeenCalledWith({
      data: {
        productId: "product-1",
        changedById: "user-a",
        action: "DELETE",
        oldValue: { deletedAt: null },
        newValue: { deletedAt: NOW.toISOString() },
      },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/dashboard/products", "page");
  });
});

describe("restoreProduct", () => {
  it("非表示の印だけを消し、いつ非表示にしたかを履歴に残す", async () => {
    findUnique.mockResolvedValue(HIDDEN as never);

    await expect(restoreProduct("product-1")).resolves.toEqual({ success: true });

    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { id: "product-1", shopId: "shop-a", deletedAt: DELETED_AT, updatedAt: UPDATED_AT },
      data: { deletedAt: null, deletedById: null, updatedById: "user-a" },
    });
    expect(tx.productHistory.create).toHaveBeenCalledWith({
      data: {
        productId: "product-1",
        changedById: "user-a",
        action: "RESTORE",
        oldValue: { deletedAt: DELETED_AT.toISOString() },
        newValue: { deletedAt: null },
      },
    });
  });
});

describe.each(cases)("$name：共通の拒否", ({ run, before, already, alreadyError }) => {
  it.each(["UNAUTHENTICATED", "USER_NOT_FOUND", "SHOP_INACTIVE", "SESSION_REVOKED"] as const)(
    "認可に失敗（%s）したら、商品を読まない",
    async (reason) => {
      vi.mocked(getAuthContext).mockResolvedValue({ ok: false, reason });

      await expect(run("product-1")).resolves.toEqual({ error: "認証が必要です。" });
      expect(findUnique).not.toHaveBeenCalled();
    },
  );

  it("DB 由来の店舗で絞って読み、他店の商品・ない商品は、見つからないとして拒否する", async () => {
    findUnique.mockResolvedValue(null);

    await expect(run("product-of-shop-b")).resolves.toEqual({ error: "商品が見つかりません。" });
    expect(findUnique.mock.calls[0][0].where).toEqual({ id: "product-of-shop-b", shopId: "shop-a" });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("すでにその状態なら、何も書かない", async () => {
    findUnique.mockResolvedValue(already as never);

    await expect(run("product-1")).resolves.toEqual({ error: alreadyError });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("読んだ後にほかの操作で変わっていたら、履歴を作らずに止める", async () => {
    findUnique.mockResolvedValue(before as never);
    tx.product.updateMany.mockResolvedValue({ count: 0 });

    await expect(run("product-1")).resolves.toEqual(CHANGED);
    expect(tx.productHistory.create).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("履歴の作成に失敗したら、例外をそのまま伝える（transaction ごと取り消される）", async () => {
    findUnique.mockResolvedValue(before as never);
    tx.productHistory.create.mockRejectedValue(new Error("history failed"));

    await expect(run("product-1")).rejects.toThrow("history failed");
  });
});
