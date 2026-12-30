import type { ProductStatus } from "@prisma/client";
import { MARKET_FILTER_FIELDS, type MarketFilterKey, type MarketFilterMasterOptions, type MasterOption } from "@/lib/dashboard/marketFilters";
import { prisma } from "@/lib/prisma";

export type OwnProductForEdit = {
  id: string;
  productCode: string;
  title: string;
  status: ProductStatus;
  /** 非表示にした日時。非表示の商品は編集できない */
  deletedAt: Date | null;
  price: number | null;
  bladeLength: string | null;
  curvature: string | null;
  updatedAt: Date;
  /** 今のマスタの値（無効になったマスタも含む） */
  masters: Record<MarketFilterKey, MasterOption | null>;
};

const OPTION = { select: { id: true, name: true } } as const;

/**
 * 編集のフォームに出す、自店の商品の今の値。商品がないときも、他店の商品のときも null を返す。
 * 認可はしないので、shopId には requireDashboardContext() が返す、DB 由来の値だけを渡すこと。
 */
export async function getOwnProductForEdit(shopId: string, productId: string): Promise<OwnProductForEdit | null> {
  const product = await prisma.product.findUnique({
    where: { id: productId, shopId },
    select: {
      id: true,
      productCode: true,
      title: true,
      status: true,
      deletedAt: true,
      price: true,
      bladeLength: true,
      curvature: true,
      updatedAt: true,
      category: OPTION,
      swordEra: OPTION,
      maker: OPTION,
      appraiser: OPTION,
      grade: OPTION,
      rank: OPTION,
      period: OPTION,
      province: OPTION,
    },
  });
  if (!product) return null;

  return {
    id: product.id,
    productCode: product.productCode,
    title: product.title,
    status: product.status,
    deletedAt: product.deletedAt,
    price: product.price,
    bladeLength: product.bladeLength?.toString() ?? null,
    curvature: product.curvature?.toString() ?? null,
    updatedAt: product.updatedAt,
    masters: {
      categoryId: product.category,
      swordEraId: product.swordEra,
      makerId: product.maker,
      appraiserId: product.appraiser,
      gradeId: product.grade,
      rankId: product.rank,
      periodId: product.period,
      provinceId: product.province,
    },
  };
}

/** 選択肢に、商品の今の値を加える。今の値が無効なマスタでも、そのまま保存できるようにするため */
export function withCurrentMasters(
  options: MarketFilterMasterOptions,
  current: OwnProductForEdit["masters"],
): MarketFilterMasterOptions {
  const result = { ...options };
  for (const { key } of MARKET_FILTER_FIELDS) {
    const value = current[key];
    if (value && !options[key].some((option) => option.id === value.id)) {
      result[key] = [...options[key], value];
    }
  }
  return result;
}
