import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

// 実際の翻訳ファイル（ja/en）から文言を引く
vi.mock("next-intl/server", async () => {
  const messages = { ja: (await import("@/messages/ja.json")).default, en: (await import("@/messages/en.json")).default };
  return {
    getTranslations: async ({ locale, namespace }: { locale: "ja" | "en"; namespace: string }) => (key: string) =>
      (messages[locale] as unknown as Record<string, Record<string, string>>)[namespace][key],
  };
});

vi.mock("@/auth", () => ({
  auth: vi.fn(),
  signOut: vi.fn(),
}));

// この画面はDBに触れない（参照されたら即座に失敗させる）
vi.mock("@/lib/prisma", () => ({
  prisma: new Proxy(
    {},
    {
      get() {
        throw new Error("ログインし直してもらう画面からDBを参照してはいけない");
      },
    },
  ),
}));

import { auth, signOut } from "@/auth";
import { logoutFromSessionEnded } from "./actions";
import SessionEndedPage from "./page";

function texts(node: ReactNode): string[] {
  if (typeof node === "string") return [node];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  return texts(node.props.children);
}

function findForm(node: ReactNode): ReactElement<{ action: () => Promise<void>; children?: ReactNode }> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findForm(child);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode; action?: () => Promise<void> }>(node)) return null;
  if (node.type === "form") return node as ReactElement<{ action: () => Promise<void>; children?: ReactNode }>;
  return findForm(node.props.children);
}

function renderPage(locale: string) {
  return SessionEndedPage({ params: Promise.resolve({ locale }) });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ログインし直してもらう画面（パスワードの変更でセッションを止めたとき）", () => {
  it.each([
    ["ja", ja.SessionEnded],
    ["en", en.SessionEnded],
  ] as const)("%s ロケールでは、その言語の見出し・説明・ログアウトボタンを表示する", async (locale, expected) => {
    const tree = await renderPage(locale);

    const shown = texts(tree);
    expect(shown).toEqual(expect.arrayContaining([expected.title, expected.description, expected.logout]));
    const form = findForm(tree);
    expect(form).not.toBeNull();
    expect(texts(form!.props.children)).toContain(expected.logout);
  });

  it("日本語・英語の文言", () => {
    expect(ja.SessionEnded).toEqual({
      title: "もう一度ログインしてください",
      description: "パスワードが変更されたため、このブラウザでのログインは終了しました。新しいパスワードでログインし直してください。",
      logout: "ログアウト",
    });
    expect(en.SessionEnded).toEqual({
      title: "Please log in again",
      description:
        "Your password has been changed, so your sign-in on this browser has ended. Please log in again with your new password.",
      logout: "Log out",
    });
  });

  it("画面を開いただけではログアウトせず、セッション確認やDB参照もしない", async () => {
    await renderPage("ja");

    expect(signOut).not.toHaveBeenCalled();
    expect(auth).not.toHaveBeenCalled();
  });

  it("内部の理由（SESSION_REVOKED）や、ユーザー・店舗の情報を表示しない", async () => {
    const shown = texts(await renderPage("ja")).join(" ");

    for (const secret of ["SESSION_REVOKED", "SHOP_INACTIVE", "USER_NOT_FOUND", "店舗", "fingerprint"]) {
      expect(shown).not.toContain(secret);
    }
  });

  it.each([
    ["ja", "/ja/login"],
    ["en", "/en/login"],
  ])("%s ロケールのログアウトボタンを押すと、Auth.jsの signOut でその言語のログイン画面へ移動する", async (locale, target) => {
    const form = findForm(await renderPage(locale));
    expect(signOut).not.toHaveBeenCalled();

    await form!.props.action();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith({ redirectTo: target });
  });
});

describe("logoutFromSessionEnded", () => {
  it.each(["fr", "", "/evil", "https://example.com"])("対応外のロケール %j は既定ロケール（ja）のログイン画面へ移動する", async (locale) => {
    await logoutFromSessionEnded(locale);

    expect(signOut).toHaveBeenCalledWith({ redirectTo: "/ja/login" });
  });
});
