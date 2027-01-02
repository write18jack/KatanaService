import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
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
  return { RedirectSignal, locale: "ja" };
});

// 実際の翻訳ファイル（ja）から文言を引く（"password.title" のような入れ子のキーにも対応）
vi.mock("next-intl/server", async () => {
  const messages = (await import("@/messages/ja.json")).default as unknown as Record<string, unknown>;
  const lookup = (namespace: string, key: string) =>
    [namespace, ...key.split(".")].reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], messages);
  return {
    getTranslations: vi.fn(async (namespace: string) => (key: string) => lookup(namespace, key)),
    getLocale: async () => nav.locale,
  };
});

vi.mock("@/i18n/navigation", () => ({
  redirect: vi.fn(({ href, locale }: { href: string; locale: string }) => {
    throw new nav.RedirectSignal(href, locale);
  }),
}));

// 認可の結果だけをモックする。DB の照合そのものは lib/auth/context.test.ts で検証する
vi.mock("@/lib/auth/context", () => ({
  getAuthContext: vi.fn(),
}));

// フォームが呼ぶ Server Action（DB に触れる）を置き換える。Server Action そのものは changePassword.test.ts で検証する
vi.mock("@/actions/account/changePassword", () => ({
  changePassword: vi.fn(),
}));

import { getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getAuthContext } from "@/lib/auth/context";
import { changePassword } from "@/actions/account/changePassword";
import AccountPage from "./page";

const mockedAuthContext = vi.mocked(getAuthContext);

/** ページの中のフォーム（クライアントのコンポーネント）も描くので、翻訳の文脈を渡す */
async function renderPage() {
  const tree = await AccountPage();
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="ja" messages={ja} timeZone="Asia/Tokyo">
      {tree}
    </NextIntlClientProvider>,
  );
}

/** name 属性で input を探し、その開始タグを返す */
function inputTag(html: string, name: string): string {
  const tag = html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0];
  expect(tag, `input[name=${name}]`).toBeDefined();
  return tag ?? "";
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.locale = "ja";
});

describe("アカウントの画面（/dashboard/account）", () => {
  // JavaScript の準備が終わる前に送信されても、パスワードが URL に付かないこと（docs/PLAN-form-url-leak.md）
  it("サーバーが送る HTML では、フォームは POST で、送信のボタンは押せない", async () => {
    mockedAuthContext.mockResolvedValue({ ok: true, context: { userId: "user-a1", shopId: "shop-a", role: "STORE" } });

    const html = await renderPage();

    expect(html.match(/<form[^>]*>/g)).toEqual([expect.stringContaining('method="post"')]);
    expect(html.match(/<button[^>]*type="submit"[^>]*>/g)).toEqual([expect.stringContaining('disabled=""')]);
  });

  it.each(["STORE", "ADMIN"] as const)(
    "%s のユーザーには、パスワードの変更のフォームと、変えるとすべての端末でログアウトする注意を表示する",
    async (role) => {
      mockedAuthContext.mockResolvedValue({ ok: true, context: { userId: "user-a1", shopId: "shop-a", role } });

      const html = await renderPage();

      expect(mockedAuthContext).toHaveBeenCalledTimes(1);
      expect(html).toContain(ja.Account.title);
      expect(html).toContain(ja.Account.password.title);
      expect(html).toContain(ja.Account.password.sessionNotice);
      expect(html).toContain(ja.Account.password.currentPassword);
      expect(html).toContain(ja.Account.password.newPassword);
      expect(html).toContain(ja.Account.password.newPasswordHint);
      expect(html).toContain(ja.Account.password.confirmPassword);
      expect(html).toContain(ja.Account.password.submit);
      // 表示しただけでは、パスワードを変えない
      expect(changePassword).not.toHaveBeenCalled();
    },
  );

  it("注意の文言：変えると、この端末も含めて、すべての端末でログアウトする（docs/PLAN-session-hardening.md の D4）", () => {
    expect(ja.Account.password.sessionNotice).toBe(
      "パスワードを変えると、このブラウザも含めて、すべてのブラウザや端末でログアウトします。変えた後は、新しいパスワードでログインし直してください。",
    );
    expect(en.Account.password.sessionNotice).toBe(
      "Changing your password logs you out on all browsers and devices, including this one. After the change, log in again with your new password.",
    );
  });

  it("3つの欄は、パスワードの入力欄で、ブラウザのパスワードの保存に合う autocomplete を持ち、空で始まる", async () => {
    mockedAuthContext.mockResolvedValue({ ok: true, context: { userId: "user-a1", shopId: "shop-a", role: "STORE" } });

    const html = await renderPage();

    const current = inputTag(html, "currentPassword");
    const next = inputTag(html, "newPassword");
    const confirm = inputTag(html, "confirmPassword");
    for (const tag of [current, next, confirm]) {
      expect(tag).toContain('type="password"');
      expect(tag).toContain('value=""');
    }
    // HTML の属性名は大文字・小文字を区別しないので、小文字にして比べる
    expect(current.toLowerCase()).toContain('autocomplete="current-password"');
    expect(next.toLowerCase()).toContain('autocomplete="new-password"');
    expect(confirm.toLowerCase()).toContain('autocomplete="new-password"');
    // ユーザーを選ぶ欄はない（変えるのは、ログインしている本人だけ）
    expect(html.match(/<input/g)).toHaveLength(3);
  });

  it("未ログインならフォームを表示せず、文言を読む前にログイン画面へ移る", async () => {
    mockedAuthContext.mockResolvedValue({ ok: false, reason: "UNAUTHENTICATED" });

    await expect(AccountPage()).rejects.toMatchObject({ href: "/login", locale: "ja" });
    expect(vi.mocked(getTranslations)).not.toHaveBeenCalled();
  });

  it.each(["USER_NOT_FOUND", "SHOP_INACTIVE"] as const)(
    "%s ならフォームを表示せず、アクセス停止の画面へ移る",
    async (reason) => {
      mockedAuthContext.mockResolvedValue({ ok: false, reason });

      await expect(AccountPage()).rejects.toMatchObject({ href: "/access-suspended", locale: "ja" });
      expect(vi.mocked(getTranslations)).not.toHaveBeenCalled();
    },
  );

  it("パスワードが変わった後のセッション（SESSION_REVOKED）なら、フォームを表示せず、ログインし直してもらう画面へ移る", async () => {
    mockedAuthContext.mockResolvedValue({ ok: false, reason: "SESSION_REVOKED" });

    await expect(AccountPage()).rejects.toMatchObject({ href: "/session-ended", locale: "ja" });
    expect(vi.mocked(getTranslations)).not.toHaveBeenCalled();
  });

  it("英語のロケールでは、英語のログイン画面へ移る", async () => {
    nav.locale = "en";
    mockedAuthContext.mockResolvedValue({ ok: false, reason: "UNAUTHENTICATED" });

    await expect(AccountPage()).rejects.toMatchObject({ href: "/login", locale: "en" });
  });

  it("認可の確認（DB 障害など）が例外なら、そのまま伝え、移動もしない", async () => {
    mockedAuthContext.mockRejectedValue(new Error("db failure"));

    await expect(AccountPage()).rejects.toThrow("db failure");
    expect(redirect).not.toHaveBeenCalled();
    expect(vi.mocked(getTranslations)).not.toHaveBeenCalled();
  });
});
