import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
  },
}));

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { SESSION_A, SHOP_A, SHOP_B, TEST_AUTH_SECRET, USER_A, withPasswordFingerprint } from "@/lib/testing/tenantFixtures";
import { getAdminContext, getAuthContext, hasRole, type AuthContext } from "./context";
import { createPasswordFingerprint } from "./passwordFingerprint";

type AuthMock = (...args: never[]) => Promise<unknown>;
const mockedAuth = auth as unknown as ReturnType<typeof vi.fn<AuthMock>>;
const mockedFindUnique = vi.mocked(prisma.user.findUnique);

type UserRow = { id: string; name: string; email: string; password: string; role: "ADMIN" | "STORE"; shopId: string };

/** 仮想データ（実DBには接続しない）: 店舗Aは有効、店舗Bは無効 */
let shops: Record<string, { isActive: boolean } | undefined>;
let users: UserRow[];

function dbUser(overrides: Partial<UserRow> = {}): UserRow {
  return { id: USER_A.id, name: USER_A.name, email: "a@example.test", password: "hash:secret", role: "ADMIN", shopId: SHOP_A.id, ...overrides };
}

/** where.id で検索し、select で要求された項目だけを返す簡易DB */
function installDb() {
  mockedFindUnique.mockImplementation((async (args: { where: { id?: string }; select?: Record<string, unknown> }) => {
    const user = users.find((u) => u.id === args.where.id);
    if (!user) return null;
    if (!args.select) return { ...user };
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(args.select)) {
      if (!value) continue;
      if (key === "shop") {
        const shop = shops[user.shopId];
        result.shop = shop ? { isActive: shop.isActive } : null;
      } else {
        result[key] = user[key as keyof UserRow];
      }
    }
    return result;
  }) as never);
}

/** DB の User.password（形だけ。dbUser() の既定値） */
const DB_PASSWORD_HASH = "hash:secret";

/** ログインした後、パスワードを変えていないセッション（DB のハッシュから作った値を持つ） */
function sessionA() {
  return withPasswordFingerprint(SESSION_A, DB_PASSWORD_HASH);
}

/** ログイン時点の shopId / role がJWTに残っているセッション */
function staleSession(shopId: string, role: "ADMIN" | "STORE") {
  const session = sessionA();
  return { ...session, user: { ...session.user, shopId, role } };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("AUTH_SECRET", TEST_AUTH_SECRET);
  mockedAuth.mockReset();
  mockedFindUnique.mockReset();
  shops = { [SHOP_A.id]: { isActive: true }, [SHOP_B.id]: { isActive: false } };
  users = [dbUser()];
  installDb();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getAuthContext: 未認証", () => {
  it("1/17: 未ログインは UNAUTHENTICATED で、DBに問い合わせない", async () => {
    mockedAuth.mockResolvedValue(null);

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "UNAUTHENTICATED" });
    expect(mockedFindUnique).not.toHaveBeenCalled();
  });

  it.each([
    ["user がない", { expires: SESSION_A.expires }],
    ["user.id がない", { ...SESSION_A, user: { ...SESSION_A.user, id: undefined } }],
    ["user.id が空文字", { ...SESSION_A, user: { ...SESSION_A.user, id: "" } }],
  ])("2: セッションに %s 場合は UNAUTHENTICATED で、DBに問い合わせない", async (_label, session) => {
    mockedAuth.mockResolvedValue(session);

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "UNAUTHENTICATED" });
    expect(mockedFindUnique).not.toHaveBeenCalled();
  });

  it("2': shopId・roleだけが残っていて user.id がないセッションも UNAUTHENTICATED", async () => {
    mockedAuth.mockResolvedValue({ user: { shopId: SHOP_A.id, role: "ADMIN" }, expires: SESSION_A.expires });

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "UNAUTHENTICATED" });
    expect(mockedFindUnique).not.toHaveBeenCalled();
  });
});

