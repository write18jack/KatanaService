import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { product: { findUnique: vi.fn() } } }));

import { prisma } from "@/lib/prisma";
import { getOwnProductDetail, PRODUCT_HISTORY_LIMIT } from "./detail";

const mockedFindUnique = vi.mocked(prisma.product.findUnique);

const ROW = {
  id: "product-1",
  productCode: "A-001",
  title: "無銘",
  status: "ACTIVE",
  price: 1400000,
  category: { name: "刀" },
  swordEra: { name: "古刀" },
  maker: null,
  appraiser: null,
  grade: { name: "重要刀剣" },
  rank: null,
  period: null,
  province: null,
  bladeLength: new Prisma.Decimal("70.50"),
  curvature: null,
  listedAt: new Date("2026-12-01T00:00:00Z"),
  soldAt: null,
  updatedAt: new Date("2026-12-02T00:00:00Z"),
  priceHistories: [{ id: "ph-1", changedAt: new Date("2026-12-02T00:00:00Z"), oldPrice: 1500000, newPrice: 1400000 }],
  histories: [
    { id: "h-2", createdAt: new Date("2026-12-02T00:00:00Z"), action: "UPDATE", changedBy: { name: "店舗 花子" } },
    { id: "h-1", createdAt: new Date("2026-12-01T00:00:00Z"), action: "IMPORT", changedBy: null },
  ],
};

beforeEach(() => {
  mockedFindUnique.mockReset();
});

describe("getOwnProductDetail", () => {
  it("商品のIDと店舗のIDの両方で絞って読む（他店の商品はDBの時点で除く）", async () => {
    mockedFindUnique.mockResolvedValue(null);

    await expect(getOwnProductDetail("shop-a", "product-1")).resolves.toBeNull();

    expect(mockedFindUnique).toHaveBeenCalledTimes(1);
    expect(mockedFindUnique.mock.calls[0][0].where).toEqual({ id: "product-1", shopId: "shop-a" });
  });

  it("履歴は新しい順に、件数を限って読み、操作した人は名前だけを読む", async () => {
    mockedFindUnique.mockResolvedValue(null);
    await getOwnProductDetail("shop-a", "product-1");

    const select = mockedFindUnique.mock.calls[0][0].select as Record<string, unknown>;
    expect(select.priceHistories).toMatchObject({ orderBy: [{ changedAt: "desc" }, { id: "desc" }], take: PRODUCT_HISTORY_LIMIT });
    expect(select.histories).toMatchObject({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PRODUCT_HISTORY_LIMIT,
      select: { changedBy: { select: { name: true } } },
    });
  });

  it("マスタは名前に、Decimal は数値にして返す", async () => {
    mockedFindUnique.mockResolvedValue(ROW as never);

    const detail = await getOwnProductDetail("shop-a", "product-1");

    expect(detail).toMatchObject({ category: "刀", swordEra: "古刀", grade: "重要刀剣", maker: null, bladeLength: 70.5, curvature: null });
    expect(detail?.priceChanges).toEqual(ROW.priceHistories);
    expect(detail?.changes.map((c) => [c.action, c.changedByName])).toEqual([
      ["UPDATE", "店舗 花子"],
      ["IMPORT", null],
    ]);
  });

  it("状態の変更の履歴だけ、変更後の状態と前の販売日時を返す", async () => {
    const soldAt = "2026-12-20T01:02:03.000Z";
    const values = { oldValue: { status: "SOLD", soldAt }, newValue: { status: "ACTIVE", soldAt: null } };
    mockedFindUnique.mockResolvedValue({
      ...ROW,
      histories: [
        { ...ROW.histories[0], action: "STATUS_CHANGE", ...values },
        { ...ROW.histories[1], ...values },
      ],
    } as never);

    const detail = await getOwnProductDetail("shop-a", "product-1");

    expect(detail?.changes.map((c) => c.statusChange)).toEqual([{ to: "ACTIVE", previousSoldAt: new Date(soldAt) }, null]);
  });

  it("DB の例外は、そのまま伝える", async () => {
    mockedFindUnique.mockRejectedValue(new Error("db down"));

    await expect(getOwnProductDetail("shop-a", "product-1")).rejects.toThrow("db down");
  });
});
