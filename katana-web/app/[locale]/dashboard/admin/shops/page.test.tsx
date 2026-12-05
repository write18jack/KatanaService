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

// 実際の翻訳ファイル（ja）から文言を引く（"columns.name" のような入れ子のキーにも対応）
vi.mock("next-intl/server", async () => {
  const messages = (await import("@/messages/ja.json")).default as unknown as Record<string, unknown>;
  const lookup = (namespace: string, key: string) =>
    [namespace, ...key.split(".")].reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], messages);
  return {
    getTranslations: async (namespace: string) => (key: string) => lookup(namespace, key),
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

vi.mock("@/lib/admin/shops", () => ({
  listShopsForAdmin: vi.fn(),
}));

// フォームはクライアントのコンポーネント（ルーターなどの文脈が要る）なので、置かれていることだけを確かめる
vi.mock("./_components/CreateShopForm", () => ({
  CreateShopForm: () => <div data-testid="create-shop-form" />,
}));

import { getAdminContext } from "@/lib/auth/context";
import { listShopsForAdmin } from "@/lib/admin/shops";
import AdminShopsPage from "./page";

const mockedAdminContext = vi.mocked(getAdminContext);
const mockedListShops = vi.mocked(listShopsForAdmin);

function signInAsAdmin() {
  mockedAdminContext.mockResolvedValue({
    ok: true,
    context: { userId: "user-admin", shopId: "shop-operator", role: "ADMIN" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("管理者の画面：店舗の一覧と作成（/dashboard/admin/shops）", () => {
  it("DB の role が ADMIN でなければ /403 へ移り、店舗の一覧を読まない", async () => {
    mockedAdminContext.mockResolvedValue({ ok: false, reason: "NOT_ADMIN" });

    await expect(AdminShopsPage()).rejects.toMatchObject({ href: "/403", locale: "ja" });
    expect(mockedListShops).not.toHaveBeenCalled();
  });

  it("未ログインならログイン画面へ移り、店舗の一覧を読まない", async () => {
    mockedAdminContext.mockResolvedValue({ ok: false, reason: "UNAUTHENTICATED" });

    await expect(AdminShopsPage()).rejects.toMatchObject({ href: "/login", locale: "ja" });
    expect(mockedListShops).not.toHaveBeenCalled();
  });

  it("ADMIN なら、作成のフォームと、無効の店舗を含む一覧を表示する", async () => {
    signInAsAdmin();
    mockedListShops.mockResolvedValue([
      { id: "shop-a", name: "刀剣店A", isActive: true, userCount: 3, createdAt: new Date("2026-12-01T01:02:00Z") },
      { id: "shop-b", name: "刀剣店B", isActive: false, userCount: 0, createdAt: new Date("2026-11-30T15:00:00Z") },
    ]);

    const html = renderToStaticMarkup(await AdminShopsPage());

    expect(html).toContain(ja.AdminShops.title);
    expect(html).toContain('data-testid="create-shop-form"');
    expect(html).toContain("刀剣店A");
    expect(html).toContain("刀剣店B");
    expect(html).toContain(ja.AdminShops.active);
    expect(html).toContain(ja.AdminShops.inactive);
    // 作成日時は日本時間で表示する
    expect(html).toContain("2026/12/01 10:02");
    expect(html).toContain("2026/12/01 00:00");
    expect(html).toContain('href="/dashboard/admin"');
    // 店舗名から、店舗の詳細へ移れる
    expect(html).toContain('href="/dashboard/admin/shops/shop-a"');
    expect(html).toContain('href="/dashboard/admin/shops/shop-b"');
  });

  it("店舗がなければ、その旨を表示する", async () => {
    signInAsAdmin();
    mockedListShops.mockResolvedValue([]);

    const html = renderToStaticMarkup(await AdminShopsPage());

    expect(html).toContain(ja.AdminShops.empty);
  });

  it("店舗名に HTML が含まれても、文字として表示する", async () => {
    signInAsAdmin();
    mockedListShops.mockResolvedValue([
      { id: "shop-x", name: "<script>alert(1)</script>", isActive: true, userCount: 0, createdAt: new Date() },
    ]);

    const html = renderToStaticMarkup(await AdminShopsPage());

    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
