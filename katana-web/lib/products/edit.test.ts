import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { product: { findUnique: vi.fn() } } }));

import { prisma } from "@/lib/prisma";
import type { MarketFilterMasterOptions } from "@/lib/dashboard/marketFilters";
import { getOwnProductForEdit, withCurrentMasters } from "./edit";

const mockedFindUnique = vi.mocked(prisma.product.findUnique);
const KATANA = { id: "category-1", name: "刀" };
const KOTO = { id: "era-1", name: "古刀" };
const OLD_MAKER = { id: "maker-old", name: "無効になった刀匠" };

const ROW = {
  id: "product-1", productCode: "A-001", title: "無銘", status: "ACTIVE", price: null,
  bladeLength: new Prisma.Decimal("70.50"), curvature: new Prisma.Decimal("0"), updatedAt: new Date("2026-12-02T00:00:00.123Z"),
  category: KATANA, swordEra: KOTO, maker: OLD_MAKER, appraiser: null, grade: null, rank: null, period: null, province: null,
};

beforeEach(() => {
  mockedFindUnique.mockReset();
});

describe("getOwnProductForEdit", () => {
  it("商品のIDと店舗のIDの両方で絞って読み、なければ null を返す", async () => {
    mockedFindUnique.mockResolvedValue(null);

    await expect(getOwnProductForEdit("shop-a", "product-1")).resolves.toBeNull();
    expect(mockedFindUnique.mock.calls[0][0].where).toEqual({ id: "product-1", shopId: "shop-a" });
  });

  it("長さは入力欄に出す文字にし、0 と未設定を区別する", async () => {
    mockedFindUnique.mockResolvedValue(ROW as never);

    await expect(getOwnProductForEdit("shop-a", "product-1")).resolves.toMatchObject({
      bladeLength: "70.5",
      curvature: "0",
      price: null,
      masters: { categoryId: KATANA, makerId: OLD_MAKER, gradeId: null },
    });
  });
});

describe("withCurrentMasters", () => {
  it("今の値が有効な選択肢になければ加え、あれば重ねない。元の選択肢は変えない", async () => {
    mockedFindUnique.mockResolvedValue(ROW as never);
    const product = await getOwnProductForEdit("shop-a", "product-1");
    const options: MarketFilterMasterOptions = {
      categoryId: [KATANA], swordEraId: [KOTO], makerId: [{ id: "maker-1", name: "正宗" }],
      gradeId: [], rankId: [], periodId: [], provinceId: [], appraiserId: [],
    };

    const result = withCurrentMasters(options, product!.masters);

    expect(result.categoryId).toEqual([KATANA]);
    expect(result.makerId.map((option) => option.id)).toEqual(["maker-1", "maker-old"]);
    expect(result.gradeId).toEqual([]);
    expect(options.makerId).toHaveLength(1);
  });
});
