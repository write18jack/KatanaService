import type { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { registerSchema } from "../../actions/validation/auth-schema";

/**
 * 最初の ADMIN（運営者）を作るための seed（docs/PLAN-admin-onboarding.md の Step 3-1）。
 * 自己登録を閉じたため、最初の ADMIN はここで作る。決まった環境変数があるときだけ動く。
 * パスワードはハッシュにしてから保存し、ログやエラーの文言に出さない。
 */

export const INITIAL_ADMIN_ENV_KEYS = {
  email: "KATANA_INITIAL_ADMIN_EMAIL",
  password: "KATANA_INITIAL_ADMIN_PASSWORD",
  name: "KATANA_INITIAL_ADMIN_NAME",
  shopName: "KATANA_INITIAL_ADMIN_SHOP_NAME",
} as const;

/** 運営用の店舗の名前を指定しないときの既定値 */
export const DEFAULT_OPERATOR_SHOP_NAME = "KatanaService 運営";

/** 自己登録と同じハッシュのコスト（data/user.ts の bcrypt.compare で照合する） */
const BCRYPT_COST = 10;

export type InitialAdminConfig = {
  email: string;
  password: string;
  name: string;
  shopName: string;
};

export type InitialAdminSeedResult =
  | { status: "SKIPPED_ADMIN_EXISTS"; adminCount: number }
  | { status: "CREATED"; userId: string; shopId: string };

/** 設定が足りない・正しくないときに投げる。message にパスワードの値を含めない */
export class InitialAdminConfigError extends Error {}

/** 同じメールアドレスのユーザーがすでにいるときに投げる（既存のユーザーの role は変えない） */
export class InitialAdminEmailTakenError extends Error {}

/** process.env を渡す。テストでは普通のオブジェクトを渡せるよう、NodeJS.ProcessEnv より緩い型にする */
type EnvSource = Readonly<Record<string, string | undefined>>;

function readValue(env: EnvSource, key: string): string | undefined {
  const value = env[key];
  return value === undefined || value === "" ? undefined : value;
}

/**
 * 環境変数から最初の ADMIN の設定を読む。
 * - KATANA_INITIAL_ADMIN_* がどれもなければ null（作らない）。
 * - 1つでもあれば、メール・パスワード・名前の3つを必須にする（打ち間違いで黙って何もしないことを避ける）。
 * - 値の検証は、自己登録と同じ registerSchema の規則（店舗名・名前は100文字以内、パスワードは8文字以上）。
 */
export function readInitialAdminConfig(env: EnvSource): InitialAdminConfig | null {
  const email = readValue(env, INITIAL_ADMIN_ENV_KEYS.email);
  const password = readValue(env, INITIAL_ADMIN_ENV_KEYS.password);
  const name = readValue(env, INITIAL_ADMIN_ENV_KEYS.name);
  const shopName = readValue(env, INITIAL_ADMIN_ENV_KEYS.shopName);

  if (email === undefined && password === undefined && name === undefined && shopName === undefined) {
    return null;
  }

  const missing = (["email", "password", "name"] as const)
    .filter((field) => ({ email, password, name })[field] === undefined)
    .map((field) => INITIAL_ADMIN_ENV_KEYS[field]);
  if (missing.length > 0) {
    throw new InitialAdminConfigError(`最初の ADMIN の設定が足りません: ${missing.join(", ")}`);
  }

  const parsed = registerSchema.safeParse({
    shopName: shopName ?? DEFAULT_OPERATOR_SHOP_NAME,
    name,
    email,
    password,
  });
  if (!parsed.success) {
    // 項目の名前と規則の文言だけを出す（入力された値は出さない）
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new InitialAdminConfigError(`最初の ADMIN の設定が正しくありません: ${issues.join(" / ")}`);
  }

  return {
    email: parsed.data.email,
    password: parsed.data.password,
    name: parsed.data.name,
    shopName: parsed.data.shopName,
  };
}

/**
 * 運営用の店舗と、そこに属する ADMIN を1人作る。
 * - ADMIN が1人でもいれば、何も作らない。
 * - 同じメールアドレスのユーザーがいれば、何も作らずに InitialAdminEmailTakenError を投げる。
 * - 店舗とユーザーは1つのトランザクションで作る（片方だけが残らない）。
 */
export async function seedInitialAdmin(
  prisma: PrismaClient,
  config: InitialAdminConfig,
): Promise<InitialAdminSeedResult> {
  // ハッシュの計算は、トランザクションを短くするために先に行う
  const hashedPassword = await bcrypt.hash(config.password, BCRYPT_COST);
  const adminRole: UserRole = "ADMIN";

  return prisma.$transaction(async (tx) => {
    const adminCount = await tx.user.count({ where: { role: adminRole } });
    if (adminCount > 0) {
      return { status: "SKIPPED_ADMIN_EXISTS", adminCount } as const;
    }

    const existing = await tx.user.findUnique({ where: { email: config.email }, select: { id: true } });
    if (existing) {
      throw new InitialAdminEmailTakenError("このメールアドレスのユーザーはすでにいます。既存のユーザーの role は変えません。");
    }

    const shop = await tx.shop.create({
      data: { name: config.shopName },
      select: { id: true },
    });

    const user = await tx.user.create({
      data: {
        name: config.name,
        email: config.email,
        password: hashedPassword,
        role: adminRole,
        shopId: shop.id,
      },
      select: { id: true },
    });

    return { status: "CREATED", userId: user.id, shopId: shop.id } as const;
  });
}
