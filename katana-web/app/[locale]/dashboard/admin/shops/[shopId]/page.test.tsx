import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ja from "@/messages/ja.json";

const nav = vi.hoisted(() => {
  /** redirect() と notFound() は例外で処理を打ち切る。テストでは例外として観測する */
  class RedirectSignal extends Error {
    constructor(
      readonly href: string,
      readonly locale: string,
    ) {
      super(`NEXT_REDIRECT:/${locale}${href}`);
    }
  }
  class NotFoundSignal extends Error {}
  return { RedirectSignal, NotFoundSignal };
});

// 実際の翻訳ファイル（ja）から文言を引く（"fields.email" のような入れ子のキーにも対応）
vi.mock("next-intl/server", async () => {
  const messages = (await import("@/messages/ja.json")).default as unknown as Record<string, unknown>;
  const lookup = (namespace: string, key: string) =>
    [namespace, ...key.split(".")].reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], messages);
  return {
    getTranslations: async (namespace: string) => (key: string) => lookup(namespace, key),
    getLocale: async () => "ja",
  };
});

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new nav.NotFoundSignal("NEXT_NOT_FOUND");
  }),
}));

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
  getShopDetailForAdmin: vi.fn(),
}));

// フォームはクライアントのコンポーネント（ルーターなどの文脈が要る）なので、置かれていることと渡す店舗だけを確かめる
vi.mock("./_components/CreateShopUserForm", () => ({
  CreateShopUserForm: ({ shopId }: { shopId: string }) => (
    <div data-testid="create-shop-user-form" data-shop-id={shopId} />
  ),
}));

import { notFound } from "next/navigation";
import { getAdminContext } from "@/lib/auth/context";
import { getShopDetailForAdmin, type AdminShopDetail } from "@/lib/admin/shops";
import AdminShopDetailPage from "./page";

const mockedAdminContext = vi.mocked(getAdminContext);
const mockedGetShopDetail = vi.mocked(getShopDetailForAdmin);

const SHOP: AdminShopDetail = {
  id: "shop-a",
  name: "刀剣店A",
  email: "shop-a@example.invalid",
  phone: null,
  address: "東京都千代田区",
  isActive: true,
  createdAt: new Date("2026-12-01T01:02:00Z"),
  users: [
    {
      id: "user-a1",
      name: "店舗 花子",
      email: "hanako@example.invalid",
      role: "STORE",
      createdAt: new Date("2026-12-01T03:04:00Z"),
    },
  ],
};

function render(shopId = SHOP.id) {
  return AdminShopDetailPage({ params: Promise.resolve({ shopId }) });
}

function signInAsAdmin() {
  mockedAdminContext.mockResolvedValue({
    ok: true,
    context: { userId: "user-admin", shopId: "shop-operator", role: "ADMIN" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("管理者の画面：店舗の詳細とユーザー（/dashboard/admin/shops/[shopId]）", () => {
  it("DB の role が ADMIN でなければ /403 へ移り、店舗とユーザーを読まない", async () => {
    mockedAdminContext.mockResolvedValue({ ok: false, reason: "NOT_ADMIN" });

    await expect(render()).rejects.toMatchObject({ href: "/403", locale: "ja" });
    expect(mockedGetShopDetail).not.toHaveBeenCalled();
  });

  it("店舗がなければ、見つからないページにする", async () => {
    signInAsAdmin();
    mockedGetShopDetail.mockResolvedValue(null);

    await expect(render("shop-missing")).rejects.toBeInstanceOf(nav.NotFoundSignal);
    expect(mockedGetShopDetail).toHaveBeenCalledWith("shop-missing");
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it("ADMIN なら、店舗の情報・ユーザーの一覧・作成のフォームを表示する", async () => {
    signInAsAdmin();
    mockedGetShopDetail.mockResolvedValue(SHOP);

    const html = renderToStaticMarkup(await render());

    expect(mockedGetShopDetail).toHaveBeenCalledWith("shop-a");
    expect(html).toContain("刀剣店A");
    expect(html).toContain("shop-a@example.invalid");
    expect(html).toContain("東京都千代田区");
    // 電話番号は未設定
    expect(html).toContain(ja.AdminShopDetail.notSet);
    expect(html).toContain("店舗 花子");
    expect(html).toContain("hanako@example.invalid");
    expect(html).toContain(ja.AdminShopDetail.roles.STORE);
    expect(html).toContain("2026/12/01 12:04");
    expect(html).toContain('data-testid="create-shop-user-form" data-shop-id="shop-a"');
    expect(html).toContain('href="/dashboard/admin/shops"');
    // 有効な店舗では、無効の案内を出さない
    expect(html).not.toContain(ja.AdminShopDetail.inactiveNotice);
  });

  it("無効の店舗では、ログインできない旨を案内する", async () => {
    signInAsAdmin();
    mockedGetShopDetail.mockResolvedValue({ ...SHOP, isActive: false });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain(ja.AdminShopDetail.inactive);
    expect(html).toContain(ja.AdminShopDetail.inactiveNotice);
  });

  it("ユーザーがいなければ、その旨を表示する", async () => {
    signInAsAdmin();
    mockedGetShopDetail.mockResolvedValue({ ...SHOP, users: [] });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain(ja.AdminShopDetail.usersEmpty);
  });
});
