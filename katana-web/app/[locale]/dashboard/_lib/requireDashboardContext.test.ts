import { beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => {
  /** redirect() は例外で処理を打ち切る。テストでは遷移先を持つ例外として観測する */
  class RedirectSignal extends Error {
    constructor(
      readonly href: string,
      readonly locale: string,
    ) {
      super(`NEXT_REDIRECT:/${locale}${href}`);
    }
  }
  return { RedirectSignal, locale: "ja" };
});

vi.mock("next-intl/server", () => ({
  getLocale: async () => nav.locale,
}));

vi.mock("@/i18n/navigation", () => ({
  redirect: vi.fn(({ href, locale }: { href: string; locale: string }) => {
    throw new nav.RedirectSignal(href, locale);
  }),
}));

// 認可の結果だけをモックする。DB の照合そのものは lib/auth/context.test.ts で検証する
vi.mock("@/lib/auth/context", () => ({
  getAuthContext: vi.fn(),
}));

import { redirect } from "@/i18n/navigation";
import { getAuthContext, type AuthResult } from "@/lib/auth/context";
import { requireDashboardContext } from "./requireDashboardContext";

const mockedAuthContext = vi.mocked(getAuthContext);

const STORE_CONTEXT = { userId: "user-a1", shopId: "shop-a", role: "STORE" as const };

async function redirectTargetOf(result: AuthResult): Promise<string> {
  mockedAuthContext.mockResolvedValue(result);
  const error = await requireDashboardContext().then(
    () => {
      throw new Error("redirect されなかった");
    },
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(nav.RedirectSignal);
  const signal = error as InstanceType<typeof nav.RedirectSignal>;
  return `/${signal.locale}${signal.href}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.locale = "ja";
});

describe("requireDashboardContext", () => {
  it("認可に成功したら、DB 由来のコンテキストを返し、移動しない", async () => {
    mockedAuthContext.mockResolvedValue({ ok: true, context: STORE_CONTEXT });

    await expect(requireDashboardContext()).resolves.toEqual(STORE_CONTEXT);
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([
    ["UNAUTHENTICATED", "/ja/login"],
    ["USER_NOT_FOUND", "/ja/access-suspended"],
    ["SHOP_INACTIVE", "/ja/access-suspended"],
    ["SESSION_REVOKED", "/ja/session-ended"],
  ] as const)("%s のときは %s へ移る", async (reason, target) => {
    expect(await redirectTargetOf({ ok: false, reason })).toBe(target);
  });

  it("今の言語を保って移る", async () => {
    nav.locale = "en";
    expect(await redirectTargetOf({ ok: false, reason: "SESSION_REVOKED" })).toBe("/en/session-ended");
  });

  it("DB 障害などの例外は、そのまま伝え、移動しない", async () => {
    mockedAuthContext.mockRejectedValue(new Error("db failure"));

    await expect(requireDashboardContext()).rejects.toThrow("db failure");
    expect(redirect).not.toHaveBeenCalled();
  });
});
