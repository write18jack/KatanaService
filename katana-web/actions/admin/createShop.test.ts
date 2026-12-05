import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

// 認可の結果だけをモックする。DB の照合そのものは lib/auth/context.test.ts で検証する
vi.mock("@/lib/auth/context", () => ({
  getAdminContext: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shop: { create: vi.fn() },
  },
}));

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";
import { createShop } from "./createShop";

const mockedAdminContext = vi.mocked(getAdminContext);
const mockedShopCreate = vi.mocked(prisma.shop.create);

const PERMISSION_ERROR = { error: "この操作を行う権限がありません。" };
const INPUT_ERROR = { error: "入力内容が正しくありません。" };

const VALID_INPUT = {
  name: "  刀剣店 テスト  ",
  email: " shop@example.invalid ",
  phone: " 03-0000-0000 ",
  address: " 東京都千代田区 ",
};

function signInAsAdmin() {
  mockedAdminContext.mockResolvedValue({
    ok: true,
    context: { userId: "user-admin", shopId: "shop-operator", role: "ADMIN" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedShopCreate.mockResolvedValue({ id: "shop-new" } as never);
});

describe("createShop", () => {
  it.each(["UNAUTHENTICATED", "USER_NOT_FOUND", "SHOP_INACTIVE", "NOT_ADMIN"] as const)(
    "%s のときは、理由を出さずに拒否し、何も作らない",
    async (reason) => {
      mockedAdminContext.mockResolvedValue({ ok: false, reason });

      await expect(createShop(VALID_INPUT)).resolves.toEqual(PERMISSION_ERROR);
      expect(mockedShopCreate).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("ADMIN でなければ、入力が正しくなくても、権限のエラーを返す（認可を先に行う）", async () => {
    mockedAdminContext.mockResolvedValue({ ok: false, reason: "NOT_ADMIN" });

    await expect(createShop({ name: "" })).resolves.toEqual(PERMISSION_ERROR);
  });

  it("ADMIN なら、前後の空白を除いて店舗を作る", async () => {
    signInAsAdmin();

    await expect(createShop(VALID_INPUT)).resolves.toEqual({ success: "店舗を作成しました。" });
    expect(mockedShopCreate).toHaveBeenCalledTimes(1);
    expect(mockedShopCreate).toHaveBeenCalledWith({
      data: {
        name: "刀剣店 テスト",
        email: "shop@example.invalid",
        phone: "03-0000-0000",
        address: "東京都千代田区",
      },
      select: { id: true },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/dashboard/admin/shops", "page");
  });

  it("連絡先の空欄は null で保存する", async () => {
    signInAsAdmin();

    await createShop({ name: "刀剣店", email: "", phone: "  ", address: "" });

    expect(mockedShopCreate).toHaveBeenCalledWith({
      data: { name: "刀剣店", email: null, phone: null, address: null },
      select: { id: true },
    });
  });

  it("店舗名と連絡先のほかの値（isActive・id など）は受け取らない", async () => {
    signInAsAdmin();

    await createShop({ ...VALID_INPUT, isActive: false, id: "chosen-id", nextProductSequence: 999 });

    const data = mockedShopCreate.mock.calls[0][0].data;
    expect(Object.keys(data).sort()).toEqual(["address", "email", "name", "phone"]);
  });

  it.each([
    ["店舗名が空", { ...VALID_INPUT, name: "" }],
    ["店舗名が空白だけ", { ...VALID_INPUT, name: "   " }],
    ["店舗名が101文字", { ...VALID_INPUT, name: "あ".repeat(101) }],
    ["メールアドレスの形式が正しくない", { ...VALID_INPUT, email: "not-an-email" }],
    ["電話番号が31文字", { ...VALID_INPUT, phone: "0".repeat(31) }],
    ["住所が201文字", { ...VALID_INPUT, address: "あ".repeat(201) }],
    ["項目が足りない", { name: "刀剣店" }],
    ["オブジェクトでない", "刀剣店"],
    ["null", null],
  ])("%s ときは、何も作らずに入力のエラーを返す", async (_label, input) => {
    signInAsAdmin();

    await expect(createShop(input)).resolves.toEqual(INPUT_ERROR);
    expect(mockedShopCreate).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("DB 障害などの例外は、そのまま伝える", async () => {
    signInAsAdmin();
    mockedShopCreate.mockRejectedValue(new Error("db failure"));

    await expect(createShop(VALID_INPUT)).rejects.toThrow("db failure");
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
