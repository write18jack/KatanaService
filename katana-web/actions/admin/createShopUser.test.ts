import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

// 認可の結果だけをモックする。DB の照合そのものは lib/auth/context.test.ts で検証する
vi.mock("@/lib/auth/context", () => ({
  getAdminContext: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shop: { findUnique: vi.fn() },
    user: { findUnique: vi.fn(), create: vi.fn() },
  },
}));

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";
import { createShopUser } from "./createShopUser";

const mockedAdminContext = vi.mocked(getAdminContext);
const mockedShopFindUnique = vi.mocked(prisma.shop.findUnique);
const mockedUserFindUnique = vi.mocked(prisma.user.findUnique);
const mockedUserCreate = vi.mocked(prisma.user.create);

const PERMISSION_ERROR = { error: "この操作を行う権限がありません。" };
const INPUT_ERROR = { error: "入力内容が正しくありません。" };
const EMAIL_TAKEN_ERROR = { error: "このメールアドレスは、すでに使われています。" };

const SHOP_ID = "shop-a";
// テスト専用の値（実在のアカウントではない）
const PASSWORD = "test-only-password-1234";
const VALID_INPUT = { name: "  店舗 花子  ", email: " hanako@example.invalid ", password: PASSWORD };

function signInAsAdmin() {
  mockedAdminContext.mockResolvedValue({
    ok: true,
    context: { userId: "user-admin", shopId: "shop-operator", role: "ADMIN" },
  });
}

function expectNoDatabaseAccess() {
  expect(mockedShopFindUnique).not.toHaveBeenCalled();
  expect(mockedUserFindUnique).not.toHaveBeenCalled();
  expect(mockedUserCreate).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedShopFindUnique.mockResolvedValue({ id: SHOP_ID } as never);
  mockedUserFindUnique.mockResolvedValue(null);
  mockedUserCreate.mockResolvedValue({ id: "user-new" } as never);
});

describe("createShopUser", () => {
  it.each(["UNAUTHENTICATED", "USER_NOT_FOUND", "SHOP_INACTIVE", "NOT_ADMIN"] as const)(
    "%s のときは、理由を出さずに拒否し、DB を読まない",
    async (reason) => {
      mockedAdminContext.mockResolvedValue({ ok: false, reason });

      await expect(createShopUser(SHOP_ID, VALID_INPUT)).resolves.toEqual(PERMISSION_ERROR);
      expectNoDatabaseAccess();
    },
  );

  it("ADMIN でなければ、入力が正しくなくても、権限のエラーを返す（認可を先に行う）", async () => {
    mockedAdminContext.mockResolvedValue({ ok: false, reason: "NOT_ADMIN" });

    await expect(createShopUser(123, { name: "" })).resolves.toEqual(PERMISSION_ERROR);
  });

  it("ADMIN なら、指定した店舗に STORE のユーザーを作り、パスワードはハッシュで保存する", async () => {
    signInAsAdmin();

    const result = await createShopUser(SHOP_ID, VALID_INPUT);

    expect(result).toEqual({ success: "ユーザーを作成しました。" });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
    expect(mockedShopFindUnique).toHaveBeenCalledWith({ where: { id: SHOP_ID }, select: { id: true } });
    expect(mockedUserFindUnique).toHaveBeenCalledWith({
      where: { email: "hanako@example.invalid" },
      select: { id: true },
    });
    expect(mockedUserCreate).toHaveBeenCalledTimes(1);

    const { data, select } = mockedUserCreate.mock.calls[0][0];
    expect(select).toEqual({ id: true });
    expect(data).toMatchObject({ name: "店舗 花子", email: "hanako@example.invalid", role: "STORE", shopId: SHOP_ID });
    expect(data.password).not.toBe(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, data.password)).toBe(true);

    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/dashboard/admin/shops/[shopId]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/dashboard/admin/shops", "page");
  });

  it("入力に role や shopId が含まれても使わない（role は STORE、店舗は引数で指定したもの）", async () => {
    signInAsAdmin();

    await createShopUser(SHOP_ID, { ...VALID_INPUT, role: "ADMIN", shopId: "shop-other", id: "chosen-id" });

    const { data } = mockedUserCreate.mock.calls[0][0];
    expect(Object.keys(data).sort()).toEqual(["email", "name", "password", "role", "shopId"]);
    expect(data.role).toBe("STORE");
    expect(data.shopId).toBe(SHOP_ID);
  });

  it.each([
    ["名前が空", SHOP_ID, { ...VALID_INPUT, name: "" }],
    ["名前が空白だけ", SHOP_ID, { ...VALID_INPUT, name: "   " }],
    ["名前が101文字", SHOP_ID, { ...VALID_INPUT, name: "あ".repeat(101) }],
    ["メールアドレスの形式が正しくない", SHOP_ID, { ...VALID_INPUT, email: "not-an-email" }],
    ["パスワードが7文字", SHOP_ID, { ...VALID_INPUT, password: "Ab3$xyz" }],
    ["項目が足りない", SHOP_ID, { name: "店舗 花子" }],
    ["入力が null", SHOP_ID, null],
    ["店舗の ID が空", "", VALID_INPUT],
    ["店舗の ID が文字列でない", 123, VALID_INPUT],
    ["店舗の ID がない", undefined, VALID_INPUT],
  ])("%s ときは、DB を読まずに入力のエラーを返す", async (_label, shopId, input) => {
    signInAsAdmin();

    await expect(createShopUser(shopId, input)).resolves.toEqual(INPUT_ERROR);
    expectNoDatabaseAccess();
  });

  it("店舗がなければ、ユーザーを作らない", async () => {
    signInAsAdmin();
    mockedShopFindUnique.mockResolvedValue(null);

    await expect(createShopUser("shop-missing", VALID_INPUT)).resolves.toEqual({ error: "店舗が見つかりません。" });
    expect(mockedUserCreate).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("同じメールアドレスのユーザーがいれば、作らない", async () => {
    signInAsAdmin();
    mockedUserFindUnique.mockResolvedValue({ id: "user-existing" } as never);

    await expect(createShopUser(SHOP_ID, VALID_INPUT)).resolves.toEqual(EMAIL_TAKEN_ERROR);
    expect(mockedUserCreate).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("確認の後に同じメールのユーザーが作られ、一意制約に違反したときも、同じエラーを返す", async () => {
    signInAsAdmin();
    mockedUserCreate.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" }),
    );

    await expect(createShopUser(SHOP_ID, VALID_INPUT)).resolves.toEqual(EMAIL_TAKEN_ERROR);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["ほかの Prisma のエラー", new Prisma.PrismaClientKnownRequestError("Foreign key failed", { code: "P2003", clientVersion: "test" })],
    ["DB 障害", new Error("db failure")],
  ])("%s は、そのまま伝える", async (_label, error) => {
    signInAsAdmin();
    mockedUserCreate.mockRejectedValue(error);

    await expect(createShopUser(SHOP_ID, VALID_INPUT)).rejects.toBe(error);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
