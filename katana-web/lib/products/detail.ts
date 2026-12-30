import type { ProductHistoryAction, ProductStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { readStatusChange, type StatusChange } from "./statusChange";

/** 詳細画面に出す履歴の件数。取込のたびに履歴が増えるので、新しいものだけを読む */
export const PRODUCT_HISTORY_LIMIT = 50;

export type OwnProductDetail = {
  id: string;
  productCode: string;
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
  listedAt: Date | null;
  soldAt: Date | null;
  /** 非表示にした日時。null なら表示中 */
  deletedAt: Date | null;
  updatedAt: Date;
  priceChanges: { id: string; changedAt: Date; oldPrice: number | null; newPrice: number | null }[];
  changes: {
    id: string;
    createdAt: Date;
    action: ProductHistoryAction;
    changedByName: string | null;
    /** 状態の変更（STATUS_CHANGE）のときだけ */
    statusChange: StatusChange | null;
  }[];
};

const NAME = { select: { name: true } } as const;

/**
 * 自店の商品の詳細と、その商品の履歴（新しい順。それぞれ PRODUCT_HISTORY_LIMIT 件まで）。
 * 非表示の商品も返す（表示に戻す操作のため）。
 * 商品がないときも、他店の商品のときも null を返す（他店の商品があることを伝えない）。
 * 認可はしないので、shopId には requireDashboardContext() が返す、DB 由来の値だけを渡すこと。
 */
export async function getOwnProductDetail(shopId: string, productId: string): Promise<OwnProductDetail | null> {
  const product = await prisma.product.findUnique({
    where: { id: productId, shopId },
    select: {
      id: true,
      productCode: true,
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
      deletedAt: true,
      updatedAt: true,
      priceHistories: {
        orderBy: [{ changedAt: "desc" }, { id: "desc" }],
        take: PRODUCT_HISTORY_LIMIT,
        select: { id: true, changedAt: true, oldPrice: true, newPrice: true },
      },
      histories: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PRODUCT_HISTORY_LIMIT,
        select: { id: true, createdAt: true, action: true, oldValue: true, newValue: true, changedBy: NAME },
      },
    },
  });
  if (!product) return null;

  return {
    id: product.id,
    productCode: product.productCode,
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
    listedAt: product.listedAt,
    soldAt: product.soldAt,
    deletedAt: product.deletedAt,
    updatedAt: product.updatedAt,
    priceChanges: product.priceHistories,
    changes: product.histories.map(({ id, createdAt, action, oldValue, newValue, changedBy }) => ({
      id,
      createdAt,
      action,
      changedByName: changedBy?.name ?? null,
      statusChange: action === "STATUS_CHANGE" ? readStatusChange(oldValue, newValue) : null,
    })),
  };
}
