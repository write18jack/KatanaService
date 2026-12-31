import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const nav = vi.hoisted(() => {
  class RedirectSignal extends Error {
    constructor(
      readonly href: string,
      readonly locale: string,
    ) {
      super(`NEXT_REDIRECT:/${locale}${href}`);
    }
  }
  return { RedirectSignal, locale: "ja" as "ja" | "en" };
});

vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = { ja: (await import("@/messages/ja.json")).default, en: (await import("@/messages/en.json")).default };
  return {
    getTranslations: async (namespace: "ProductForm") =>
      createTranslator({ locale: nav.locale, messages: messages[nav.locale], namespace }),
    getLocale: async () => nav.locale,
  };
});

vi.mock("@/i18n/navigation", () => ({
  redirect: vi.fn(({ href, locale }: { href: string; locale: string }) => {
    throw new nav.RedirectSignal(href, locale);
  }),
  useRouter: () => ({ push: vi.fn() }),
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

vi.mock("@/lib/auth/context", () => ({ getAuthContext: vi.fn() }));
vi.mock("@/lib/dashboard/marketFilterMasters", () => ({ getMarketFilterMasters: vi.fn() }));
// フォームが呼ぶ Server Action（DB に触れる）を置き換える。そのものは createProduct.test.ts で検証する
vi.mock("@/actions/products/createProduct", () => ({ createProduct: vi.fn() }));
vi.mock("@/actions/products/updateProduct", () => ({ updateProduct: vi.fn() }));

import { createProduct } from "@/actions/products/createProduct";
import { getAuthContext } from "@/lib/auth/context";
import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import CreateProductPage from "./page";

const mockedAuthContext = vi.mocked(getAuthContext);
const mockedMasters = vi.mocked(getMarketFilterMasters);

async function renderHtml() {
  const tree = await CreateProductPage();
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={nav.locale}
      messages={nav.locale === "ja" ? ja : en}
      timeZone="Asia/Tokyo"
      onError={(error) => {
        throw error;
      }}
    >
      {tree}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.locale = "ja";
  mockedAuthContext.mockResolvedValue({ ok: true, context: { userId: "user-a", shopId: "shop-a", role: "STORE" } });
  mockedMasters.mockResolvedValue({
    categoryId: [], swordEraId: [], gradeId: [], rankId: [], periodId: [], provinceId: [], makerId: [], appraiserId: [],
  });
});

describe("商品の登録の画面（/dashboard/products/create）", () => {
  it.each([
    ["UNAUTHENTICATED", "/login"],
    ["SHOP_INACTIVE", "/access-suspended"],
    ["SESSION_REVOKED", "/session-ended"],
  ] as const)("認可に失敗（%s）したら %s へ移り、マスタを読まない", async (reason, href) => {
    mockedAuthContext.mockResolvedValue({ ok: false, reason });

    await expect(CreateProductPage()).rejects.toMatchObject({ href, locale: "ja" });
    expect(mockedMasters).not.toHaveBeenCalled();
  });

  it("価格を含むすべての項目を、必須の印と単位を付けて表示する。表示しただけでは登録しない", async () => {
    const html = await renderHtml();

    for (const name of ["productCode", "title", "price", "bladeLength", "curvature"]) {
      expect(html).toMatch(new RegExp(`<input[^>]*name="${name}"`));
    }
    for (const label of [
      "管理番号（必須）", "品名（必須）", "価格（円）", "種類（必須）", "区分（必須）", "作者・刀匠", "鑑定者",
      "格付け", "保存状態", "製作年代", "製作場所", "刃長（cm）", "反り（cm）",
    ]) {
      expect(html).toContain(`>${label}</label>`);
    }
    // 品名は他店にも見えるので、店舗名を書かないように伝える
    expect(html).toContain(ja.ProductForm.titleHint);
    expect(html.match(/role="combobox"/g)).toHaveLength(8);
    expect(createProduct).not.toHaveBeenCalled();
  });

  it("英語の画面では、英語の文言で表示する", async () => {
    nav.locale = "en";

    const html = await renderHtml();

    expect(html).toContain(en.ProductForm.createTitle);
    expect(html).toContain(en.ProductForm.titleHint);
    expect(html).toContain("Price (JPY)</label>");
    expect(html).toContain("Category (required)</label>");
  });
});
