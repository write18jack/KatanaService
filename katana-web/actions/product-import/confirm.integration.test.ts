import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** confirmImport を、店舗と商品の行をロックした後・何かを書く前の時点で止めるための仕掛け（1回だけ効く） */
const barrier = vi.hoisted(() => ({ next: null as null | (() => Promise<void>) }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// 認可の照合は lib/auth/context.test.ts で確かめる。ここでは、テスト用の店舗のユーザーとして扱う
vi.mock("@/lib/auth/context", () => ({ getAuthContext: vi.fn() }));
// 判定は本物の関数で行う。「全在庫」の確定はロックの後にこれを呼ぶので、ここで止める
vi.mock("@/lib/product-import/newerImport", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/product-import/newerImport")>();
  return {
    hasNewerCompletedImport: async (...args: Parameters<typeof actual.hasNewerCompletedImport>) => {
      const hold = barrier.next;
      barrier.next = null;
      if (hold) await hold();
      return actual.hasNewerCompletedImport(...args);
    },
  };
});

import type { ImportMode, Prisma } from "@prisma/client";
import { createProduct } from "@/actions/products/createProduct";
import { markProductAsSold } from "@/actions/products/markSold";
import { hideProduct, restoreProduct } from "@/actions/products/productVisibility";
import { updateProduct } from "@/actions/products/updateProduct";
import { getAuthContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";
import { getImportPreview } from "@/lib/product-import/preview";
import { confirmImport } from "./confirm";
import { validateImport } from "./validate";

/**
 * 取込の確定の統合テスト（テスト専用のDB。docs/PLAN-import-sold-detection.md の Phase 4）。
 * モックのテストでは分からない、行のロックによる待ち合わせと、5,000行の時間を確かめる。
 * 一意な名前の店舗・ユーザー・マスタを作り、afterAll で、作ったデータだけを削除する。
 */
describe("confirmImport (integration, real Postgres)", () => {
  const suffix = randomUUID();
  const categoryName = `テスト種類 ${suffix}`;
  const swordEraName = `テスト区分 ${suffix}`;
  const shopIds: string[] = [];
  let categoryId: string;
  let swordEraId: string;
  let shopId: string;
  let userId: string;

  type Row = { code: string; price: number | "" };

  /** 商品を1件、取込を通さずに作る（価格の履歴は、登録のときと同じく1件残す） */
  function seedProduct(code: string, price: number, sold?: Date) {
    return prisma.product.create({ data: { ...productData(code, price), ...(sold && { status: "SOLD", soldAt: sold }) } });
  }

  function productData(code: string, price: number) {
    return {
      shopId,
      productCode: code,
      title: `品名 ${code}`,
      categoryId,
      swordEraId,
      price,
      listedAt: new Date(),
      priceHistories: { create: { oldPrice: null, newPrice: price } },
    } satisfies Prisma.ProductUncheckedCreateInput;
  }

  async function upload(rows: Row[]): Promise<string> {
    const lines = rows.map((row) => `${row.code},品名 ${row.code},${categoryName},${swordEraName},${row.price}`);
    const formData = new FormData();
    formData.set("file", new File([["product_code,name,category,sword_era,price", ...lines].join("\n")], "test.csv"));
    const result = await validateImport(formData);
    if (!result.importJobId) throw new Error(`upload failed: ${result.error}`);
    return result.importJobId;
  }

  async function preview(jobId: string) {
    const job = await prisma.importJob.findUniqueOrThrow({ where: { id: jobId }, include: { rows: true } });
    return getImportPreview(shopId, job);
  }

  /** プレビューの内容のまま確定する関数を返す（プレビューと確定の間に、ほかの操作をはさめるように分ける） */
  async function prepare(jobId: string, mode: ImportMode) {
    const { planKey } = (await preview(jobId))[mode];
    return () => confirmImport(jobId, { mode, planKey });
  }

  const getProduct = (code: string) =>
    prisma.product.findUniqueOrThrow({
      where: { shopId_productCode: { shopId, productCode: code } },
      include: { histories: { orderBy: { createdAt: "asc" } }, priceHistories: { orderBy: { changedAt: "asc" } } },
    });

  const getJob = (id: string) => prisma.importJob.findUniqueOrThrow({ where: { id } });

  const formValues = (code: string, price: string) => ({
    productCode: code,
    title: `品名 ${code}`,
    price,
    categoryId,
    swordEraId,
    makerId: "",
    appraiserId: "",
    gradeId: "",
    rankId: "",
    periodId: "",
    provinceId: "",
    bladeLength: "",
    curvature: "",
  });

  /** ほかの接続が、行のロックを待っている状態になるまで待つ。ならなければ失敗させる（ロックが効いていない） */
  async function waitForLockWaiter() {
    for (let i = 0; i < 100; i += 1) {
      const [{ waiting }] = await prisma.$queryRaw<[{ waiting: number }]>`
        SELECT count(*)::int AS "waiting" FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      if (waiting > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("no connection is waiting for a lock");
  }

  function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => (resolve = r));
    return { promise, resolve };
  }

  /** 確定をロックの後で止め、その間に始めた operation がロックを待つことを確かめてから、確定を進める */
  async function overlapWithConfirm<T>(confirm: () => ReturnType<typeof confirmImport>, operation: () => Promise<T>) {
    const reached = deferred();
    const release = deferred();
    barrier.next = async () => {
      reached.resolve();
      await release.promise;
    };
    const confirming = confirm();
    let operating: Promise<T> | undefined;
    try {
      await Promise.race([
        reached.promise,
        confirming.then((result) => {
          throw new Error(`confirm finished before the barrier: ${JSON.stringify(result)}`);
        }),
      ]);
      operating = operation();
      await waitForLockWaiter();
    } finally {
      release.resolve();
      barrier.next = null;
      // 失敗したときも、進行中の処理が終わってから後片付けに進む
      await Promise.allSettled([confirming, operating]);
    }
    return { confirmed: await confirming, operated: await operating };
  }

  /** write を実行した transaction を commit せずに止め、その間に始めた確定がロックを待つことを確かめてから commit する */
  async function confirmDuringTransaction(
    write: (tx: Prisma.TransactionClient) => Promise<unknown>,
    confirm: () => ReturnType<typeof confirmImport>,
  ) {
    const written = deferred();
    const release = deferred();
    const writing = prisma.$transaction(
      async (tx) => {
        await write(tx);
        written.resolve();
        await release.promise;
      },
      { timeout: 20_000 },
    );
    let confirming: ReturnType<typeof confirmImport> | undefined;
    try {
      await Promise.race([written.promise, writing]);
      confirming = confirm();
      await waitForLockWaiter();
    } finally {
      release.resolve();
      await Promise.allSettled([writing, confirming]);
    }
    await writing;
    return confirming;
  }

  beforeAll(async () => {
    const [category, swordEra] = await Promise.all([
      prisma.category.create({ data: { name: categoryName } }),
      prisma.swordEra.create({ data: { name: swordEraName } }),
    ]);
    categoryId = category.id;
    swordEraId = swordEra.id;
  });

  beforeEach(async () => {
    // テストごとに別の店舗を使う。市場分析に影響しないよう isActive=false で作る
    const id = randomUUID();
    const shop = await prisma.shop.create({ data: { name: `テスト店舗 ${id}`, isActive: false } });
    shopIds.push(shop.id);
    const user = await prisma.user.create({
      data: { name: "テストユーザー", email: `test-${id}@example.invalid`, password: "not-a-real-hash", shopId: shop.id },
    });
    shopId = shop.id;
    userId = user.id;
    vi.mocked(getAuthContext).mockResolvedValue({ ok: true, context: { userId, shopId, role: "STORE" } });
  });

  afterAll(async () => {
    const ofShops = { shopId: { in: shopIds } };
    await prisma.productHistory.deleteMany({ where: { product: ofShops } });
    await prisma.priceHistory.deleteMany({ where: { product: ofShops } });
    await prisma.product.deleteMany({ where: ofShops });
    await prisma.importRow.deleteMany({ where: { importJob: ofShops } });
    await prisma.importJob.deleteMany({ where: ofShops });
    await prisma.user.deleteMany({ where: ofShops });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.category.deleteMany({ where: { name: categoryName } });
    await prisma.swordEra.deleteMany({ where: { name: swordEraName } });
  }, 120_000);

  it("全在庫：載っていない商品を SOLD にし、載っている SOLD の商品を販売中に戻し、内容が同じ商品は変えない", async () => {
    const soldAt = new Date("2026-12-01T00:00:00Z");
    const same = await seedProduct("SAME", 100);
    await seedProduct("GONE", 200);
    await seedProduct("BACK-1", 300, soldAt);
    await seedProduct("BACK-2", 400, soldAt);
    const jobId = await upload([
      { code: "SAME", price: 100 },
      { code: "BACK-1", price: 300 },
      { code: "BACK-2", price: 450 },
      { code: "NEW", price: 500 },
    ]);

    expect(await (await prepare(jobId, "FULL"))()).toEqual({ success: "取込を確定しました。" });

    const job = await getJob(jobId);
    expect(job).toMatchObject({ status: "COMPLETED", mode: "FULL", soldCount: 1, relistedCount: 2 });
    expect(await getProduct("GONE")).toMatchObject({ status: "SOLD", soldAt: job.completedAt });
    expect(await getProduct("NEW")).toMatchObject({ status: "ACTIVE", price: 500 });
    const back = await getProduct("BACK-2");
    expect(back).toMatchObject({ status: "ACTIVE", soldAt: null, price: 450 });
    expect(back.histories.find((h) => h.action === "STATUS_CHANGE")).toMatchObject({
      oldValue: { status: "SOLD", soldAt: soldAt.toISOString() },
      newValue: { status: "ACTIVE", soldAt: null, importJobId: jobId },
    });
    expect(await getProduct("BACK-1")).toMatchObject({ status: "ACTIVE", soldAt: null, price: 300 });
    expect(await getProduct("SAME")).toMatchObject({ updatedAt: same.updatedAt, histories: [] });
  });

  it("確定の最中に始めた編集は、確定を待ってから、上書きせずに止まる", async () => {
    const product = await seedProduct("EDIT", 100);
    const confirm = await prepare(await upload([{ code: "EDIT", price: 200 }]), "FULL");

    const { confirmed, operated } = await overlapWithConfirm(confirm, () =>
      updateProduct(product.id, product.updatedAt.toISOString(), formValues("EDIT", "999")),
    );

    expect(confirmed.success).toBeDefined();
    expect(operated).toEqual({ error: expect.stringContaining("ほかの操作で変更されました") });
    const after = await getProduct("EDIT");
    expect(after.price).toBe(200);
    expect(after.priceHistories.map((h) => [h.oldPrice, h.newPrice])).toEqual([[null, 100], [100, 200]]);
    expect(after.histories.map((h) => h.action)).toEqual(["IMPORT"]);
  });

  it("編集の最中に始めた確定は、編集を待ち、編集の後の価格を「前の価格」として記録する", async () => {
    const product = await seedProduct("EDIT", 100);
    const confirm = await prepare(await upload([{ code: "EDIT", price: 200 }]), "FULL");

    const result = await confirmDuringTransaction(async (tx) => {
      await tx.product.update({ where: { id: product.id }, data: { price: 150 } });
      await tx.priceHistory.create({ data: { productId: product.id, oldPrice: 100, newPrice: 150 } });
    }, confirm);

    expect(result?.success).toBeDefined();
    const after = await getProduct("EDIT");
    expect(after.price).toBe(200);
    expect(after.priceHistories.map((h) => [h.oldPrice, h.newPrice])).toEqual([[null, 100], [100, 150], [150, 200]]);
  });

  it("確定の最中に始めた商品の登録は、確定を待ってから成功し、SOLD にならない", async () => {
    await seedProduct("KEEP", 100);
    const jobId = await upload([{ code: "KEEP", price: 100 }]);
    const confirm = await prepare(jobId, "FULL");

    const { confirmed, operated } = await overlapWithConfirm(confirm, () => createProduct(formValues("ADDED", "300")));

    expect(confirmed.success).toBeDefined();
    expect(operated).toEqual({ productId: expect.any(String) });
    expect(await getProduct("ADDED")).toMatchObject({ status: "ACTIVE", soldAt: null });
    expect(await getJob(jobId)).toMatchObject({ soldCount: 0 });
  });

  it("商品の登録の最中に始めた全在庫の確定は、登録を待ち、対象が変わったとして何も書かずに止まる", async () => {
    await seedProduct("KEEP", 100);
    const jobId = await upload([{ code: "KEEP", price: 200 }]);
    const confirm = await prepare(jobId, "FULL");

    const result = await confirmDuringTransaction((tx) => tx.product.create({ data: productData("ADDED", 300) }), confirm);

    expect(result).toMatchObject({ planChanged: true, error: expect.stringContaining("対象の商品が変わりました") });
    expect(await getProduct("ADDED")).toMatchObject({ status: "ACTIVE", soldAt: null });
    expect(await getProduct("KEEP")).toMatchObject({ price: 100, histories: [] });
    expect(await getJob(jobId)).toMatchObject({ status: "PENDING", mode: null, completedAt: null });
  });

  it("確定の最中に「販売済みにする」を押しても、SOLD の記録は1回だけになる", async () => {
    await seedProduct("KEEP", 100);
    const gone = await seedProduct("GONE", 200);
    const jobId = await upload([{ code: "KEEP", price: 100 }]);
    const confirm = await prepare(jobId, "FULL");

    const { confirmed, operated } = await overlapWithConfirm(confirm, () => markProductAsSold(gone.id));

    expect(confirmed.success).toBeDefined();
    expect(operated?.error).toContain("すでに販売済み");
    const after = await getProduct("GONE");
    expect(after.soldAt).toEqual((await getJob(jobId)).completedAt);
    expect(after.histories).toHaveLength(1);
  });

  it("同じ店舗の2つの全在庫の取込を同時に確定すると、後のほうは待ってから、何も書かずに止まる", async () => {
    await seedProduct("A", 100);
    await seedProduct("B", 200);
    const [firstId, secondId] = [await upload([{ code: "A", price: 100 }]), await upload([{ code: "B", price: 200 }])];
    const [first, second] = [await prepare(firstId, "FULL"), await prepare(secondId, "FULL")];

    const { confirmed, operated } = await overlapWithConfirm(first, second);

    expect(confirmed.success).toBeDefined();
    expect(operated).toMatchObject({ error: expect.stringContaining("別の取込が確定している") });
    expect(await getProduct("A")).toMatchObject({ status: "ACTIVE" });
    expect(await getProduct("B")).toMatchObject({ status: "SOLD" });
    expect(await getJob(secondId)).toMatchObject({ status: "PENDING", mode: null });
  });

  it("非表示の商品は、全在庫の取込に載っていてもいなくても変わらず、戻すと元の状態に戻る", async () => {
    const soldAt = new Date("2026-12-01T00:00:00Z");
    const listed = await seedProduct("LISTED", 100, soldAt);
    const missing = await seedProduct("MISSING", 200);
    expect(await hideProduct(listed.id)).toEqual({ success: true });
    expect(await hideProduct(missing.id)).toEqual({ success: true });
    const jobId = await upload([{ code: "LISTED", price: 999 }]);

    expect(await (await prepare(jobId, "FULL"))()).toEqual({ success: "取込を確定しました。" });

    expect(await getJob(jobId)).toMatchObject({ status: "COMPLETED", soldCount: 0, relistedCount: 0 });
    expect(await prisma.importRow.findMany({ where: { importJobId: jobId } })).toMatchObject([
      { status: "SKIPPED", message: expect.stringContaining("非表示の商品") },
    ]);
    expect((await getProduct("LISTED")).deletedAt).not.toBeNull();

    expect(await restoreProduct(listed.id)).toEqual({ success: true });
    expect(await restoreProduct(missing.id)).toEqual({ success: true });
    const after = await getProduct("LISTED");
    expect(after).toMatchObject({ status: "SOLD", soldAt, price: 100, deletedAt: null, deletedById: null });
    expect(after.histories.map((h) => h.action)).toEqual(["DELETE", "RESTORE"]);
    expect(await getProduct("MISSING")).toMatchObject({ status: "ACTIVE", soldAt: null, price: 200, deletedAt: null });
  });

  it("確定の最中に、取込で変わる商品を非表示にしようとすると、確定を待ってから、何も書かずに止まる", async () => {
    const product = await seedProduct("EDIT", 100);
    const confirm = await prepare(await upload([{ code: "EDIT", price: 200 }]), "FULL");

    const { confirmed, operated } = await overlapWithConfirm(confirm, () => hideProduct(product.id));

    expect(confirmed.success).toBeDefined();
    expect(operated).toEqual({ error: expect.stringContaining("ほかの操作で変更されました") });
    const after = await getProduct("EDIT");
    expect(after).toMatchObject({ price: 200, deletedAt: null });
    expect(after.histories.map((h) => h.action)).toEqual(["IMPORT"]);
  });

  it("商品を非表示にしている最中に始めた確定は、それを待ち、対象が変わったとして何も書かずに止まる", async () => {
    const product = await seedProduct("HIDE", 100);
    const jobId = await upload([{ code: "HIDE", price: 200 }]);
    const confirm = await prepare(jobId, "FULL");

    const result = await confirmDuringTransaction(
      (tx) => tx.product.update({ where: { id: product.id }, data: { deletedAt: new Date(), deletedById: userId } }),
      confirm,
    );

    expect(result).toMatchObject({ planChanged: true, error: expect.stringContaining("対象の商品が変わりました") });
    expect(await getProduct("HIDE")).toMatchObject({ price: 100, histories: [] });
    expect(await getJob(jobId)).toMatchObject({ status: "PENDING", mode: null });
  });

  it(
    "5,000行：登録・全件の更新・4,999件の SOLD・4,999件の再掲載が、それぞれ制限時間の中で終わる",
    async () => {
      const ROWS = 5000;
      const rows = (price: number) => Array.from({ length: ROWS }, (_, i) => ({ code: `P-${i}`, price: price + i }));
      const timings: string[] = [];

      async function timed<T>(label: string, run: () => Promise<T>): Promise<T> {
        const start = performance.now();
        const result = await run();
        timings.push(`${label}: ${Math.round(performance.now() - start)}ms`);
        return result;
      }

      async function importFile(label: string, file: Row[], mode: ImportMode) {
        const jobId = await timed(`${label} upload`, () => upload(file));
        const confirm = await timed(`${label} preview`, () => prepare(jobId, mode));
        // 制限時間（30秒）を超えると、確定は error を返す
        const result = await timed(`${label} confirm`, confirm);
        expect(result, timings.join("\n")).toEqual({ success: "取込を確定しました。" });
        return getJob(jobId);
      }

      try {
        await importFile("create", rows(1000), "PARTIAL");
        expect(await prisma.product.count({ where: { shopId, status: "ACTIVE" } })).toBe(ROWS);

        await importFile("update", rows(2000), "FULL");
        // 登録で1件、更新で1件ずつ
        expect(await prisma.priceHistory.count({ where: { product: { shopId } } })).toBe(ROWS * 2);

        expect(await importFile("sold", rows(2000).slice(0, 1), "FULL")).toMatchObject({ soldCount: ROWS - 1 });
        expect(await prisma.product.count({ where: { shopId, status: "SOLD" } })).toBe(ROWS - 1);

        expect(await importFile("relist", rows(2000), "FULL")).toMatchObject({ relistedCount: ROWS - 1, soldCount: 0 });
        expect(await prisma.product.count({ where: { shopId, status: "ACTIVE", soldAt: null } })).toBe(ROWS);
      } finally {
        console.info(`[confirm 5000 rows]\n${timings.join("\n")}`);
      }
    },
    300_000,
  );
});
