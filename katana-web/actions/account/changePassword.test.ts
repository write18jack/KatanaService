import bcrypt from "bcryptjs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// 認可の結果だけをモックする。DB の照合そのものは lib/auth/context.test.ts で検証する
vi.mock("@/lib/auth/context", () => ({
  getAuthContext: vi.fn(),
}));

// 変えた後のログアウト。本物の signOut は、移るときに例外（NEXT_REDIRECT）を投げる。ここでは呼ばれ方だけを見る
vi.mock("@/auth", () => ({
  signOut: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(), updateMany: vi.fn() },
  },
}));

import { changePasswordSchema, PASSWORD_MAX_BYTES } from "@/actions/validation/account-schema";
import { signOut } from "@/auth";
import { getAuthContext } from "@/lib/auth/context";
import { prisma } from "@/lib/prisma";
import { changePassword } from "./changePassword";

const mockedAuthContext = vi.mocked(getAuthContext);
const mockedUserFindUnique = vi.mocked(prisma.user.findUnique);
const mockedUserUpdateMany = vi.mocked(prisma.user.updateMany);
const mockedSignOut = vi.mocked(signOut);

const PERMISSION_ERROR = { error: "この操作を行う権限がありません。" };
const INPUT_ERROR = { error: "入力内容が正しくありません。" };
const CURRENT_PASSWORD_ERROR = { error: "現在のパスワードが正しくありません。" };
const SUCCESS = { success: "パスワードを変更しました。" };

const USER_ID = "user-store";
// テスト専用の値（実在のアカウントではない）
const CURRENT_PASSWORD = "test-only-current-1234";
const NEW_PASSWORD = "test-only-new-5678";
const VALID_INPUT = { currentPassword: CURRENT_PASSWORD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD };

/** DB に入っている、現在のパスワードのハッシュ（テストを速くするため、コストを下げて作る） */
let storedHash: string;

beforeAll(async () => {
  storedHash = await bcrypt.hash(CURRENT_PASSWORD, 4);
});

function signInAs(role: "STORE" | "ADMIN", userId = USER_ID) {
  mockedAuthContext.mockResolvedValue({ ok: true, context: { userId, shopId: "shop-a", role } });
}

function expectNoDatabaseAccess() {
  expect(mockedUserFindUnique).not.toHaveBeenCalled();
  expect(mockedUserUpdateMany).not.toHaveBeenCalled();
  expect(mockedSignOut).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedUserFindUnique.mockResolvedValue({ password: storedHash } as never);
  mockedUserUpdateMany.mockResolvedValue({ count: 1 });
});

