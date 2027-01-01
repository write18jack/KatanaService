import type { ProductStatus } from "@prisma/client";
import { formatJstMonth } from "@/lib/dashboard/format";
import { prisma } from "@/lib/prisma";

/**
 * 画面に送る値。どの店舗の商品かが分かるもの（店舗・管理番号・人・正確な日時）と、価格の履歴を足さないこと
 * （docs/PLAN-market-product-search.md の D2・D6）。
 */
export type MarketProductDetail = {
  id: string;
  title: string;
  status: ProductStatus;
  price: number | null;
  category: string;
  swordEra: string;
  maker: string | null;
  appraiser: string | null;
  grade: string | null;
  rank: string | null;
  period: string | null;
  province: string | null;
  bladeLength: number | null;
  curvature: number | null;
  /** 掲載・販売の年月（日本時間） */
  listedMonth: string | null;
  soldMonth: string | null;
  isOwn: boolean;
};

const NAME = { select: { name: true } } as const;

/**
 * 市場の商品の詳細。
 * 存在しない商品・非表示の商品・無効な店舗の商品は、どれも null を返す（違いを伝えない）。
 * viewerShopId は「自店」の印を付けるためだけに使う。requireDashboardContext() が返す、DB 由来の値を渡すこと。
 */
export async function getMarketProductDetail(
  viewerShopId: string,
  productId: string,
): Promise<MarketProductDetail | null> {
  const product = await prisma.product.findUnique({
    where: { id: productId, deletedAt: null, shop: { isActive: true } },
    select: {
      id: true,
      shopId: true,
      title: true,
      status: true,
      price: true,
      category: NAME,
      swordEra: NAME,
      maker: NAME,
      appraiser: NAME,
      grade: NAME,
      rank: NAME,
      period: NAME,
      province: NAME,
      bladeLength: true,
      curvature: true,
      listedAt: true,
      soldAt: true,
    },
  });
  if (!product) return null;

  return {
    id: product.id,
    title: product.title,
    status: product.status,
    price: product.price,
    category: product.category.name,
    swordEra: product.swordEra.name,
    maker: product.maker?.name ?? null,
    appraiser: product.appraiser?.name ?? null,
    grade: product.grade?.name ?? null,
    rank: product.rank?.name ?? null,
    period: product.period?.name ?? null,
    province: product.province?.name ?? null,
    bladeLength: product.bladeLength === null ? null : Number(product.bladeLength),
    curvature: product.curvature === null ? null : Number(product.curvature),
    listedMonth: formatJstMonth(product.listedAt),
    soldMonth: formatJstMonth(product.soldAt),
    isOwn: product.shopId === viewerShopId,
  };
}
