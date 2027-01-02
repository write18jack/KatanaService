import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

// フォームが呼ぶ Server Action（DB に触れる）を置き換える
vi.mock("@/actions/auth/login", () => ({
  credentialsLogin: vi.fn(),
}));

import LoginPage from "./page";

/** JavaScript の準備が終わる前に送信されても、パスワードが URL に付かないこと（docs/PLAN-form-url-leak.md） */
describe("ログインの画面：サーバーが送る HTML", () => {
  it.each(["ja", "en"] as const)("%s：フォームは POST で、ログインのボタンは押せない", (locale) => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={locale === "ja" ? ja : en} timeZone="Asia/Tokyo">
        <LoginPage />
      </NextIntlClientProvider>,
    );

    expect(html.match(/<form[^>]*>/g)).toEqual([expect.stringContaining('method="post"')]);
    expect(html.match(/<button[^>]*>/g)).toEqual([expect.stringContaining('disabled=""')]);
    expect(html).toContain((locale === "ja" ? ja : en).Login.submit);
  });
});
