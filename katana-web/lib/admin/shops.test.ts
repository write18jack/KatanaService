import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shop: { findMany: vi.fn(), findUnique: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import { getShopDetailForAdmin, listShopsForAdmin } from "./shops";

const mockedFindMany = vi.mocked(prisma.shop.findMany);
const mockedFindUnique = vi.mocked(prisma.shop.findUnique);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("listShopsForAdmin", () => {
  it("無効の店舗も含めて新しい順に読み、ユーザー数を付けて返す", async () => {
    const createdAt = new Date("2026-12-01T00:00:00Z");
    mockedFindMany.mockResolvedValue([
      { id: "shop-b", name: "店舗B", isActive: false, createdAt, _count: { users: 0 } },
      { id: "shop-a", name: "店舗A", isActive: true, createdAt, _count: { users: 3 } },
    ] as never);

    await expect(listShopsForAdmin()).resolves.toEqual([
      { id: "shop-b", name: "店舗B", isActive: false, userCount: 0, createdAt },
      { id: "shop-a", name: "店舗A", isActive: true, userCount: 3, createdAt },
    ]);

    const args = mockedFindMany.mock.calls[0][0];
    // isActive で絞り込まない（管理者は無効の店舗も見る）
    expect(args).not.toHaveProperty("where");
    expect(args?.orderBy).toEqual([{ createdAt: "desc" }, { id: "asc" }]);
    expect(args?.select).toEqual({
      id: true,
      name: true,
      isActive: true,
      createdAt: true,
      _count: { select: { users: true } },
    });
  });

  it("店舗がなければ空の配列を返す", async () => {
    mockedFindMany.mockResolvedValue([]);

    await expect(listShopsForAdmin()).resolves.toEqual([]);
  });
});

describe("getShopDetailForAdmin", () => {
  it("店舗の情報と、ユーザーの一覧（作った順）を読み、パスワードのハッシュは読まない", async () => {
    const createdAt = new Date("2026-12-01T00:00:00Z");
    const detail = {
      id: "shop-a",
      name: "店舗A",
      email: null,
      phone: null,
      address: null,
      isActive: true,
      createdAt,
      users: [{ id: "user-a", name: "ユーザーA", email: "a@example.invalid", role: "STORE", createdAt }],
    };
    mockedFindUnique.mockResolvedValue(detail as never);

    await expect(getShopDetailForAdmin("shop-a")).resolves.toEqual(detail);

    const args = mockedFindUnique.mock.calls[0][0];
    expect(args.where).toEqual({ id: "shop-a" });
    expect(args.select?.users).toEqual({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    });
    expect(JSON.stringify(args)).not.toContain("password");
  });

  it("店舗がなければ null を返す", async () => {
    mockedFindUnique.mockResolvedValue(null);

    await expect(getShopDetailForAdmin("shop-missing")).resolves.toBeNull();
  });
});
