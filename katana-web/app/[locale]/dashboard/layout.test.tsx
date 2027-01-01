import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ja from "@/messages/ja.json";

// 認可の結果だけをモックする。DB の照合そのものは lib/auth/context.test.ts で検証する
vi.mock("@/lib/auth/context", () => ({
  getAdminContext: vi.fn(),
}));

// ログアウトのボタンは Server Action（@/auth）を読み込むので、置き換える
vi.mock("@/components/auth/LogoutButton", () => ({
  LogoutButton: () => <button type="submit">logout</button>,
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

import { getAdminContext } from "@/lib/auth/context";
import { DashboardHeader } from "./_components/DashboardHeader";
import DashboardLayout from "./layout";

const mockedAdminContext = vi.mocked(getAdminContext);

/** レイアウトが置いた DashboardHeader の要素を探す（描画はしない） */
function findHeader(node: ReactNode): ReactElement<{ isAdmin: boolean }> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findHeader(child);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement<{ children?: ReactNode; isAdmin: boolean }>(node)) return undefined;
  if (node.type === DashboardHeader) return node;
  return findHeader(node.props.children);
}

function renderHeader(isAdmin: boolean) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="ja" messages={ja} timeZone="Asia/Tokyo">
      <DashboardHeader isAdmin={isAdmin} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ダッシュボードのレイアウト", () => {
  it("DB の role が ADMIN なら、ヘッダーに isAdmin=true を渡す", async () => {
    mockedAdminContext.mockResolvedValue({
      ok: true,
      context: { userId: "user-admin", shopId: "shop-operator", role: "ADMIN" },
    });

    const tree = await DashboardLayout({ children: <p>child</p> });

    expect(findHeader(tree)?.props.isAdmin).toBe(true);
  });

  it.each(["NOT_ADMIN", "UNAUTHENTICATED", "USER_NOT_FOUND", "SHOP_INACTIVE"] as const)(
    "%s のときは isAdmin=false を渡し、レイアウトでは移動しない（認可は各ページで行う）",
    async (reason) => {
      mockedAdminContext.mockResolvedValue({ ok: false, reason });

      const tree = await DashboardLayout({ children: <p>child</p> });

      expect(findHeader(tree)?.props.isAdmin).toBe(false);
    },
  );

  it("DB 障害などの例外は、そのまま伝える（古い JWT の値で表示しない）", async () => {
    mockedAdminContext.mockRejectedValue(new Error("db failure"));

    await expect(DashboardLayout({ children: <p>child</p> })).rejects.toThrow("db failure");
  });
});

describe("ダッシュボードのヘッダー", () => {
  it("isAdmin が true なら、管理へのリンクを表示する", () => {
    const html = renderHeader(true);

    expect(html).toContain('href="/dashboard/admin"');
    expect(html).toContain(ja.Header.admin);
    expect(html).toContain('href="/dashboard/account"');
    expect(html).toContain(ja.Header.account);
    expect(html).toContain("logout");
  });

  it("isAdmin が false なら、管理へのリンクを表示しない", () => {
    const html = renderHeader(false);

    expect(html).not.toContain('href="/dashboard/admin"');
    expect(html).not.toContain(ja.Header.admin);
    expect(html).toContain("logout");
  });

  it("左上のサービス名は、ダッシュボードへのリンクにする", () => {
    expect(renderHeader(false)).toContain('<a href="/dashboard">Katana Dashboard</a>');
  });

  it.each([true, false])("isAdmin が %s でも、アカウントへのリンクを表示する（ログインしているすべてのユーザー）", (isAdmin) => {
    const html = renderHeader(isAdmin);

    expect(html).toContain('href="/dashboard/account"');
    expect(html).toContain(ja.Header.account);
  });
});
