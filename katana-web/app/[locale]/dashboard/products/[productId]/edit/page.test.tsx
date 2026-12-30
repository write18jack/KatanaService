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
  class NotFoundSignal extends Error {}
  return { RedirectSignal, NotFoundSignal, locale: "ja" as "ja" | "en" };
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
vi.mock("@/lib/products/edit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/products/edit")>();
  return { ...actual, getOwnProductForEdit: vi.fn() };
});
// 本物の Prisma クライアントを読み込まない
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/dashboard/marketFilterMasters", () => ({ getMarketFilterMasters: vi.fn() }));
// フォームが呼ぶ Server Action（DB に触れる）を置き換える。そのものは updateProduct.test.ts で検証する
vi.mock("@/actions/products/createProduct", () => ({ createProduct: vi.fn() }));
vi.mock("@/actions/products/updateProduct", () => ({ updateProduct: vi.fn() }));

import { updateProduct } from "@/actions/products/updateProduct";
import { getAuthContext } from "@/lib/auth/context";
import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import { getOwnProductForEdit, type OwnProductForEdit } from "@/lib/products/edit";
import EditProductPage from "./page";

const mockedAuthContext = vi.mocked(getAuthContext);
const mockedMasters = vi.mocked(getMarketFilterMasters);
const mockedGetProduct = vi.mocked(getOwnProductForEdit);

const PRODUCT: OwnProductForEdit = {
  id: "product-1",
  productCode: "A-001",
  title: "無銘 古備前",
  status: "ACTIVE",
  deletedAt: null,
  price: 1500000,
  bladeLength: "70.5",
  curvature: "0",
  updatedAt: new Date("2026-12-02T00:00:00.123Z"),
  masters: {
    categoryId: { id: "category-1", name: "刀" },
    swordEraId: { id: "era-1", name: "古刀" },
    makerId: null, appraiserId: null, gradeId: null, rankId: null, periodId: null, provinceId: null,
  },
};

function render(productId = PRODUCT.id) {
  return EditProductPage({ params: Promise.resolve({ productId }) });
}

async function renderHtml() {
  const tree = await render();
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

function inputTag(html: string, name: string): string {
  return html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0] ?? "";
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.locale = "ja";
  mockedAuthContext.mockResolvedValue({ ok: true, context: { userId: "user-a", shopId: "shop-a", role: "STORE" } });
  mockedGetProduct.mockResolvedValue(PRODUCT);
  mockedMasters.mockResolvedValue({
    categoryId: [], swordEraId: [], gradeId: [], rankId: [], periodId: [], provinceId: [], makerId: [], appraiserId: [],
  });
});

describe("商品の編集の画面（/dashboard/products/[productId]/edit）", () => {
  it.each([
    ["UNAUTHENTICATED", "/login"],
    ["SHOP_INACTIVE", "/access-suspended"],
    ["SESSION_REVOKED", "/session-ended"],
  ] as const)("認可に失敗（%s）したら %s へ移り、商品を読まない", async (reason, href) => {
    mockedAuthContext.mockResolvedValue({ ok: false, reason });

    await expect(render()).rejects.toMatchObject({ href, locale: "ja" });
    expect(mockedGetProduct).not.toHaveBeenCalled();
  });

  it("DB 由来の店舗で読み、なければ（他店の商品を含む）見つからないページにする", async () => {
    mockedGetProduct.mockResolvedValue(null);

    await expect(render("product-of-shop-b")).rejects.toBeInstanceOf(nav.NotFoundSignal);
    expect(mockedGetProduct).toHaveBeenCalledWith("shop-a", "product-of-shop-b");
  });

  it("販売済みの商品なら、フォームを出さずに詳細画面へ移る", async () => {
    mockedGetProduct.mockResolvedValue({ ...PRODUCT, status: "SOLD" });

    await expect(render()).rejects.toMatchObject({ href: "/dashboard/products/product-1", locale: "ja" });
  });

  it("非表示の商品なら、フォームを出さずに詳細画面へ移る", async () => {
    mockedGetProduct.mockResolvedValue({ ...PRODUCT, deletedAt: new Date() });

    await expect(render()).rejects.toMatchObject({ href: "/dashboard/products/product-1", locale: "ja" });
  });

  it("今の値が入ったフォームを出す。管理番号は変えられない。表示しただけでは保存しない", async () => {
    const html = await renderHtml();

    expect(inputTag(html, "title")).toContain('value="無銘 古備前"');
    expect(inputTag(html, "price")).toContain('value="1500000"');
    expect(inputTag(html, "bladeLength")).toContain('value="70.5"');
    expect(inputTag(html, "curvature")).toContain('value="0"');
    expect(inputTag(html, "productCode")).toContain('value="A-001"');
    expect(inputTag(html, "productCode").toLowerCase()).toContain("readonly");
    expect(inputTag(html, "title").toLowerCase()).not.toContain("readonly");
    expect(html).toContain(ja.ProductForm.productCodeLocked);
    expect(html).toContain(ja.ProductForm.save);
    expect(updateProduct).not.toHaveBeenCalled();
  });

  it("英語の画面では、英語の文言で表示する", async () => {
    nav.locale = "en";

    const html = await renderHtml();

    expect(html).toContain(en.ProductForm.editTitle);
    expect(html).toContain(en.ProductForm.productCodeLocked);
  });
});
