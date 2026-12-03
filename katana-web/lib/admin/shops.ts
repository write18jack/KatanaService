import { prisma } from "@/lib/prisma";

export type AdminShopListItem = {
  id: string;
  name: string;
  isActive: boolean;
  userCount: number;
  createdAt: Date;
};

/**
 * 管理者の画面の、店舗の一覧（新しい順）。無効の店舗も含めて、すべての店舗を返す。
 * 店舗の管理の情報なので、市場分析の画面では使わない。
 * 認可はしないので、呼ぶ前に requireAdminPageContext() などで ADMIN を確かめること。
 * 店舗の数は多くない前提で、ページ分けはしない。
 */
export async function listShopsForAdmin(): Promise<AdminShopListItem[]> {
  const shops = await prisma.shop.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      isActive: true,
      createdAt: true,
      _count: { select: { users: true } },
    },
  });

  return shops.map((shop) => ({
    id: shop.id,
    name: shop.name,
    isActive: shop.isActive,
    userCount: shop._count.users,
    createdAt: shop.createdAt,
  }));
}