describe("getAuthContext: DB照合", () => {
  it("3/12/13: 有効店舗のユーザーはDB由来のcontextを返し、IDで検索・必要な項目だけを取得する", async () => {
    mockedAuth.mockResolvedValue(sessionA());

    const result = await getAuthContext();

    expect(result).toEqual({ ok: true, context: { userId: USER_A.id, shopId: SHOP_A.id, role: "ADMIN" } });
    expect(mockedFindUnique).toHaveBeenCalledTimes(1);
    expect(mockedFindUnique).toHaveBeenCalledWith({
      where: { id: USER_A.id },
      select: { id: true, shopId: true, role: true, password: true, shop: { select: { isActive: true } } },
    });
  });

  it("13: DBが余分な項目を返しても、contextには userId・shopId・role 以外を含めない（ハッシュ・パスワードから作った値も含めない）", async () => {
    mockedAuth.mockResolvedValue(sessionA());
    mockedFindUnique.mockResolvedValueOnce({ ...dbUser(), shop: { isActive: true } } as never);

    const result = await getAuthContext();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.keys(result.context).sort()).toEqual(["role", "shopId", "userId"]);
    expect(JSON.stringify(result)).not.toContain("hash:secret");
    expect(JSON.stringify(result)).not.toContain(createPasswordFingerprint(DB_PASSWORD_HASH));
    expect(JSON.stringify(result)).not.toContain("a@example.test");
  });

  it("4: セッションのIDに対応するUserがDBにない（削除済み）場合は USER_NOT_FOUND", async () => {
    mockedAuth.mockResolvedValue(sessionA());
    users = [];

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "USER_NOT_FOUND" });
  });

  it("5: Shop.isActive=false は SHOP_INACTIVE", async () => {
    mockedAuth.mockResolvedValue(sessionA());
    shops[SHOP_A.id] = { isActive: false };

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "SHOP_INACTIVE" });
  });

  it("6: Shopが取得できない場合は安全側に倒して SHOP_INACTIVE", async () => {
    mockedAuth.mockResolvedValue(sessionA());
    shops[SHOP_A.id] = undefined;

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "SHOP_INACTIVE" });
  });

  it.each([
    ["undefined", { shop: {} }],
    ["null", { shop: { isActive: null } }],
    ["文字列 'true'", { shop: { isActive: "true" } }],
    ["数値 1", { shop: { isActive: 1 } }],
  ])("16: Shop.isActive が %s（true以外）なら SHOP_INACTIVE", async (_label, extra) => {
    mockedAuth.mockResolvedValue(sessionA());
    mockedFindUnique.mockResolvedValueOnce({ id: USER_A.id, shopId: SHOP_A.id, role: "ADMIN", password: DB_PASSWORD_HASH, ...extra } as never);

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "SHOP_INACTIVE" });
  });
});

describe("getAuthContext: JWTの古い認可情報を使わない", () => {
  it("7: JWTのshopId=A、DBのshopId=B（有効）なら B を返す", async () => {
    shops[SHOP_B.id] = { isActive: true };
    users = [dbUser({ shopId: SHOP_B.id })];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "ADMIN"));

    const result = await getAuthContext();

    expect(result).toEqual({ ok: true, context: { userId: USER_A.id, shopId: SHOP_B.id, role: "ADMIN" } });
  });

  it("7': JWTのshopId=A（有効）、DBで無効な店舗Bへ所属変更済みなら SHOP_INACTIVE（JWTの有効な店舗で許可しない）", async () => {
    users = [dbUser({ shopId: SHOP_B.id })];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "ADMIN"));

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "SHOP_INACTIVE" });
  });

  it("8: JWTのrole=ADMIN、DBで STORE に降格済みなら STORE を返す", async () => {
    users = [dbUser({ role: "STORE" })];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "ADMIN"));

    const result = await getAuthContext();

    expect(result).toEqual({ ok: true, context: { userId: USER_A.id, shopId: SHOP_A.id, role: "STORE" } });
  });

  it("9: JWTのrole=STORE、DBで ADMIN に昇格済みなら ADMIN を返す", async () => {
    users = [dbUser({ role: "ADMIN" })];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "STORE"));

    const result = await getAuthContext();

    expect(result.ok && result.context.role).toBe("ADMIN");
  });

  it("18: DB照合にJWTの shopId・role を使わない（検索条件はIDだけ）", async () => {
    shops[SHOP_B.id] = { isActive: true };
    users = [dbUser({ shopId: SHOP_B.id, role: "STORE" })];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "ADMIN"));

    const result = await getAuthContext();

    const query = JSON.stringify(mockedFindUnique.mock.calls[0][0]);
    expect(query).not.toContain(SHOP_A.id);
    expect(query).not.toContain('"ADMIN"');
    expect(mockedFindUnique.mock.calls[0][0]).toMatchObject({ where: { id: USER_A.id } });
    expect(JSON.stringify(result)).not.toContain(SHOP_A.id);
    expect(result.ok && result.context.role).toBe("STORE");
  });
});