describe("changePassword", () => {
  it.each(["UNAUTHENTICATED", "USER_NOT_FOUND", "SESSION_REVOKED", "SHOP_INACTIVE"] as const)(
    "%s のときは、理由を出さずに拒否し、DB を読まない",
    async (reason) => {
      mockedAuthContext.mockResolvedValue({ ok: false, reason });

      await expect(changePassword(VALID_INPUT, "ja")).resolves.toEqual(PERMISSION_ERROR);
      expectNoDatabaseAccess();
    },
  );

  it("認可に失敗したら、入力が正しくなくても、権限のエラーを返す（認可を先に行う）", async () => {
    mockedAuthContext.mockResolvedValue({ ok: false, reason: "UNAUTHENTICATED" });

    await expect(changePassword({ newPassword: "" }, "ja")).resolves.toEqual(PERMISSION_ERROR);
  });

  it("現在のパスワードが合っていれば、DB 由来の userId のユーザーのパスワードを、ハッシュにして書き換える", async () => {
    signInAs("STORE");

    const result = await changePassword(VALID_INPUT, "ja");

    expect(result).toEqual(SUCCESS);
    expect(mockedUserFindUnique).toHaveBeenCalledWith({ where: { id: USER_ID }, select: { password: true } });
    expect(mockedUserUpdateMany).toHaveBeenCalledTimes(1);

    const { where, data } = mockedUserUpdateMany.mock.calls[0][0]!;
    // 読んだときのハッシュを条件にする（確かめた後に変わっていたら書き換えない）
    expect(where).toEqual({ id: USER_ID, password: storedHash });
    expect(Object.keys(data!)).toEqual(["password"]);
    const newHash = data!.password as string;
    expect(newHash).not.toBe(NEW_PASSWORD);
    expect(await bcrypt.compare(NEW_PASSWORD, newHash)).toBe(true);
    expect(await bcrypt.compare(CURRENT_PASSWORD, newHash)).toBe(false);
  });

  it("ADMIN も、自分のパスワードを変えられる", async () => {
    signInAs("ADMIN", "user-admin");

    await expect(changePassword(VALID_INPUT, "ja")).resolves.toEqual(SUCCESS);
    expect(mockedUserUpdateMany.mock.calls[0][0]!.where).toEqual({ id: "user-admin", password: storedHash });
  });

  it("入力に userId などが含まれても使わない（変えるのは、ログインしている本人だけ）", async () => {
    signInAs("STORE");

    await changePassword({ ...VALID_INPUT, userId: "user-other", id: "user-other", email: "other@example.invalid" }, "ja");

    expect(mockedUserFindUnique).toHaveBeenCalledWith({ where: { id: USER_ID }, select: { password: true } });
    const { where, data } = mockedUserUpdateMany.mock.calls[0][0]!;
    expect(where).toEqual({ id: USER_ID, password: storedHash });
    expect(Object.keys(data!)).toEqual(["password"]);
  });

  it("返り値に、パスワードもハッシュも含めない", async () => {
    signInAs("STORE");

    const result = await changePassword(VALID_INPUT, "ja");
    const text = JSON.stringify(result);
    const newHash = mockedUserUpdateMany.mock.calls[0][0]!.data!.password as string;

    for (const secret of [CURRENT_PASSWORD, NEW_PASSWORD, storedHash, newHash]) {
      expect(text).not.toContain(secret);
    }
  });

  it.each([
    ["現在のパスワードが空", { ...VALID_INPUT, currentPassword: "" }],
    ["新しいパスワードが7文字", { ...VALID_INPUT, newPassword: "Ab3$xyz", confirmPassword: "Ab3$xyz" }],
    ["新しいパスワードが73バイト", { ...VALID_INPUT, newPassword: "a".repeat(73), confirmPassword: "a".repeat(73) }],
    ["新しいパスワードが日本語25文字（75バイト）", { ...VALID_INPUT, newPassword: "あ".repeat(25), confirmPassword: "あ".repeat(25) }],
    ["確認の欄が一致しない", { ...VALID_INPUT, confirmPassword: `${NEW_PASSWORD}x` }],
    ["新しいパスワードが現在のパスワードと同じ", { ...VALID_INPUT, newPassword: CURRENT_PASSWORD, confirmPassword: CURRENT_PASSWORD }],
    ["項目が足りない", { currentPassword: CURRENT_PASSWORD, newPassword: NEW_PASSWORD }],
    ["値が文字列でない", { currentPassword: 12345678, newPassword: 12345678, confirmPassword: 12345678 }],
    ["入力が null", null],
  ])("%s ときは、DB を読まずに入力のエラーを返す", async (_label, input) => {
    signInAs("STORE");

    await expect(changePassword(input, "ja")).resolves.toEqual(INPUT_ERROR);
    expectNoDatabaseAccess();
  });

  it("現在のパスワードが違えば、書き換えない", async () => {
    signInAs("STORE");

    await expect(changePassword({ ...VALID_INPUT, currentPassword: "test-only-wrong-0000" }, "ja")).resolves.toEqual(
      CURRENT_PASSWORD_ERROR,
    );
    expect(mockedUserUpdateMany).not.toHaveBeenCalled();
    expect(mockedSignOut).not.toHaveBeenCalled();
  });

  it("認可の後にユーザーが見つからなければ、理由を出さずに拒否する", async () => {
    signInAs("STORE");
    mockedUserFindUnique.mockResolvedValue(null);

    await expect(changePassword(VALID_INPUT, "ja")).resolves.toEqual(PERMISSION_ERROR);
    expect(mockedUserUpdateMany).not.toHaveBeenCalled();
    expect(mockedSignOut).not.toHaveBeenCalled();
  });

  it("確かめた後にパスワードが変わっていて、書き換えた行がなければ、現在のパスワードのエラーを返す", async () => {
    signInAs("STORE");
    mockedUserUpdateMany.mockResolvedValue({ count: 0 });

    await expect(changePassword(VALID_INPUT, "ja")).resolves.toEqual(CURRENT_PASSWORD_ERROR);
    expect(mockedSignOut).not.toHaveBeenCalled();
  });

  it("ユーザーを読むときの DB 障害は、そのまま伝える", async () => {
    signInAs("STORE");
    const error = new Error("db failure");
    mockedUserFindUnique.mockRejectedValue(error);

    await expect(changePassword(VALID_INPUT, "ja")).rejects.toBe(error);
    expect(mockedUserUpdateMany).not.toHaveBeenCalled();
    expect(mockedSignOut).not.toHaveBeenCalled();
  });

  it("書き換えるときの DB 障害は、そのまま伝える", async () => {
    signInAs("STORE");
    const error = new Error("db failure");
    mockedUserUpdateMany.mockRejectedValue(error);

    await expect(changePassword(VALID_INPUT, "ja")).rejects.toBe(error);
    expect(mockedSignOut).not.toHaveBeenCalled();
  });

  it("認可の DB 障害は、そのまま伝える（DB を読まない）", async () => {
    const error = new Error("db failure");
    mockedAuthContext.mockRejectedValue(error);

    await expect(changePassword(VALID_INPUT, "ja")).rejects.toBe(error);
    expectNoDatabaseAccess();
  });
});

