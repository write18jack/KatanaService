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
  getAdminContext: vi.fn(),
}));

import { redirect } from "@/i18n/navigation";
import { getAdminContext, type AdminAuthResult } from "@/lib/auth/context";
import { requireAdminPageContext } from "./requireAdminPageContext";

const mockedAdminContext = vi.mocked(getAdminContext);

const ADMIN_CONTEXT = { userId: "user-admin", shopId: "shop-operator", role: "ADMIN" as const };

async function redirectTargetOf(result: AdminAuthResult): Promise<string> {
  mockedAdminContext.mockResolvedValue(result);
  const error = await requireAdminPageContext().then(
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

describe("requireAdminPageContext", () => {
  it("DB の role が ADMIN なら、DB 由来のコンテキストを返し、移動しない", async () => {
    mockedAdminContext.mockResolvedValue({ ok: true, context: ADMIN_CONTEXT });

    await expect(requireAdminPageContext()).resolves.toEqual(ADMIN_CONTEXT);
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([
    ["UNAUTHENTICATED", "/ja/login"],
    ["NOT_ADMIN", "/ja/403"],
    ["USER_NOT_FOUND", "/ja/access-suspended"],
    ["SHOP_INACTIVE", "/ja/access-suspended"],
    ["SESSION_REVOKED", "/ja/session-ended"],
  ] as const)("%s のときは %s へ移る", async (reason, target) => {
    expect(await redirectTargetOf({ ok: false, reason })).toBe(target);
  });

  it("今の言語を保って移る", async () => {
    nav.locale = "en";
    expect(await redirectTargetOf({ ok: false, reason: "NOT_ADMIN" })).toBe("/en/403");
  });

  it("DB 障害などの例外は、そのまま伝え、移動しない", async () => {
    mockedAdminContext.mockRejectedValue(new Error("db failure"));

    await expect(requireAdminPageContext()).rejects.toThrow("db failure");
    expect(redirect).not.toHaveBeenCalled();
  });
});
