import { createPasswordFingerprint } from "@/lib/auth/passwordFingerprint";

/**
 * 店舗間認可テスト専用のモックデータ（2店舗）。
 * 実DBのID・認証情報は使わない。本体コードからは参照しない。
 */

export const SHOP_A = { id: "shop-avocado", name: "アボガド店" } as const;
export const SHOP_B = { id: "shop-hikouyoku", name: "日光浴" } as const;

export const USER_A = { id: "user-avocado", shopId: SHOP_A.id, role: "ADMIN", name: "テストユーザーA" } as const;
export const USER_B = { id: "user-hikouyoku", shopId: SHOP_B.id, role: "ADMIN", name: "テストユーザーB" } as const;

/** auth() が返すセッションの形（Auth.js v5 / types/next-auth.d.ts） */
export function sessionOf(user: typeof USER_A | typeof USER_B) {
  return {
    user: { id: user.id, shopId: user.shopId, role: user.role, name: user.name, email: null },
    expires: "2099-01-01T00:00:00.000Z",
  };
}

export const SESSION_A = sessionOf(USER_A);
export const SESSION_B = sessionOf(USER_B);

/** 単体テストで使う AUTH_SECRET（パスワードから作る値の鍵）。本物の値ではない。vi.stubEnv で設定して使う */
export const TEST_AUTH_SECRET = "unit-test-auth-secret-not-a-real-secret";

/** DB の User.password の代わり（形だけで、bcrypt のハッシュではない） */
export const PASSWORD_HASH_A = "hash:user-avocado-password";

/**
 * ログインのときに入る、パスワードから作った値（lib/auth/passwordFingerprint.ts）を足したセッション。
 * 実際の認可ヘルパー（getAuthContext）を通すテスト用。AUTH_SECRET を設定してから呼ぶ（設定がなければ例外）。
 */
export function withPasswordFingerprint<T extends { user: object }>(session: T, passwordHash: string) {
  return { ...session, user: { ...session.user, passwordFingerprint: createPasswordFingerprint(passwordHash) } };
}

export const PRODUCT_A = { id: "product-avocado-001", shopId: SHOP_A.id, productCode: "TEST-001" } as const;
export const PRODUCT_B = { id: "product-hikouyoku-001", shopId: SHOP_B.id, productCode: "TEST-001" } as const;

export const JOB_A = { id: "job-avocado-001", shopId: SHOP_A.id, fileName: "avocado-secret.csv" } as const;
export const JOB_B = { id: "job-hikouyoku-001", shopId: SHOP_B.id, fileName: "hikouyoku-secret.csv" } as const;

export const ROW_A = { id: "row-avocado-001", importJobId: JOB_A.id } as const;
export const ROW_B = { id: "row-hikouyoku-001", importJobId: JOB_B.id } as const;

export const MISSING_ID = "00000000-0000-4000-8000-000000000000";
