import type { Prisma, ProductStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ProductListParams, ProductSort } from "./listParams";

export const PRODUCTS_PER_PAGE = 50;

export type ProductListItem = {
  id: string;
  productCode: string;
  title: string;
  price: number | null;
  status: ProductStatus;
  isHidden: boolean;
};

export type ProductListPage = { products: ProductListItem[]; total: number; page: number; totalPages: number };

/** 価格のない商品は、どちらの順でも最後に置く */
const ORDER_BY: Record<ProductSort, Prisma.ProductOrderByWithRelationInput> = {
  created_desc: { createdAt: "desc" },
  created_asc: { createdAt: "asc" },
  price_desc: { price: { sort: "desc", nulls: "last" } },
  price_asc: { price: { sort: "asc", nulls: "last" } },
  title_asc: { title: "asc" },
  title_desc: { title: "desc" },
};

/**
 * 自店の商品の一覧を、条件に合うものだけ1ページ分読む。ページが範囲を超えていたら、最後のページにする。
 * 非表示の商品は、状態に HIDDEN を選んだときだけ出す。
 * 認可はしないので、shopId には requireDashboardContext() が返す、DB 由来の値だけを渡すこと。
 */
export async function getOwnProductList(shopId: string, params: ProductListParams): Promise<ProductListPage> {
  const where: Prisma.ProductWhereInput = {
    shopId,
    ...(params.status === "HIDDEN"
      ? { deletedAt: { not: null } }
      : { deletedAt: null, ...(params.status && { status: params.status }) }),
    ...(params.categoryId && { categoryId: params.categoryId }),
    ...(params.swordEraId && { swordEraId: params.swordEraId }),
    ...(params.q && {
      OR: [
        { productCode: { contains: params.q, mode: "insensitive" } },
        { title: { contains: params.q, mode: "insensitive" } },
      ],
    }),
  };

  const total = await prisma.product.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / PRODUCTS_PER_PAGE));
  const page = Math.min(params.page, totalPages);

  const products = await prisma.product.findMany({
    where,
    // 同じ値の商品の順が、ページをまたいで入れ替わらないように、最後に id で決める
    orderBy: [ORDER_BY[params.sort], { id: "asc" }],
    skip: (page - 1) * PRODUCTS_PER_PAGE,
    take: PRODUCTS_PER_PAGE,
    select: { id: true, productCode: true, title: true, price: true, status: true, deletedAt: true },
  });

  return {
    products: products.map(({ deletedAt, ...product }) => ({ ...product, isHidden: deletedAt !== null })),
    total,
    page,
    totalPages,
  };
}

/** 自店に非表示の商品があるか。shopId の決まりは getOwnProductList と同じ */
export async function hasHiddenProducts(shopId: string): Promise<boolean> {
  return (await prisma.product.count({ where: { shopId, deletedAt: { not: null } }, take: 1 })) > 0;
}