describe("getAuthContext: パスワードの変更でセッションを止める（D3）", () => {
  it("ログインの後にパスワードが変わった（DB のハッシュが違う）なら SESSION_REVOKED", async () => {
    mockedAuth.mockResolvedValue(sessionA());
    users = [dbUser({ password: "hash:changed" })];

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "SESSION_REVOKED" });
  });

  it("新しいパスワードでログインし直したセッションは通る", async () => {
    users = [dbUser({ password: "hash:changed" })];
    mockedAuth.mockResolvedValue(withPasswordFingerprint(SESSION_A, "hash:changed"));

    await expect(getAuthContext()).resolves.toMatchObject({ ok: true, context: { userId: USER_A.id } });
  });

  it.each([
    ["ない（この変更の前のログイン。D5）", undefined],
    ["空文字", ""],
    ["文字列でない", 123],
    ["DB のハッシュそのもの", DB_PASSWORD_HASH],
  ])("セッションの値が%sなら SESSION_REVOKED", async (_label, passwordFingerprint) => {
    mockedAuth.mockResolvedValue({ ...SESSION_A, user: { ...SESSION_A.user, passwordFingerprint } });

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "SESSION_REVOKED" });
  });

  it("別のユーザーのパスワードから作った値は、通らない", async () => {
    mockedAuth.mockResolvedValue(withPasswordFingerprint(SESSION_A, "hash:someone-else"));

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "SESSION_REVOKED" });
  });

  it("パスワードが変わっていて、店舗も無効なら SESSION_REVOKED（止めたセッションに、店舗の状態を伝えない）", async () => {
    mockedAuth.mockResolvedValue(sessionA());
    users = [dbUser({ password: "hash:changed" })];
    shops[SHOP_A.id] = { isActive: false };

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "SESSION_REVOKED" });
  });

  it("ユーザーがいなければ、値は比べずに USER_NOT_FOUND", async () => {
    mockedAuth.mockResolvedValue({ ...SESSION_A, user: { ...SESSION_A.user, passwordFingerprint: undefined } });
    users = [];

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "USER_NOT_FOUND" });
  });

  it("AUTH_SECRET がなければ例外を伝え、許可しない", async () => {
    mockedAuth.mockResolvedValue(sessionA());
    vi.stubEnv("AUTH_SECRET", undefined);

    await expect(getAuthContext()).rejects.toThrow("AUTH_SECRET");
  });

  it("JWT の shopId・role が古くても、パスワードが変わっていれば SESSION_REVOKED（DB の所属・role で許可しない）", async () => {
    shops[SHOP_B.id] = { isActive: true };
    users = [dbUser({ shopId: SHOP_B.id, role: "STORE", password: "hash:changed" })];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "ADMIN"));

    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "SESSION_REVOKED" });
  });
});

describe("getAuthContext: 障害時（fail-closed）", () => {
  it("10: DB取得で例外が起きたら伝播させ、認可成功を返さない", async () => {
    mockedAuth.mockResolvedValue(sessionA());
    mockedFindUnique.mockRejectedValueOnce(new Error("connection refused"));

    await expect(getAuthContext()).rejects.toThrow("connection refused");
  });

  it("11: auth() で例外が起きたら伝播させ、DBに問い合わせない", async () => {
    mockedAuth.mockRejectedValueOnce(new Error("JWT decode failed"));

    await expect(getAuthContext()).rejects.toThrow("JWT decode failed");
    expect(mockedFindUnique).not.toHaveBeenCalled();
  });

  it("呼び出しごとにDBの最新状態で判定する（テスト環境のcacheは結果を保持しない）", async () => {
    mockedAuth.mockResolvedValue(sessionA());

    await expect(getAuthContext()).resolves.toMatchObject({ ok: true });
    shops[SHOP_A.id] = { isActive: false };
    await expect(getAuthContext()).resolves.toEqual({ ok: false, reason: "SHOP_INACTIVE" });
    expect(mockedFindUnique).toHaveBeenCalledTimes(2);
  });
});

