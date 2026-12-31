import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { product: { findUnique: vi.fn() } } }));

import { prisma } from "@/lib/prisma";
import { getMarketProductDetail } from "./detail";

const mockedFindUnique = vi.mocked(prisma.product.findUnique);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("getMarketProductDetail", () => {
  it("非表示の商品と無効な店舗の商品は、DB の条件で除き、存在しない商品と同じ null を返す", async () => {
    mockedFindUnique.mockResolvedValue(null);

    await expect(getMarketProductDetail("shop-a", "p-1")).resolves.toBeNull();
    expect(mockedFindUnique.mock.calls[0][0].where).toEqual({ id: "p-1", deletedAt: null, shop: { isActive: true } });
  });

  it.each([
    ["shop-a", true],
    ["shop-b", false],
  ])("画面に送る項目を固定する。店舗・管理番号・人・正確な日時・履歴を含めない（%s の商品）", async (shopId, isOwn) => {
    mockedFindUnique.mockResolvedValue({
      id: "p-1", shopId, title: "刀 無銘", status: "SOLD", price: null,
      category: { name: "刀" }, swordEra: { name: "新刀" }, maker: { name: "刀匠" }, appraiser: null,
      grade: null, rank: null, period: null, province: { name: "備前" },
      bladeLength: new Prisma.Decimal("70.5"), curvature: null,
      listedAt: new Date("2026-11-30T14:59:59Z"), soldAt: new Date("2026-11-30T15:00:00Z"),
    } as never);

    await expect(getMarketProductDetail("shop-a", "p-1")).resolves.toStrictEqual({
      id: "p-1", title: "刀 無銘", status: "SOLD", price: null,
      category: "刀", swordEra: "新刀", maker: "刀匠", appraiser: null,
      grade: null, rank: null, period: null, province: "備前",
      bladeLength: 70.5, curvature: null, listedMonth: "2026/11", soldMonth: "2026/12", isOwn,
    });
    expect(Object.keys(mockedFindUnique.mock.calls[0][0].select ?? {}).sort()).toEqual([
      "appraiser", "bladeLength", "category", "curvature", "grade", "id", "listedAt", "maker", "period", "price",
      "province", "rank", "shopId", "soldAt", "status", "swordEra", "title",
    ]);
  });
});