describe("changePassword: 変えた後は、ログアウトしてログイン画面へ移る（D4）", () => {
  it("パスワードを書き換えた後に、signOut で今の言語のログイン画面（案内のクエリ付き）へ移る", async () => {
    signInAs("STORE");

    await changePassword(VALID_INPUT, "ja");

    expect(mockedSignOut).toHaveBeenCalledTimes(1);
    expect(mockedSignOut).toHaveBeenCalledWith({ redirectTo: "/ja/login?passwordChanged=1" });
    // 書き換えより後にログアウトする
    expect(mockedUserUpdateMany.mock.invocationCallOrder[0]).toBeLessThan(mockedSignOut.mock.invocationCallOrder[0]);
  });

  it("英語のロケールでは、英語のログイン画面へ移る", async () => {
    signInAs("ADMIN", "user-admin");

    await changePassword(VALID_INPUT, "en");

    expect(mockedSignOut).toHaveBeenCalledWith({ redirectTo: "/en/login?passwordChanged=1" });
  });

  it.each(["fr", "", "/evil", "https://example.com", "ja/../admin", 123, null])(
    "対応外のロケール %j は、既定ロケール（ja）のログイン画面へ移る",
    async (locale) => {
      signInAs("STORE");

      await changePassword(VALID_INPUT, locale as string);

      expect(mockedSignOut).toHaveBeenCalledWith({ redirectTo: "/ja/login?passwordChanged=1" });
    },
  );

  it("signOut が移るときの例外（NEXT_REDIRECT）は捕捉せず、そのまま伝える（パスワードは書き換え済み）", async () => {
    signInAs("STORE");
    const redirectSignal = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/ja/login?passwordChanged=1;307;" });
    mockedSignOut.mockRejectedValueOnce(redirectSignal);

    await expect(changePassword(VALID_INPUT, "ja")).rejects.toBe(redirectSignal);
    expect(mockedUserUpdateMany).toHaveBeenCalledTimes(1);
  });

  it("移り先に、パスワード・ハッシュ・ユーザーの情報を含めない", async () => {
    signInAs("STORE");

    await changePassword(VALID_INPUT, "ja");

    const target = JSON.stringify(mockedSignOut.mock.calls[0][0]);
    const newHash = mockedUserUpdateMany.mock.calls[0][0]!.data!.password as string;
    for (const secret of [CURRENT_PASSWORD, NEW_PASSWORD, storedHash, newHash, USER_ID]) {
      expect(target).not.toContain(secret);
    }
  });
});

describe("changePasswordSchema", () => {
  function issuesOf(input: unknown) {
    const result = changePasswordSchema.safeParse(input);
    return result.success ? [] : result.error.issues.map((issue) => ({ path: issue.path, message: issue.message }));
  }

  it.each([
    ["半角72文字", "a".repeat(PASSWORD_MAX_BYTES)],
    ["日本語24文字（72バイト）", "あ".repeat(24)],
    ["8文字", "Ab3$xyz9"],
  ])("新しいパスワードが%sなら通る", (_label, newPassword) => {
    expect(issuesOf({ currentPassword: CURRENT_PASSWORD, newPassword, confirmPassword: newPassword })).toEqual([]);
  });

  it("72バイトを超えると、新しいパスワードの欄にエラーを出す", () => {
    const tooLong = "a".repeat(PASSWORD_MAX_BYTES - 2) + "あ";

    expect(issuesOf({ currentPassword: CURRENT_PASSWORD, newPassword: tooLong, confirmPassword: tooLong })).toEqual([
      {
        path: ["newPassword"],
        message: "パスワードは72バイト以内で入力してください（半角英数字なら72文字、日本語なら24文字まで）",
      },
    ]);
  });

  it("確認の欄が一致しないと、確認の欄にエラーを出す", () => {
    expect(issuesOf({ ...VALID_INPUT, confirmPassword: "test-only-other-9999" })).toEqual([
      { path: ["confirmPassword"], message: "新しいパスワードが一致しません" },
    ]);
  });

  it("新しいパスワードが現在のパスワードと同じなら、新しいパスワードの欄にエラーを出す", () => {
    expect(
      issuesOf({ currentPassword: CURRENT_PASSWORD, newPassword: CURRENT_PASSWORD, confirmPassword: CURRENT_PASSWORD }),
    ).toEqual([{ path: ["newPassword"], message: "現在のパスワードと違うパスワードを入力してください" }]);
  });

  it("各欄に文字数のエラーがあっても、一致の確認のエラーも出す（zod 4 の既定）", () => {
    expect(issuesOf({ currentPassword: "", newPassword: "short", confirmPassword: "other" })).toEqual([
      { path: ["currentPassword"], message: "現在のパスワードを入力してください" },
      { path: ["newPassword"], message: "パスワードは8文字以上で入力してください" },
      { path: ["confirmPassword"], message: "新しいパスワードが一致しません" },
    ]);
  });
});
