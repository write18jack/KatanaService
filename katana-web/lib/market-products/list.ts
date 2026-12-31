import { Prisma, type ProductStatus } from "@prisma/client";
import { formatJstMonth } from "@/lib/dashboard/format";
import { marketFilterSql } from "@/lib/market-analytics/filters";
import { prisma } from "@/lib/prisma";
import type { MarketProductListParams, MarketProductSort } from "./listParams";

export const MARKET_PRODUCTS_PER_PAGE = 50;

/**
 * 画面に送る値。どの店舗の商品かが分かるもの（店舗・管理番号・人・正確な日時）を足さないこと
 * （docs/PLAN-market-product-search.md の D2）。
 */
export type MarketProductListItem = {
  id: string;
  title: string;
  status: ProductStatus;
  price: number | null;
  category: string;
  swordEra: string;
  maker: string | null;
  grade: string | null;
  bladeLength: number | null;
  /** 掲載の年月（日本時間） */
  listedMonth: string | null;
  isOwn: boolean;
};

export type MarketProductListPage = {
  products: MarketProductListItem[];
  total: number;
  page: number;
  totalPages: number;
};

/**
 * 掲載の順は、日本時間の年月で並べる。1回の取込の商品はすべて同じ listedAt なので、
 * 正確な日時で並べると、同じ店舗の商品が続けて並んでしまう。
 */
const ORDER_BY: Record<MarketProductSort, Prisma.Sql> = {
  listed_desc: Prisma.sql`date_trunc('month', p."listedAt" + INTERVAL '9 hours') DESC NULLS LAST`,
  price_asc: Prisma.sql`p.price ASC NULLS LAST`,
  price_desc: Prisma.sql`p.price DESC NULLS LAST`,
};

const NAME = { select: { name: true } } as const;

/**
 * 市場の商品を、条件に合うものだけ1ページ分読む。ページが範囲を超えていたら、最後のページにする。
 * 非表示の商品と、無効な店舗の商品は出さない。
 * viewerShopId は「自店」の印を付けるためだけに使う。requireDashboardContext() が返す、DB 由来の値を渡すこと。
 */
export async function getMarketProductList(
  viewerShopId: string,
  params: MarketProductListParams,
): Promise<MarketProductListPage> {
  const { filters, q, status, minPrice, maxPrice } = params;
  // 価格のない商品は、価格の範囲を指定したら出ない（NULL との比較は成り立たない）
  const from = Prisma.sql`
    FROM "Product" p
    JOIN "Shop" s ON s.id = p."shopId"
    WHERE s."isActive" = true
      AND p.status = ${status}::"ProductStatus"
      ${marketFilterSql(filters)}
      ${q ? Prisma.sql`AND strpos(lower(p.title), lower(${q})) > 0` : Prisma.empty}
      ${minPrice !== null ? Prisma.sql`AND p.price >= ${minPrice}` : Prisma.empty}
      ${maxPrice !== null ? Prisma.sql`AND p.price <= ${maxPrice}` : Prisma.empty}
  `;

  const [{ total }] = await prisma.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS total ${from}`;
  const totalPages = Math.max(1, Math.ceil(total / MARKET_PRODUCTS_PER_PAGE));
  const page = Math.min(params.page, totalPages);

  // 同じ値の商品は、店舗と関係のない id（乱数）の順にする
  const ids = await prisma.$queryRaw<{ id: string }[]>`
    SELECT p.id ${from}
    ORDER BY ${ORDER_BY[params.sort]}, p.id ASC
    LIMIT ${MARKET_PRODUCTS_PER_PAGE} OFFSET ${(page - 1) * MARKET_PRODUCTS_PER_PAGE}
  `;

  const rows = await prisma.product.findMany({
    // 上の読み取りの後に非表示になった商品や、無効になった店舗の商品も出さない
    where: { id: { in: ids.map(({ id }) => id) }, deletedAt: null, shop: { isActive: true } },
    select: {
      id: true,
      shopId: true,
      title: true,
      status: true,
      price: true,
      category: NAME,
      swordEra: NAME,
      maker: NAME,
      grade: NAME,
      bladeLength: true,
      listedAt: true,
    },
  });
  const rowsById = new Map(rows.map((row) => [row.id, row]));

  return {
    products: ids.flatMap(({ id }) => {
      const row = rowsById.get(id);
      if (!row) return [];
      return {
        id,
        title: row.title,
        status: row.status,
        price: row.price,
        category: row.category.name,
        swordEra: row.swordEra.name,
        maker: row.maker?.name ?? null,
        grade: row.grade?.name ?? null,
        bladeLength: row.bladeLength === null ? null : Number(row.bladeLength),
        listedMonth: formatJstMonth(row.listedAt),
        isOwn: row.shopId === viewerShopId,
      };
    }),
    total,
    page,
    totalPages,
  };
}
