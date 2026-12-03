import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ja from "@/messages/ja.json";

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
  return { RedirectSignal };
});

// 実際の翻訳ファイル（ja）から文言を引く
vi.mock("next-intl/server", async () => {
  const messages = (await import("@/messages/ja.json")).default as unknown as Record<string, Record<string, string>>;
  return {
    getTranslations: vi.fn(async (namespace: string) => (key: string) => messages[namespace][key]),
    getLocale: async () => "ja",
  };
});

vi.mock("@/i18n/navigation", () => ({
  redirect: vi.fn(({ href, locale }: { href: string; locale: string }) => {
    throw new nav.RedirectSignal(href, locale);
  }),
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

// 認可の結果だけをモックする。DB の照合そのものは lib/auth/context.test.ts で検証する
vi.mock("@/lib/auth/context", () => ({
  getAdminContext: vi.fn(),
}));

import { getTranslations } from "next-intl/server";
import { getAdminContext } from "@/lib/auth/context";
import AdminPage from "./page";

const mockedAdminContext = vi.mocked(getAdminContext);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("管理者の画面の入口（/dashboard/admin）", () => {
  it("DB の role が ADMIN なら、管理の見出しと説明と、店舗の管理へのリンクを表示する", async () => {
    mockedAdminContext.mockResolvedValue({
      ok: true,
      context: { userId: "user-admin", shopId: "shop-operator", role: "ADMIN" },
    });

    const html = renderToStaticMarkup(await AdminPage());

    expect(html).toContain(ja.Admin.title);
    expect(html).toContain(ja.Admin.description);
    expect(html).toContain('href="/dashboard/admin/shops"');
    expect(html).toContain(ja.Admin.shopsLink);
  });

  it("DB の role が ADMIN でなければ /403 へ移り、文言を読む前に止まる", async () => {
    mockedAdminContext.mockResolvedValue({ ok: false, reason: "NOT_ADMIN" });

    await expect(AdminPage()).rejects.toMatchObject({ href: "/403", locale: "ja" });
    expect(vi.mocked(getTranslations)).not.toHaveBeenCalled();
  });
});
