import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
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
  return { RedirectSignal, NotFoundSignal, locale: "ja" as "ja" | "en" };
});

// 実際の翻訳ファイルと next-intl の処理で文言を作る（キーの不足は例外になる）
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = { ja: (await import("@/messages/ja.json")).default, en: (await import("@/messages/en.json")).default };
  return {
    getTranslations: async (namespace: "MarketProducts") =>
      createTranslator({
        locale: nav.locale,
        messages: messages[nav.locale],
        namespace,
        onError: (error) => {
          throw error;
        },
      }),
    getLocale: async () => nav.locale,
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
  useRouter: () => ({ push: vi.fn() }),
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

vi.mock("@/lib/auth/context", () => ({ getAuthContext: vi.fn() }));
vi.mock("@/lib/market-products/detail", () => ({ getMarketProductDetail: vi.fn() }));

import { getAuthContext } from "@/lib/auth/context";
import { getMarketProductDetail, type MarketProductDetail } from "@/lib/market-products/detail";
import MarketProductDetailPage from "./page";

const mockedAuthContext = vi.mocked(getAuthContext);
const mockedRead = vi.mocked(getMarketProductDetail);

const PRODUCT: MarketProductDetail = {
  id: "product-1", title: "無銘 古備前", status: "ACTIVE", price: 1400000, category: "刀", swordEra: "古刀",
  maker: null, appraiser: null, grade: "重要刀剣", rank: null, period: null, province: "備前",
  bladeLength: 70.5, curvature: 0, listedMonth: "2026/11", soldMonth: null, isOwn: false,
};

function render(productId = PRODUCT.id) {
  return MarketProductDetailPage({ params: Promise.resolve({ productId }) });
}

async function renderHtml(...args: Parameters<typeof render>) {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={nav.locale}
      messages={nav.locale === "ja" ? ja : en}
      timeZone="Asia/Tokyo"
      onError={(error) => {
        throw error;
      }}
    >
      {await render(...args)}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.locale = "ja";
  mockedAuthContext.mockResolvedValue({ ok: true, context: { userId: "user-a", shopId: "shop-a", role: "STORE" } });
  mockedRead.mockResolvedValue(PRODUCT);
});

describe("市場の商品の詳細（/dashboard/market/[productId]）", () => {
  it.each([
    ["UNAUTHENTICATED", "/login"],
    ["SHOP_INACTIVE", "/access-suspended"],
    ["SESSION_REVOKED", "/session-ended"],
  ] as const)("認可に失敗（%s）したら %s へ移り、商品を読まない", async (reason, href) => {
    mockedAuthContext.mockResolvedValue({ ok: false, reason });

    await expect(render()).rejects.toMatchObject({ href, locale: "ja" });
    expect(mockedRead).not.toHaveBeenCalled();
  });

  it("見られない商品は、見つからないページにする", async () => {
    mockedRead.mockResolvedValue(null);

    await expect(render("hidden-product")).rejects.toBeInstanceOf(nav.NotFoundSignal);
    expect(mockedRead).toHaveBeenCalledWith("shop-a", "hidden-product");
  });

  it.each(["ja", "en"] as const)("他店の商品：項目を表示し、自店の商品の画面へのリンクは出さない（%s）", async (locale) => {
    nav.locale = locale;
    const html = await renderHtml();
    const messages = locale === "ja" ? ja : en;

    for (const text of ["無銘 古備前", "¥1,400,000", "重要刀剣", "備前", "70.5 cm", "0 cm", "2026/11", messages.ProductDetail.notSet]) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain("/dashboard/products");
    expect(html).not.toContain(messages.MarketProducts.own);
    expect(html).not.toContain(messages.MarketProducts.soldMonth);
  });

  it("自店の商品：印と、自店の商品の画面へのリンクを出す", async () => {
    mockedRead.mockResolvedValue({ ...PRODUCT, isOwn: true });
    const html = await renderHtml();

    expect(html).toContain(`>${ja.MarketProducts.own}<`);
    expect(html).toContain('href="/dashboard/products/product-1"');
  });

  it("SOLD の商品：販売の年月と、成約価格ではないことを表示する", async () => {
    mockedRead.mockResolvedValue({ ...PRODUCT, status: "SOLD", soldMonth: "2026/12" });
    const html = await renderHtml();

    expect(html).toContain("2026/12");
    expect(html).toContain(ja.MarketProducts.soldPriceNote);
  });
});