describe("hasRole", () => {
  const context: AuthContext = { userId: USER_A.id, shopId: SHOP_A.id, role: "STORE" };

  it("14: ロールが一致すれば true", () => {
    expect(hasRole(context, "STORE")).toBe(true);
  });

  it("15: ロールが一致しなければ false（ADMINがSTOREを包含するような階層は定義しない）", () => {
    expect(hasRole(context, "ADMIN")).toBe(false);
    expect(hasRole({ ...context, role: "ADMIN" }, "STORE")).toBe(false);
  });
});

describe("getAdminContext: DB の最新の role で ADMIN を判定する", () => {
  it("DB の role が ADMIN なら、DB 由来の context を返す", async () => {
    mockedAuth.mockResolvedValue(sessionA());

    await expect(getAdminContext()).resolves.toEqual({
      ok: true,
      context: { userId: USER_A.id, shopId: SHOP_A.id, role: "ADMIN" },
    });
  });

  it("JWT の role=ADMIN でも、DB で STORE に変わっていれば NOT_ADMIN（E2E-05 と同じ状況）", async () => {
    users = [dbUser({ role: "STORE" })];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "ADMIN"));

    await expect(getAdminContext()).resolves.toEqual({ ok: false, reason: "NOT_ADMIN" });
  });

  it("JWT の role=STORE でも、DB で ADMIN に変わっていれば許可する", async () => {
    users = [dbUser({ role: "ADMIN" })];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "STORE"));

    await expect(getAdminContext()).resolves.toMatchObject({ ok: true, context: { role: "ADMIN" } });
  });

  it("未ログインは UNAUTHENTICATED で、DB に問い合わせない", async () => {
    mockedAuth.mockResolvedValue(null);

    await expect(getAdminContext()).resolves.toEqual({ ok: false, reason: "UNAUTHENTICATED" });
    expect(mockedFindUnique).not.toHaveBeenCalled();
  });

  it("DB にユーザーがいなければ USER_NOT_FOUND（JWT が ADMIN でも）", async () => {
    users = [];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "ADMIN"));

    await expect(getAdminContext()).resolves.toEqual({ ok: false, reason: "USER_NOT_FOUND" });
  });

  it("DB の role が ADMIN でも、パスワードが変わっていれば SESSION_REVOKED（NOT_ADMIN ではない）", async () => {
    users = [dbUser({ role: "ADMIN", password: "hash:changed" })];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "ADMIN"));

    await expect(getAdminContext()).resolves.toEqual({ ok: false, reason: "SESSION_REVOKED" });
  });

  it("DB の role が STORE で、パスワードも変わっていれば SESSION_REVOKED（パスワードを先に確かめる）", async () => {
    users = [dbUser({ role: "STORE", password: "hash:changed" })];
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "ADMIN"));

    await expect(getAdminContext()).resolves.toEqual({ ok: false, reason: "SESSION_REVOKED" });
  });

  it("DB の role が ADMIN でも、店舗が無効なら SHOP_INACTIVE", async () => {
    shops[SHOP_A.id] = { isActive: false };
    mockedAuth.mockResolvedValue(sessionA());

    await expect(getAdminContext()).resolves.toEqual({ ok: false, reason: "SHOP_INACTIVE" });
  });

  it("DB 取得で例外が起きたら伝播させ、許可しない", async () => {
    mockedAuth.mockResolvedValue(staleSession(SHOP_A.id, "ADMIN"));
    mockedFindUnique.mockRejectedValueOnce(new Error("connection refused"));

    await expect(getAdminContext()).rejects.toThrow("connection refused");
  });
});
