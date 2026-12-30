import type { Prisma, ProductStatus } from "@prisma/client";

/**
 * 商品の状態が変わったときに ProductHistory（STATUS_CHANGE）へ記録する値。
 * 販売中に戻すと Product.soldAt は消えるので、前の販売日時は、この履歴にだけ残る。
 * 取込で変わったときは、どの取込かを importJobId に残す。
 */
export function toSoldHistory(soldAt: Date, importJobId?: string) {
  return {
    oldValue: { status: "ACTIVE" },
    newValue: { status: "SOLD", soldAt: soldAt.toISOString(), ...(importJobId && { importJobId }) },
  };
}

export function toRelistedHistory(previousSoldAt: Date | null, importJobId?: string) {
  return {
    oldValue: { status: "SOLD", soldAt: previousSoldAt?.toISOString() ?? null },
    newValue: { status: "ACTIVE", soldAt: null, ...(importJobId && { importJobId }) },
  };
}

export type StatusChange = { to: ProductStatus; previousSoldAt: Date | null };

function readField(value: Prisma.JsonValue, key: string): unknown {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value[key] : undefined;
}

/** 履歴に残した値から、変更後の状態と前の販売日時を読む。読めない形なら null（画面では操作の名前だけを出す） */
export function readStatusChange(oldValue: Prisma.JsonValue, newValue: Prisma.JsonValue): StatusChange | null {
  const to = readField(newValue, "status");
  if (to !== "ACTIVE" && to !== "SOLD") return null;

  const soldAt = readField(oldValue, "soldAt");
  const previousSoldAt = typeof soldAt === "string" ? new Date(soldAt) : null;
  return { to, previousSoldAt: previousSoldAt && !Number.isNaN(previousSoldAt.getTime()) ? previousSoldAt : null };
}
