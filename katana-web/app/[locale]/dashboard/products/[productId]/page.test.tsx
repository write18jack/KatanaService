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
    getTranslations: async (namespace: "ProductDetail") =>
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
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

vi.mock("@/lib/auth/context", () => ({ getAuthContext: vi.fn() }));

vi.mock("@/lib/products/detail", () => ({ getOwnProductDetail: vi.fn(), PRODUCT_HISTORY_LIMIT: 50 }));

// クライアントのコンポーネント（ルーターの文脈が要る）なので、置かれていることと渡す商品だけを確かめる
vi.mock("../_components/MarkSoldDialog", () => ({
  default: ({ productId }: { productId: string }) => <div data-testid="mark-sold" data-product-id={productId} />,
}));
vi.mock("../_components/RelistDialog", () => ({
  default: ({ productId }: { productId: string }) => <div data-testid="relist" data-product-id={productId} />,
}));

vi.mock("../_components/ProductVisibilityDialog", () => ({
  default: ({ operation, productId }: { operation: string; productId: string }) => (
    <div data-testid={`visibility-${operation}`} data-product-id={productId} />
  ),
}));

import { getAuthContext } from "@/lib/auth/context";
import { getOwnProductDetail, type OwnProductDetail } from "@/lib/products/detail";
import ProductDetailPage from "./page";

const mockedAuthContext = vi.mocked(getAuthContext);
const mockedGetDetail = vi.mocked(getOwnProductDetail);

const PRODUCT: OwnProductDetail = {
  id: "product-1",
  productCode: "A-001",
  title: "無銘 古備前",
  status: "ACTIVE",
  deletedAt: null,
  price: 1400000,
  category: "刀",
  swordEra: "古刀",
  maker: null,
  appraiser: null,
  grade: "重要刀剣",
  rank: null,
  period: null,
  province: "備前",
  bladeLength: 70.5,
  curvature: 0,
  listedAt: new Date("2026-12-01T01:02:00Z"),
  soldAt: null,
  updatedAt: new Date("2026-12-02T01:02:00Z"),
  priceChanges: [
    { id: "ph-2", changedAt: new Date("2026-12-02T01:02:00Z"), oldPrice: 1500000, newPrice: 1400000 },
    { id: "ph-1", changedAt: new Date("2026-12-01T01:02:00Z"), oldPrice: null, newPrice: 1500000 },
  ],
  changes: [
    { id: "h-2", createdAt: new Date("2026-12-02T01:02:00Z"), action: "UPDATE", changedByName: "店舗 花子", statusChange: null },
    { id: "h-1", createdAt: new Date("2026-12-01T01:02:00Z"), action: "IMPORT", changedByName: null, statusChange: null },
  ],
};

function render(productId = PRODUCT.id) {
  return ProductDetailPage({ params: Promise.resolve({ productId }) });
}

async function renderHtml() {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={nav.locale} messages={nav.locale === "ja" ? ja : en} timeZone="Asia/Tokyo">
      {await render()}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.locale = "ja";
  mockedAuthContext.mockResolvedValue({ ok: true, context: { userId: "user-a", shopId: "shop-a", role: "STORE" } });
  mockedGetDetail.mockResolvedValue(PRODUCT);
});

