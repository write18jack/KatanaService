import type { UserRole } from "@prisma/client";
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

export type AdminShopUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
};

export type AdminShopDetail = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  isActive: boolean;
  createdAt: Date;
  users: AdminShopUser[];
};

/**
 * 管理者の画面の、店舗の詳細と、その店舗のユーザーの一覧（作った順）。店舗がなければ null。
 * パスワードのハッシュは読まない。
 * 認可はしないので、呼ぶ前に requireAdminPageContext() などで ADMIN を確かめること。
 */
export async function getShopDetailForAdmin(shopId: string): Promise<AdminShopDetail | null> {
  return prisma.shop.findUnique({
    where: { id: shopId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      address: true,
      isActive: true,
      createdAt: true,
      users: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, name: true, email: true, role: true, createdAt: true },
      },
    },
  });
}
