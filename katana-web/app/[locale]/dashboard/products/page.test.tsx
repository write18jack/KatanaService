import { isValidElement, type ReactElement, type ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  return { RedirectSignal };
});

vi.mock("next-intl/server", () => ({
  getLocale: async () => "ja",
  getTranslations: async () => (key: string, values?: Record<string, unknown>) => (values ? `${key}:${JSON.stringify(values)}` : key),
}));

vi.mock("@/lib/dashboard/marketFilterMasters", () => ({
  getMarketFilterMasters: async () => ({
    categoryId: [{ id: "category-1", name: "刀" }],
    swordEraId: [{ id: "era-1", name: "古刀" }],
  }),
}));

vi.mock("@/i18n/navigation", () => ({
  redirect: vi.fn(({ href, locale }: { href: string; locale: string }) => {
    throw new nav.RedirectSignal(href, locale);
  }),
  useRouter: () => ({ push: vi.fn() }),
  Link: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

// 「販売済みにする」のダイアログが使う
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/actions/products/markSold", () => ({ markProductAsSold: vi.fn() }));

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

// 認可はDB由来のコンテキストで行う。多くのテストは結果をモックし、一部は実際のヘルパーを通す
vi.mock("@/lib/auth/context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/context")>();
  return { ...actual, getAuthContext: vi.fn() };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    product: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() },
  },
}));

import type { UserRole } from "@prisma/client";
import { auth } from "@/auth";
import { redirect } from "@/i18n/navigation";
import { getAuthContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";
import {
  PASSWORD_HASH_A,
  PRODUCT_A,
  PRODUCT_B,
  SESSION_A,
  SESSION_B,
  SHOP_A,
  SHOP_B,
  TEST_AUTH_SECRET,
  USER_A,
  withPasswordFingerprint,
} from "@/lib/testing/tenantFixtures";
import EmptyState from "./_components/EmptyState";
import { ProductListControls } from "./_components/ProductListControls";
import ProductPagination from "./_components/ProductPagination";
import ProductTable from "./_components/ProductTable";
import ProductsPage from "./page";

type AuthMock = (...args: never[]) => Promise<unknown>;
const mockedAuth = auth as unknown as ReturnType<typeof vi.fn<AuthMock>>;
const mockedFindMany = vi.mocked(prisma.product.findMany);
const mockedCount = vi.mocked(prisma.product.count);
const mockedAuthContext = vi.mocked(getAuthContext);
const mockedUserFindUnique = vi.mocked(prisma.user.findUnique);
const actualAuthContext = await vi.importActual<typeof import("@/lib/auth/context")>("@/lib/auth/context");

type SessionLike = { user: { id: string; shopId: string; role: string } };

/** DB照合に成功した認可コンテキスト（DB上の値がセッションと一致している場合） */
function signInAs(session: SessionLike) {
  mockedAuthContext.mockResolvedValue({
    ok: true,
    context: { userId: session.user.id, shopId: session.user.shopId, role: session.user.role as UserRole },
  });
}

function denyAuth(reason: "UNAUTHENTICATED" | "USER_NOT_FOUND" | "SHOP_INACTIVE") {
  mockedAuthContext.mockResolvedValue({ ok: false, reason });
}

/**
 * 実際の認可ヘルパーを通す（auth() が返すJWTと、DB上のUserだけをモックする）。
 * パスワードを変えていないセッションにする：JWT に PASSWORD_HASH_A から作った値を入れ、DB の User の password は
 * dbUser に指定がなければ PASSWORD_HASH_A にする（違う値を指定すると、ログインの後にパスワードが変わった状態）。
 */
function useRealAuthContext(jwt: typeof SESSION_A, dbUser: Record<string, unknown> | null) {
  vi.stubEnv("AUTH_SECRET", TEST_AUTH_SECRET);
  mockedAuthContext.mockImplementation(actualAuthContext.getAuthContext);
  mockedAuth.mockResolvedValue(withPasswordFingerprint(jwt, PASSWORD_HASH_A));
  mockedUserFindUnique.mockResolvedValue((dbUser && { password: PASSWORD_HASH_A, ...dbUser }) as never);
}

/** ページが redirect() した遷移先（/{locale}{href}） */
async function redirectTarget(render: Promise<unknown>) {
  const error = await render.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(nav.RedirectSignal);
  const signal = error as InstanceType<typeof nav.RedirectSignal>;
  return `/${signal.locale}${signal.href}`;
}

/** 簡易DB: where.shopId に一致する商品だけを返す（条件が無ければ全件＝漏洩を検出できる） */
const ALL_PRODUCTS = [
  { ...PRODUCT_A, title: "アボガド店の刀", price: 1000000, status: "ACTIVE" },
  { ...PRODUCT_B, title: "日光浴の刀", price: 2000000, status: "ACTIVE" },
];

function findElement(node: ReactNode, type: unknown): ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, type);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<Record<string, unknown>>(node)) return null;
  if (node.type === type) return node;
  return findElement(node.props.children as ReactNode, type);
}

