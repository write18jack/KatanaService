import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const query = vi.hoisted(() => ({ search: "" }));

// 今の URL のクエリだけを置き換える
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query.search),
}));

import { PasswordChangedNotice } from "./PasswordChangedNotice";

function render(locale: "ja" | "en", search: string) {
  query.search = search;
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === "ja" ? ja : en} timeZone="Asia/Tokyo">
      <PasswordChangedNotice />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  query.search = "";
});

describe("ログイン画面の、パスワードを変えた後の案内", () => {
  it.each([
    ["ja", ja.Login.passwordChanged],
    ["en", en.Login.passwordChanged],
  ] as const)("%s ロケールで ?passwordChanged=1 なら、その言語の案内を出す", (locale, expected) => {
    expect(render(locale, "?passwordChanged=1")).toContain(expected);
  });

  it("文言", () => {
    expect(ja.Login.passwordChanged).toBe("パスワードを変更しました。新しいパスワードでログインしてください。");
    expect(en.Login.passwordChanged).toBe("Your password has been changed. Please log in with your new password.");
  });

  it.each(["", "?passwordChanged=0", "?passwordChanged=true", "?passwordChanged=", "?other=1"])(
    "クエリが %j なら、何も出さない",
    (search) => {
      expect(render("ja", search)).toBe("");
    },
  );

  it("クエリの値を表示しない（決まった文言だけを出す）", () => {
    const html = render("ja", "?passwordChanged=1&message=%3Cscript%3Ealert(1)%3C%2Fscript%3E");

    expect(html).toContain(ja.Login.passwordChanged);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("alert(1)");
  });
});
