import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: { product: { findMany: vi.fn() }, importJob: { count: vi.fn() } },
}));
vi.mock("./masterCache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./masterCache")>()),
  loadMasterCaches: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { buildImportPlan, getImportPlanKey } from "./importPlan";
import { loadMasterCaches, type MasterCaches } from "./masterCache";
import { getImportPreview } from "./preview";

const none = new Map<string, string>();
const masters: MasterCaches = {
  categories: new Map([["刀", "category-1"]]),
  swordEras: new Map([["古刀", "era-1"]]),
  makers: none,
  appraisers: none,
  grades: none,
  periods: none,
  provinces: none,
  ranks: none,
};

function product(productCode: string, status: "ACTIVE" | "SOLD" = "ACTIVE", deletedAt: Date | null = null) {
  return {
    id: `id-${productCode}`,
    productCode,
    status,
    deletedAt,
    title: "無銘",
    categoryId: "category-1",
    makerId: null,
    appraiserId: null,
    gradeId: null,
    rankId: null,
    periodId: null,
    provinceId: null,
    swordEraId: "era-1",
    price: 1000,
    bladeLength: null,
    curvature: null,
  };
}

function row(productCode: string | null, price = "1000", status: "SUCCESS" | "ERROR" = "SUCCESS", category = "刀") {
  return {
    id: `row-${productCode}`,
    rowNumber: 2,
    productCode,
    status,
    rawData: { product_code: productCode ?? "", name: "無銘", category, sword_era: "古刀", price },
  };
}

const PRODUCTS = [product("GONE"), product("HIDDEN", "ACTIVE", new Date()), product("RELIST", "SOLD"), product("SAME"), product("UPDATE")];
const job = {
  id: "job-1",
  createdAt: new Date("2026-12-30T00:00:00Z"),
  rows: [row("NEW"), row("HIDDEN"), row("SAME"), row("UPDATE", "900"), row("RELIST"), row("BAD", "1", "SUCCESS", "廃止")],
};

beforeEach(() => {
  vi.mocked(loadMasterCaches).mockResolvedValue(masters);
  vi.mocked(prisma.product.findMany).mockReset().mockResolvedValue(PRODUCTS as never);
  vi.mocked(prisma.importJob.count).mockReset().mockResolvedValue(0);
});

describe("getImportPreview", () => {
  it("種類ごとの件数と対象を返す", async () => {
    const preview = await getImportPreview("shop-1", job);
    const common = { createCount: 1, updateCount: 1, unchangedCount: 1, invalidCount: 1, activeCount: 3 };
    const relisted = [{ id: "id-RELIST", productCode: "RELIST", title: "無銘" }];
    const hidden = [{ id: "id-HIDDEN", productCode: "HIDDEN", title: "無銘" }];

    expect(preview.FULL).toMatchObject({
      ...common,
      relisted,
      hidden,
      sold: [{ id: "id-GONE", productCode: "GONE", title: "無銘" }],
      isLargeSold: false,
    });
    expect(preview.PARTIAL).toMatchObject({ ...common, relisted, hidden, sold: [], isLargeSold: false });
    expect(preview).toMatchObject({ unreadableRowNumbers: [], hasNewerImport: false });
  });

  it("確定のときに判定し直した値と、同じ planKey を返す", async () => {
    const preview = await getImportPreview("shop-1", job);
    for (const mode of ["FULL", "PARTIAL"] as const) {
      const plan = buildImportPlan({ mode, rows: job.rows, products: PRODUCTS, masters });
      expect(preview[mode].planKey).toBe(getImportPlanKey(plan));
    }
  });

  it("商品も、後から確定した取込も、渡された店舗だけを調べる", async () => {
    vi.mocked(prisma.importJob.count).mockResolvedValue(1);

    expect((await getImportPreview("shop-1", job)).hasNewerImport).toBe(true);
    expect(vi.mocked(prisma.product.findMany).mock.calls[0][0]).toMatchObject({ where: { shopId: "shop-1" } });
    expect(prisma.importJob.count).toHaveBeenCalledWith({
      where: { shopId: "shop-1", id: { not: "job-1" }, status: "COMPLETED", completedAt: { gt: job.createdAt } },
    });
  });

  it("商品コードが読めないエラーの行の行番号を返す", async () => {
    const preview = await getImportPreview("shop-1", { ...job, rows: [row(null, "1", "ERROR")] });
    expect(preview.unreadableRowNumbers).toEqual([2]);
  });
});