async function renderTree(searchParams: Record<string, string> = {}) {
  return (await ProductsPage({ searchParams: Promise.resolve(searchParams) })) as ReactNode;
}

async function renderedProducts(searchParams?: Record<string, string>) {
  const tree = await renderTree(searchParams);
  const table = findElement(tree, ProductTable);
  return table ? (table.props.products as Array<Record<string, unknown>>) : null;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedAuth.mockReset();
  mockedAuthContext.mockReset();
  mockedUserFindUnique.mockReset();
  mockedCount.mockImplementation((async (args: { where?: { shopId?: string } }) =>
    ALL_PRODUCTS.filter((p) => !args?.where?.shopId || p.shopId === args.where.shopId).length) as never);
  mockedFindMany.mockImplementation((async (args: { where?: { shopId?: string } }) =>
    ALL_PRODUCTS.filter((p) => !args?.where?.shopId || p.shopId === args.where.shopId).map(
      ({ id, productCode, title, price, status }) => ({ id, productCode, title, price, status, deletedAt: null }),
    )) as never);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("商品一覧ページ: 店舗間の認可", () => {
  it.each([
    ["店舗A", SESSION_A, SHOP_A.id, PRODUCT_A.id, PRODUCT_B.id],
    ["店舗B", SESSION_B, SHOP_B.id, PRODUCT_B.id, PRODUCT_A.id],
  ])("%sでログインすると自店の商品だけが渡り、他店の商品は含まれない", async (_label, session, shopId, ownId, otherId) => {
    signInAs(session);

    const products = await renderedProducts();

    expect(mockedFindMany).toHaveBeenCalledTimes(1);
    expect(mockedFindMany.mock.calls[0][0]).toMatchObject({ where: { shopId } });
    expect(products?.map((p) => p.id)).toEqual([ownId]);
    expect(JSON.stringify(products)).not.toContain(otherId);
  });

  it("クライアントへ渡す項目は表示に必要なものだけで、shopIdを含まない", async () => {
    signInAs(SESSION_A);

    const products = await renderedProducts();

    expect(Object.keys(products![0]).sort()).toEqual(["id", "isHidden", "price", "productCode", "status", "title"]);
    const select = (mockedFindMany.mock.calls[0][0] as { select: Record<string, boolean> }).select;
    expect(select).not.toHaveProperty("shopId");
  });

  it("URLやpropsでshopIdを指定しても取得対象は変わらない", async () => {
    signInAs(SESSION_A);

    const products = await renderedProducts({ shopId: SHOP_B.id });

    expect(mockedCount.mock.calls[0][0]).toMatchObject({ where: { shopId: SHOP_A.id } });
    expect(mockedFindMany.mock.calls[0][0]).toMatchObject({ where: { shopId: SHOP_A.id } });
    expect(products?.map((p) => p.id)).toEqual([PRODUCT_A.id]);
  });

  it("未ログインでは商品を取得せず、一覧を表示せずにログイン画面へ遷移する", async () => {
    denyAuth("UNAUTHENTICATED");

    await expect(redirectTarget(renderedProducts())).resolves.toBe("/ja/login");

    expect(mockedFindMany).not.toHaveBeenCalled();
  });

  it.each([
    ["無効店舗", "SHOP_INACTIVE"],
    ["削除済みユーザー", "USER_NOT_FOUND"],
  ] as const)("%sは商品を取得せず、一覧を表示せずにアクセス停止画面へ遷移する", async (_label, reason) => {
    denyAuth(reason);

    await expect(redirectTarget(renderedProducts())).resolves.toBe("/ja/access-suspended");

    expect(mockedFindMany).not.toHaveBeenCalled();
  });
});

describe("商品一覧ページ: DB由来の認可（F-01-D）", () => {
  it("DB上の所属が店舗Bなら、JWTの店舗Aではなく店舗Bの商品を表示する", async () => {
    mockedAuthContext.mockResolvedValue({ ok: true, context: { userId: USER_A.id, shopId: SHOP_B.id, role: "STORE" } });

    const products = await renderedProducts();

    expect(mockedFindMany.mock.calls[0][0]).toMatchObject({ where: { shopId: SHOP_B.id } });
    expect(products?.map((p) => p.id)).toEqual([PRODUCT_B.id]);
  });

  it("実際の認可ヘルパー経由: JWTは店舗A・ADMIN、DBは店舗B・STOREなら店舗Bの商品だけを表示する", async () => {
    useRealAuthContext(SESSION_A, { id: USER_A.id, shopId: SHOP_B.id, role: "STORE", shop: { isActive: true } });

    const products = await renderedProducts();

    expect(mockedUserFindUnique.mock.calls[0][0]).toMatchObject({ where: { id: USER_A.id } });
    expect(mockedFindMany.mock.calls[0][0]).toMatchObject({ where: { shopId: SHOP_B.id } });
    expect(products?.map((p) => p.id)).toEqual([PRODUCT_B.id]);
    expect(JSON.stringify(mockedFindMany.mock.calls)).not.toContain(SHOP_A.id);
  });

  it.each([
    ["店舗が無効", { id: USER_A.id, shopId: SHOP_A.id, role: "ADMIN", shop: { isActive: false } }],
    ["ユーザーが削除済み", null],
  ])("実際の認可ヘルパー経由: DB上で%sなら、JWTが有効でも商品を取得せずアクセス停止画面へ遷移する", async (_label, dbUser) => {
    useRealAuthContext(SESSION_A, dbUser);

    await expect(redirectTarget(renderedProducts())).resolves.toBe("/ja/access-suspended");

    expect(mockedFindMany).not.toHaveBeenCalled();
  });

  it("実際の認可ヘルパー経由: ログインの後にDB上のパスワードが変わっていれば、商品を取得せず、ログインし直してもらう画面へ遷移する", async () => {
    useRealAuthContext(SESSION_A, { id: USER_A.id, shopId: SHOP_A.id, role: "ADMIN", password: "hash:changed", shop: { isActive: true } });

    await expect(redirectTarget(renderedProducts())).resolves.toBe("/ja/session-ended");

    expect(mockedFindMany).not.toHaveBeenCalled();
  });

  it("認可の確認（DB障害など）が例外なら、商品を取得せず、停止画面にも誘導しない", async () => {
    mockedAuthContext.mockRejectedValue(new Error("db down"));

    await expect(renderedProducts()).rejects.toThrow("db down");

    expect(mockedFindMany).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("商品一覧ページ: 検索", () => {
  it("URL の条件を検証して取得に使い、絞り込みとページ送りの部品へ渡す", async () => {
    signInAs(SESSION_A);
    mockedCount.mockResolvedValue(120);

    const tree = await renderTree({ q: "刀", status: "SOLD", categoryId: "category-1", swordEraId: "unknown", page: "2" });

    expect(mockedFindMany.mock.calls[0][0]).toMatchObject({
      where: { shopId: SHOP_A.id, status: "SOLD", categoryId: "category-1" },
      skip: 50,
    });
    expect((mockedFindMany.mock.calls[0][0] as { where: object }).where).not.toHaveProperty("swordEraId");
    expect(findElement(tree, ProductListControls)?.props.params).toMatchObject({ q: "刀", status: "SOLD", swordEraId: null });
    expect(findElement(tree, ProductPagination)?.props).toMatchObject({ page: 2, totalPages: 3 });
  });

  it("商品が1件もなければ登録の案内を、条件に合う商品がないだけなら検索の部品を残して表示する", async () => {
    signInAs(SESSION_A);
    mockedCount.mockResolvedValue(0);
    mockedFindMany.mockResolvedValue([]);

    const empty = await renderTree();
    expect(findElement(empty, EmptyState)).not.toBeNull();
    expect(findElement(empty, ProductListControls)).toBeNull();

    const noMatch = await renderTree({ q: "ない商品" });
    expect(findElement(noMatch, EmptyState)).toBeNull();
    expect(findElement(noMatch, ProductListControls)).not.toBeNull();
    expect(findElement(noMatch, ProductTable)).toBeNull();
  });

  it("非表示の商品だけがある店舗では、登録の案内に、非表示の商品を見るリンクを出す", async () => {
    signInAs(SESSION_A);
    mockedFindMany.mockResolvedValue([]);
    mockedCount.mockImplementation((async (args: { where: { deletedAt: unknown } }) => (args.where.deletedAt === null ? 0 : 1)) as never);

    const emptyState = findElement(await renderTree(), EmptyState);
    expect(emptyState?.props).toEqual({ hasHidden: true });
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="ja" messages={ja}>
        {emptyState}
      </NextIntlClientProvider>,
    );
    expect(html).toContain('href="/dashboard/products?status=HIDDEN"');
  });

  it.each([
    ["ja", ja],
    ["en", en],
  ] as const)("%s の文言で、条件・表・ページ送りを描く（文言の不足は例外になる）", async (locale, messages) => {
    signInAs(SESSION_A);
    mockedCount.mockResolvedValue(120);
    mockedFindMany.mockResolvedValue([
      { id: "p-1", productCode: "A-001", title: "無銘", price: null, status: "ACTIVE", deletedAt: null },
      { id: "p-2", productCode: "A-002", title: "正宗", price: 1000000, status: "SOLD", deletedAt: null },
      { id: "p-3", productCode: "A-003", title: "重複", price: 1000000, status: "ACTIVE", deletedAt: new Date() },
    ] as never);

    const html = renderToStaticMarkup(
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone="Asia/Tokyo"
        onError={(error) => {
          throw error;
        }}
      >
        {await renderTree({ q: "無銘", status: "SOLD", page: "2" })}
      </NextIntlClientProvider>,
    );

    expect(html).toMatch(/<input[^>]*name="q"[^>]*value="無銘"/);
    expect(html).toContain(messages.Products.controls.reset);
    expect(html).toContain(messages.Products.columns.title);
    // 前後のページへのリンクは、条件を引き継ぐ
    const query = `q=${encodeURIComponent("無銘")}&amp;status=SOLD`;
    expect(html).toContain(`href="/dashboard/products?${query}"`);
    expect(html).toContain(`href="/dashboard/products?${query}&amp;page=3"`);
    // 編集は、販売中の商品にだけ出す
    expect(html).toContain('href="/dashboard/products/p-1/edit"');
    expect(html).toContain('href="/dashboard/products/p-2"');
    expect(html).not.toContain('href="/dashboard/products/p-2/edit"');
    // 非表示の商品は、元の状態と「非表示」を並べて出し、編集は出さない
    expect(html).toContain(messages.ProductStatus.HIDDEN);
    expect(html).toContain('href="/dashboard/products/p-3"');
    expect(html).not.toContain('href="/dashboard/products/p-3/edit"');
  });
});
