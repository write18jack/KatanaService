import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import ja from "@/messages/ja.json";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

// フォームが呼ぶ Server Action（DB に触れる）を置き換える。Server Action そのものは createShopUser.test.ts で検証する
vi.mock("@/actions/admin/createShopUser", () => ({
  createShopUser: vi.fn(),
}));

import { CreateShopUserForm } from "./CreateShopUserForm";

/** JavaScript の準備が終わる前に送信されても、初期パスワードが URL に付かないこと（docs/PLAN-form-url-leak.md） */
describe("ユーザーの作成のフォーム：サーバーが送る HTML", () => {
  it("フォームは POST で、送信のボタンは押せない", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="ja" messages={ja} timeZone="Asia/Tokyo">
        <CreateShopUserForm shopId="shop-a" />
      </NextIntlClientProvider>,
    );

    expect(html.match(/<form[^>]*>/g)).toEqual([expect.stringContaining('method="post"')]);
    expect(html.match(/<button[^>]*>/g)).toEqual([expect.stringContaining('disabled=""')]);
  });
});
