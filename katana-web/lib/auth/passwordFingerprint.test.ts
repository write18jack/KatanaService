import type { Session, User } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// auth.config.ts が読み込むログインの照合（DB に触れる）を置き換える。callback はこれを使わない
vi.mock("@/data/user", () => ({
  getUserFromDb: vi.fn(),
}));

import authConfig from "@/auth.config";
import { getUserFromDb } from "@/data/user";
import { TEST_AUTH_SECRET } from "@/lib/testing/tenantFixtures";
import { createPasswordFingerprint, isSamePasswordFingerprint } from "./passwordFingerprint";

const HASH = "$2b$10$abcdefghijklmnopqrstuuJ8m0K2b1p4cXyzABCDEFGHIJKLMNOPq";
const OTHER_HASH = "$2b$10$abcdefghijklmnopqrstuuJ8m0K2b1p4cXyzABCDEFGHIJKLMNOPr";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("AUTH_SECRET", TEST_AUTH_SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createPasswordFingerprint", () => {
  it("同じハッシュ・同じ鍵なら、同じ値になる（ログインのときと、認可のときで比べられる）", () => {
    expect(createPasswordFingerprint(HASH)).toBe(createPasswordFingerprint(HASH));
  });

  it("ハッシュが違えば、値も違う（パスワードを変えると、前のセッションの値と合わなくなる）", () => {
    expect(createPasswordFingerprint(HASH)).not.toBe(createPasswordFingerprint(OTHER_HASH));
  });

  it("鍵（AUTH_SECRET）が違えば、値も違う", () => {
    const before = createPasswordFingerprint(HASH);
    vi.stubEnv("AUTH_SECRET", `${TEST_AUTH_SECRET}-other`);

    expect(createPasswordFingerprint(HASH)).not.toBe(before);
  });

  it("値は SHA-256 の HMAC の base64url（43文字）で、ハッシュも鍵も含まない", () => {
    const value = createPasswordFingerprint(HASH);

    expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(value).not.toContain(HASH);
    expect(value).not.toContain("$2b$");
    expect(value).not.toContain(TEST_AUTH_SECRET);
  });

  it.each([
    ["ない", undefined],
    ["空", ""],
  ])("AUTH_SECRET が%sときは例外を投げ、例外のメッセージにハッシュを含めない", (_label, secret) => {
    vi.stubEnv("AUTH_SECRET", secret);

    expect(() => createPasswordFingerprint(HASH)).toThrow("AUTH_SECRET");
    try {
      createPasswordFingerprint(HASH);
    } catch (error) {
      expect(String(error)).not.toContain(HASH);
    }
  });
});

describe("isSamePasswordFingerprint", () => {
  it("同じ値なら true", () => {
    const value = createPasswordFingerprint(HASH);
    expect(isSamePasswordFingerprint(value, createPasswordFingerprint(HASH))).toBe(true);
  });

  it("パスワードが変わった（DB のハッシュから作り直した値が違う）なら false", () => {
    const value = createPasswordFingerprint(HASH);
    expect(isSamePasswordFingerprint(value, createPasswordFingerprint(OTHER_HASH))).toBe(false);
  });

  it.each([
    ["ない", undefined],
    ["null", null],
    ["空文字", ""],
    ["数値", 123],
    ["長さが違う文字列", "short"],
    ["ハッシュそのもの", HASH],
  ])("セッションの値が%sなら false（この変更の前のセッションなど）", (_label, fromSession) => {
    expect(isSamePasswordFingerprint(fromSession, createPasswordFingerprint(HASH))).toBe(false);
  });
});

describe("jwt・session callback（auth.config.ts）", () => {
  type JwtParams = Parameters<typeof authConfig.callbacks.jwt>[0];
  type SessionParams = Parameters<typeof authConfig.callbacks.session>[0];

  const FINGERPRINT = "fingerprint-of-user-a1";
  const USER: User = {
    id: "user-a1",
    name: "店舗 花子",
    email: "hanako@example.invalid",
    role: "STORE",
    shopId: "shop-a",
    passwordFingerprint: FINGERPRINT,
  };

  it("ログインのとき、ログインの照合が作った値を JWT に入れ、その後のリクエストでもそのまま保つ", async () => {
    const signedIn = (await authConfig.callbacks.jwt({
      token: { name: USER.name, email: USER.email } as JWT,
      user: USER,
      trigger: "signIn",
    } as JwtParams)) as JWT;

    expect(signedIn.passwordFingerprint).toBe(FINGERPRINT);

    const later = await authConfig.callbacks.jwt({ token: signedIn } as unknown as JwtParams);
    expect(later?.passwordFingerprint).toBe(FINGERPRINT);
  });

  it("session callback は、JWT の値をセッションに渡す（getAuthContext() が auth() から読む）", async () => {
    const token = { id: USER.id, role: "STORE", shopId: "shop-a", authTime: Date.now(), passwordFingerprint: FINGERPRINT } as JWT;
    const session = { user: { name: USER.name, email: USER.email }, expires: "2099-01-01T00:00:00.000Z" } as Session;

    const result = await authConfig.callbacks.session({ session, token } as unknown as SessionParams);

    expect(result.user).toMatchObject({ id: USER.id, passwordFingerprint: FINGERPRINT });
  });

  it("JWT に値がない（この変更の前のログイン）なら、セッションにも値を入れない（getAuthContext() が止める）", async () => {
    const token = { id: USER.id, role: "STORE", shopId: "shop-a", authTime: Date.now() } as JWT;
    const session = { user: { name: USER.name }, expires: "2099-01-01T00:00:00.000Z" } as Session;

    const result = await authConfig.callbacks.session({ session, token } as unknown as SessionParams);

    expect(result.user.passwordFingerprint).toBeUndefined();
  });

  it("callback では、DB を読まず、値を作り直さない（比べるのは getAuthContext()）", async () => {
    vi.stubEnv("AUTH_SECRET", undefined);
    const signedIn = (await authConfig.callbacks.jwt({ token: {} as JWT, user: USER, trigger: "signIn" } as JwtParams)) as JWT;
    await authConfig.callbacks.jwt({ token: signedIn } as unknown as JwtParams);

    expect(signedIn.passwordFingerprint).toBe(FINGERPRINT);
    expect(getUserFromDb).not.toHaveBeenCalled();
  });
});
