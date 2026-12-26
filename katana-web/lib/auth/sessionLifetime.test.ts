import type { User } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// auth.config.ts が読み込むログインの照合（DB に触れる）を置き換える。jwt callback はこれを使わない
vi.mock("@/data/user", () => ({
  getUserFromDb: vi.fn(),
}));

import authConfig from "@/auth.config";
import { getUserFromDb } from "@/data/user";
import { CLOCK_SKEW_TOLERANCE_MS, SESSION_MAX_LIFETIME_MS, isWithinSessionLifetime } from "./sessionLifetime";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-08T03:00:00.000Z");

const USER: User = { id: "user-a1", name: "店舗 花子", email: "hanako@example.invalid", role: "STORE", shopId: "shop-a" };

type JwtParams = Parameters<typeof authConfig.callbacks.jwt>[0];

/** ログインのとき（user がある）の呼び出し。Auth.js は、名前・メールなどだけの JWT を渡す */
function jwtAtSignIn(user: User = USER) {
  const token = { name: user.name, email: user.email } as JWT;
  return authConfig.callbacks.jwt({ token, user, trigger: "signIn" } as JwtParams);
}

/** ログインの後（user がない）の呼び出し。リクエストのたびに、Cookie の JWT を渡す */
function jwtAfterSignIn(token: JWT) {
  return authConfig.callbacks.jwt({ token } as unknown as JwtParams);
}

function tokenWithAuthTime(authTime: unknown): JWT {
  return { id: USER.id, role: "STORE", shopId: "shop-a", authTime } as JWT;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ログインからの最長期間（isWithinSessionLifetime）", () => {
  it("最長期間は7日（D2）", () => {
    expect(SESSION_MAX_LIFETIME_MS).toBe(7 * DAY_MS);
  });

  it.each([
    ["ログインした直後", NOW, true],
    ["7日の1ミリ秒前", NOW - 7 * DAY_MS + 1, true],
    ["ちょうど7日", NOW - 7 * DAY_MS, false],
    ["7日を過ぎた", NOW - 8 * DAY_MS, false],
  ])("%s → %s", (_label, authTime, expected) => {
    expect(isWithinSessionLifetime(authTime, NOW)).toBe(expected);
  });

  it.each([
    ["ない", undefined],
    ["null", null],
    ["文字列", String(NOW)],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
  ])("ログインした時刻が%sなら、無効にする（この変更の前に発行された JWT など）", (_label, authTime) => {
    expect(isWithinSessionLifetime(authTime, NOW)).toBe(false);
  });

  it("ログインした時刻が今より先でも、時計のずれの幅までは許し、それを超えたら無効にする", () => {
    expect(isWithinSessionLifetime(NOW + CLOCK_SKEW_TOLERANCE_MS, NOW)).toBe(true);
    expect(isWithinSessionLifetime(NOW + CLOCK_SKEW_TOLERANCE_MS + 1, NOW)).toBe(false);
  });
});

describe("jwt callback（auth.config.ts）", () => {
  it("ログインのとき、id・role・shopId と、ログインした時刻（今）を JWT に入れる", async () => {
    const token = await jwtAtSignIn();

    expect(token).toMatchObject({ id: "user-a1", role: "STORE", shopId: "shop-a", authTime: NOW });
  });

  it("ログインした後は、7日の直前まで JWT をそのまま返し、7日で null を返す（Auth.js が Cookie を消す）", async () => {
    const signedIn = await jwtAtSignIn();
    expect(signedIn).not.toBeNull();

    vi.setSystemTime(NOW + 7 * DAY_MS - 1);
    await expect(jwtAfterSignIn(signedIn as JWT)).resolves.toEqual(signedIn);

    vi.setSystemTime(NOW + 7 * DAY_MS);
    await expect(jwtAfterSignIn(signedIn as JWT)).resolves.toBeNull();
  });

  it("使い続けても、ログインした時刻は変えない（期限はログインから数える）", async () => {
    const signedIn = (await jwtAtSignIn()) as JWT;

    vi.setSystemTime(NOW + 3 * DAY_MS);
    const later = await jwtAfterSignIn(signedIn);

    expect(later?.authTime).toBe(NOW);
  });

  it("ログインした時刻を持たない JWT（この変更の前に発行されたもの）は、null を返す（D5）", async () => {
    const legacy = { id: USER.id, role: "STORE", shopId: "shop-a" } as JWT;

    await expect(jwtAfterSignIn(legacy)).resolves.toBeNull();
  });

  it("ログインし直すと、ログインした時刻を新しくする", async () => {
    vi.setSystemTime(NOW + 10 * DAY_MS);
    const token = await authConfig.callbacks.jwt({
      token: tokenWithAuthTime(NOW),
      user: USER,
      trigger: "signIn",
    } as JwtParams);

    expect(token?.authTime).toBe(NOW + 10 * DAY_MS);
  });

  it("DB を読まない（ログインの照合も呼ばない）", async () => {
    const signedIn = (await jwtAtSignIn()) as JWT;
    await jwtAfterSignIn(signedIn);
    await jwtAfterSignIn(tokenWithAuthTime(undefined));

    expect(getUserFromDb).not.toHaveBeenCalled();
  });
});