describe("商品の詳細（/dashboard/products/[productId]）", () => {
  it.each([
    ["UNAUTHENTICATED", "/login"],
    ["SHOP_INACTIVE", "/access-suspended"],
    ["SESSION_REVOKED", "/session-ended"],
  ] as const)("認可に失敗（%s）したら %s へ移り、商品を読まない", async (reason, href) => {
    mockedAuthContext.mockResolvedValue({ ok: false, reason });

    await expect(render()).rejects.toMatchObject({ href, locale: "ja" });
    expect(mockedGetDetail).not.toHaveBeenCalled();
  });

  it("DB 由来の店舗と、URL の商品のIDで読む。なければ（他店の商品を含む）見つからないページにする", async () => {
    mockedGetDetail.mockResolvedValue(null);

    await expect(render("product-of-shop-b")).rejects.toBeInstanceOf(nav.NotFoundSignal);
    expect(mockedGetDetail).toHaveBeenCalledWith("shop-a", "product-of-shop-b");
  });

  it("販売中の商品：項目・価格の履歴・変更の履歴と、「販売済みにする」を表示する", async () => {
    const html = await renderHtml();

    for (const text of ["無銘 古備前", "A-001", "重要刀剣", "備前", "70.5 cm", ja.ProductStatus.ACTIVE, ja.ProductDetail.notSet]) {
      expect(html).toContain(text);
    }
    // 反りの 0 は、未設定ではなく 0 と出す
    expect(html).toContain('反り</dt><dd class="break-all">0 cm</dd>');
    expect(html).toContain("¥1,500,000</td><td");
    expect(html).toContain("2026/12/02 10:02");
    expect(html).toContain(ja.ProductDetail.history.actions.UPDATE);
    expect(html).toContain("店舗 花子");
    expect(html).toContain(ja.ProductDetail.history.actions.IMPORT);
    expect(html).toContain(ja.ProductDetail.history.unknownUser);
    expect(html).toContain('data-testid="mark-sold" data-product-id="product-1"');
    expect(html).toContain('href="/dashboard/products/product-1/edit"');
    expect(html).not.toContain(ja.ProductDetail.fields.soldAt);
    expect(html).not.toContain('data-testid="relist"');
    expect(html).toContain('data-testid="visibility-hide" data-product-id="product-1"');
    expect(html).not.toContain(ja.ProductDetail.hiddenNotice);
  });

  it("販売済みの商品：販売日時と「販売中へ戻す」を出し、「編集」と「販売済みにする」は出さない", async () => {
    mockedGetDetail.mockResolvedValue({ ...PRODUCT, status: "SOLD", soldAt: new Date("2026-12-03T01:02:00Z") });

    const html = await renderHtml();

    expect(html).toContain(ja.ProductStatus.SOLD);
    expect(html).toContain(ja.ProductDetail.fields.soldAt);
    expect(html).toContain("2026/12/03 10:02");
    expect(html).toContain('data-testid="relist" data-product-id="product-1"');
    expect(html).toContain('data-testid="visibility-hide"');
    expect(html).not.toContain("mark-sold");
    expect(html).not.toContain("/edit");
  });

  it.each([
    ["ja", ja, "ACTIVE"],
    ["en", en, "SOLD"],
  ] as const)("非表示の商品（%s）：説明・日時・「表示に戻す」だけを出し、ほかの操作は出さない", async (locale, messages, status) => {
    nav.locale = locale;
    const deletedAt = new Date("2026-12-04T01:02:00Z");
    const base = { createdAt: deletedAt, changedByName: null, statusChange: null };
    mockedGetDetail.mockResolvedValue({
      ...PRODUCT,
      status,
      deletedAt,
      changes: [
        { ...base, id: "h-3", action: "DELETE" },
        { ...base, id: "h-2", action: "RESTORE" },
      ],
    });

    const html = await renderHtml();

    for (const text of [
      messages.ProductStatus.HIDDEN,
      messages.ProductStatus[status],
      messages.ProductDetail.hiddenNotice,
      messages.ProductDetail.fields.hiddenAt,
      messages.ProductDetail.history.actions.DELETE,
      messages.ProductDetail.history.actions.RESTORE,
      "2026/12/04 10:02",
    ]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('data-testid="visibility-restore" data-product-id="product-1"');
    for (const operation of ["visibility-hide", "mark-sold", "relist", "/edit"]) expect(html).not.toContain(operation);
  });

  it.each([
    ["ja", "販売済みにした", "販売中へ戻した（前の販売日時: 2026/12/03 10:02）"],
    ["en", "Marked as sold", "Returned to sale (previous sold date: 2026/12/03 10:02)"],
  ] as const)("状態の変更は、どう変わったかと前の販売日時を出す（%s）", async (locale, sold, relisted) => {
    nav.locale = locale;
    const soldAt = new Date("2026-12-03T01:02:00Z");
    const base = { createdAt: soldAt, action: "STATUS_CHANGE" as const, changedByName: null };
    mockedGetDetail.mockResolvedValue({
      ...PRODUCT,
      changes: [
        { ...base, id: "h-2", statusChange: { to: "ACTIVE", previousSoldAt: soldAt } },
        { ...base, id: "h-1", statusChange: { to: "SOLD", previousSoldAt: null } },
      ],
    });

    const html = await renderHtml();

    expect(html).toContain(sold);
    expect(html).toContain(relisted);
  });

  it("履歴がなければ、その旨を表示する", async () => {
    mockedGetDetail.mockResolvedValue({ ...PRODUCT, priceChanges: [], changes: [] });

    const html = await renderHtml();

    expect(html).toContain(ja.ProductDetail.priceHistory.empty);
    expect(html).toContain(ja.ProductDetail.history.empty);
  });

  it("英語の画面では、英語の文言で表示する", async () => {
    nav.locale = "en";

    const html = await renderHtml();

    expect(html).toContain(en.ProductDetail.priceHistory.title);
    expect(html).toContain(en.ProductDetail.history.actions.UPDATE);
    expect(html).toContain(en.ProductStatus.ACTIVE);
  });
});
