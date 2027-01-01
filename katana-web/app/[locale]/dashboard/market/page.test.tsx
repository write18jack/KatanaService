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
vi.mock("@/lib/dashboard/marketFilterMasters", () => ({ getMarketFilterMasters: vi.fn() }));
vi.mock("@/lib/market-products/list", () => ({ getMarketProductList: vi.fn() }));

import { getAuthContext } from "@/lib/auth/context";
import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import type { RawSearchParams } from "@/lib/dashboard/marketFilters";
import { getMarketProductList, type MarketProductListItem } from "@/lib/market-products/list";
import { DEFAULT_MARKET_PRODUCT_LIST_PARAMS } from "@/lib/market-products/listParams";
import MarketProductsPage from "./page";

const mockedAuthContext = vi.mocked(getAuthContext);
const mockedRead = vi.mocked(getMarketProductList);

const ITEM: MarketProductListItem = {
  id: "product-1", title: "無銘 古備前", status: "ACTIVE", price: 1400000, category: "刀", swordEra: "古刀",
  maker: null, grade: "重要刀剣", bladeLength: 70.5, listedMonth: "2026/12", isOwn: false,
};

function render(searchParams: RawSearchParams = {}) {
  return MarketProductsPage({ searchParams: Promise.resolve(searchParams) });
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
  vi.mocked(getMarketFilterMasters).mockResolvedValue({
    categoryId: [{ id: "category-1", name: "刀" }],
    gradeId: [], rankId: [], periodId: [], provinceId: [], swordEraId: [], makerId: [], appraiserId: [],
  });
  mockedRead.mockResolvedValue({ products: [ITEM], total: 1, page: 1, totalPages: 1 });
});

describe("市場の商品（/dashboard/market）", () => {
  it.each([
    ["UNAUTHENTICATED", "/login"],
    ["SHOP_INACTIVE", "/access-suspended"],
    ["SESSION_REVOKED", "/session-ended"],
  ] as const)("認可に失敗（%s）したら %s へ移り、商品を読まない", async (reason, href) => {
    mockedAuthContext.mockResolvedValue({ ok: false, reason });

    await expect(render()).rejects.toMatchObject({ href, locale: "ja" });
    expect(mockedRead).not.toHaveBeenCalled();
  });

  it("DB 由来の店舗と、検証した条件で読む", async () => {
    await render({ categoryId: "category-1", status: "SOLD", minPrice: "100", shopId: "shop-b" });

    expect(mockedRead).toHaveBeenCalledWith("shop-a", {
      ...DEFAULT_MARKET_PRODUCT_LIST_PARAMS, filters: { categoryId: "category-1" }, status: "SOLD", minPrice: 100,
    });
  });

  it.each(["ja", "en"] as const)("商品の項目と、詳細へのリンクを表示する（%s）", async (locale) => {
    nav.locale = locale;
    const html = await renderHtml();
    const messages = locale === "ja" ? ja : en;

    for (const text of ["無銘 古備前", "¥1,400,000", "重要刀剣", "70.5 cm", "2026/12", messages.MarketProducts.title]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('href="/dashboard/market/product-1"');
    expect(html).not.toContain(messages.MarketProducts.own);
    expect(html).not.toContain(messages.MarketProducts.soldPriceNote);
  });

  it("自店の商品だけに印を付ける", async () => {
    mockedRead.mockResolvedValue({ products: [ITEM, { ...ITEM, id: "product-2", isOwn: true }], total: 2, page: 1, totalPages: 1 });

    expect((await renderHtml()).split(`>${ja.MarketProducts.own}<`)).toHaveLength(2);
  });

  it("SOLD を選んだら、成約価格ではないことを表示する", async () => {
    expect(await renderHtml({ status: "SOLD" })).toContain(ja.MarketProducts.soldPriceNote);
  });

  it("無効だった条件の名前を知らせる", async () => {
    const html = await renderHtml({ gradeId: "unknown", minPrice: "abc" });

    expect(html).toContain(`${ja.ProductDetail.fields.grade} / ${ja.MarketProducts.controls.minPrice}`);
  });

  it("0件なら、条件に合う商品がないことを表示し、検索の欄は残す", async () => {
    mockedRead.mockResolvedValue({ products: [], total: 0, page: 1, totalPages: 1 });
    const html = await renderHtml();

    expect(html).toContain(ja.MarketProducts.noMatch);
    expect(html).toContain('role="search"');
    expect(html).not.toContain("<table");
  });

  it("ページ送りは、条件を保つ", async () => {
    mockedRead.mockResolvedValue({ products: [ITEM], total: 120, page: 2, totalPages: 3 });
    const html = await renderHtml({ categoryId: "category-1", sort: "price_asc", page: "2" });

    expect(html).toContain('href="/dashboard/market?categoryId=category-1&amp;sort=price_asc"');
    expect(html).toContain('href="/dashboard/market?categoryId=category-1&amp;sort=price_asc&amp;page=3"');
  });
});
