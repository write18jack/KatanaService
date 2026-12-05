import type { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_OPERATOR_SHOP_NAME,
  INITIAL_ADMIN_ENV_KEYS,
  InitialAdminConfigError,
  InitialAdminEmailTakenError,
  readInitialAdminConfig,
  seedInitialAdmin,
  type InitialAdminConfig,
} from "./initialAdmin";

// テスト専用の値（実在のアカウントではない）
const EMAIL = "initial-admin@example.invalid";
const PASSWORD = "test-only-password-1234";
const NAME = "運営 太郎";

const FULL_ENV = {
  [INITIAL_ADMIN_ENV_KEYS.email]: EMAIL,
  [INITIAL_ADMIN_ENV_KEYS.password]: PASSWORD,
  [INITIAL_ADMIN_ENV_KEYS.name]: NAME,
};

describe("readInitialAdminConfig", () => {
  it("KATANA_INITIAL_ADMIN_* がどれもなければ null（作らない）", () => {
    expect(readInitialAdminConfig({})).toBeNull();
    expect(readInitialAdminConfig({ DATABASE_URL: "postgresql://example.invalid/db" })).toBeNull();
  });

  it("空文字だけのときも、設定がないものとして null", () => {
    const env = Object.fromEntries(Object.values(INITIAL_ADMIN_ENV_KEYS).map((key) => [key, ""]));
    expect(readInitialAdminConfig(env)).toBeNull();
  });

  it("メール・パスワード・名前がそろえば設定を返し、店舗名は既定値になる", () => {
    expect(readInitialAdminConfig(FULL_ENV)).toEqual({
      email: EMAIL,
      password: PASSWORD,
      name: NAME,
      shopName: DEFAULT_OPERATOR_SHOP_NAME,
    });
  });

  it("運営用の店舗の名前を指定できる", () => {
    const config = readInitialAdminConfig({ ...FULL_ENV, [INITIAL_ADMIN_ENV_KEYS.shopName]: "運営チーム" });
    expect(config?.shopName).toBe("運営チーム");
  });

  it.each([
    ["パスワードがない", INITIAL_ADMIN_ENV_KEYS.password],
    ["名前がない", INITIAL_ADMIN_ENV_KEYS.name],
    ["メールがない", INITIAL_ADMIN_ENV_KEYS.email],
  ])("1つでも設定があるのに、%sときは、足りない変数の名前を示して止まる", (_label, missingKey) => {
    const env: Record<string, string | undefined> = { ...FULL_ENV };
    delete env[missingKey];
    expect(() => readInitialAdminConfig(env)).toThrow(InitialAdminConfigError);
    expect(() => readInitialAdminConfig(env)).toThrow(missingKey);
  });

  it("店舗名だけが設定されているときも、黙って何もしないのではなく止まる", () => {
    expect(() => readInitialAdminConfig({ [INITIAL_ADMIN_ENV_KEYS.shopName]: "運営" })).toThrow(InitialAdminConfigError);
  });

  it("メールアドレスの形式が正しくなければ止まる", () => {
    expect(() => readInitialAdminConfig({ ...FULL_ENV, [INITIAL_ADMIN_ENV_KEYS.email]: "not-an-email" })).toThrow(
      InitialAdminConfigError,
    );
  });

  it("パスワードが8文字未満なら止まり、エラーの文言にパスワードの値を含めない", () => {
    const shortPassword = "Ab3$xyz";
    const env = { ...FULL_ENV, [INITIAL_ADMIN_ENV_KEYS.password]: shortPassword };
    let caught: unknown;
    try {
      readInitialAdminConfig(env);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InitialAdminConfigError);
    expect((caught as Error).message).not.toContain(shortPassword);
  });

  it("名前が100文字を超えれば止まる", () => {
    expect(() => readInitialAdminConfig({ ...FULL_ENV, [INITIAL_ADMIN_ENV_KEYS.name]: "あ".repeat(101) })).toThrow(
      InitialAdminConfigError,
    );
  });
});

const CONFIG: InitialAdminConfig = {
  email: EMAIL,
  password: PASSWORD,
  name: NAME,
  shopName: DEFAULT_OPERATOR_SHOP_NAME,
};

function createPrismaMock(options: { adminCount?: number; existingUser?: { id: string } | null } = {}) {
  const tx = {
    user: {
      count: vi.fn().mockResolvedValue(options.adminCount ?? 0),
      findUnique: vi.fn().mockResolvedValue(options.existingUser ?? null),
      create: vi.fn().mockResolvedValue({ id: "user-admin-1" }),
    },
    shop: {
      create: vi.fn().mockResolvedValue({ id: "shop-operator-1" }),
    },
  };
  const $transaction = vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
  const prisma = { $transaction } as unknown as PrismaClient;
  return { prisma, tx, $transaction };
}

describe("seedInitialAdmin", () => {
  it("ADMIN がいなければ、運営用の店舗と、そこに属する ADMIN を1つのトランザクションで作る", async () => {
    const { prisma, tx, $transaction } = createPrismaMock();

    const result = await seedInitialAdmin(prisma, CONFIG);

    expect(result).toEqual({ status: "CREATED", userId: "user-admin-1", shopId: "shop-operator-1" });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(tx.user.count).toHaveBeenCalledWith({ where: { role: "ADMIN" } });
    expect(tx.shop.create).toHaveBeenCalledWith({ data: { name: DEFAULT_OPERATOR_SHOP_NAME }, select: { id: true } });
    expect(tx.user.create).toHaveBeenCalledTimes(1);

    const userData = tx.user.create.mock.calls[0][0].data;
    expect(userData).toMatchObject({ name: NAME, email: EMAIL, role: "ADMIN", shopId: "shop-operator-1" });
    // 平文は保存せず、ログインの照合（bcrypt.compare）に通るハッシュを保存する
    expect(userData.password).not.toBe(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, userData.password)).toBe(true);
  });

  it("ADMIN が1人でもいれば、何も作らない", async () => {
    const { prisma, tx } = createPrismaMock({ adminCount: 2 });

    const result = await seedInitialAdmin(prisma, CONFIG);

    expect(result).toEqual({ status: "SKIPPED_ADMIN_EXISTS", adminCount: 2 });
    expect(tx.user.findUnique).not.toHaveBeenCalled();
    expect(tx.shop.create).not.toHaveBeenCalled();
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it("同じメールアドレスのユーザーがいれば、何も作らずに止まる（既存のユーザーを ADMIN に変えない）", async () => {
    const { prisma, tx } = createPrismaMock({ existingUser: { id: "user-existing" } });

    await expect(seedInitialAdmin(prisma, CONFIG)).rejects.toThrow(InitialAdminEmailTakenError);

    expect(tx.user.findUnique).toHaveBeenCalledWith({ where: { email: EMAIL }, select: { id: true } });
    expect(tx.shop.create).not.toHaveBeenCalled();
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it("トランザクションの中で失敗したら、例外をそのまま伝える", async () => {
    const { prisma, tx } = createPrismaMock();
    tx.user.create.mockRejectedValueOnce(new Error("db failure"));

    await expect(seedInitialAdmin(prisma, CONFIG)).rejects.toThrow("db failure");
  });
});
