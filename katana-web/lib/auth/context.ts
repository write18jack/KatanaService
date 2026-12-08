import { cache } from "react";
import type { UserRole } from "@prisma/client";
import { auth } from "@/auth";
import { createPasswordFingerprint, isSamePasswordFingerprint } from "@/lib/auth/passwordFingerprint";
import { prisma } from "@/lib/prisma";

/**
 * 認可に使う、DB由来の現在のユーザー情報。
 * JWT（session）の shopId / role はログイン時点の値で古い可能性があるため、ここには使わない。
 */
export type AuthContext = {
  userId: string;
  shopId: string;
  role: UserRole;
};

/**
 * reason はサーバー内部の判定用。利用者への表示文言にそのまま使わない。
 * SESSION_REVOKED：パスワードが変わった（このセッションのログインより後に）か、セッションにパスワードから作った値がない
 * （docs/PLAN-session-hardening.md の D3・D5）。
 */
export type AuthResult =
  | { ok: true; context: AuthContext }
  | { ok: false; reason: "UNAUTHENTICATED" | "USER_NOT_FOUND" | "SESSION_REVOKED" | "SHOP_INACTIVE" };

async function resolveAuthContext(): Promise<AuthResult> {
  // JWTから信用するのは、DB照合のキーとなる user.id だけ
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, reason: "UNAUTHENTICATED" };
  }

  // DB障害は捕捉しない（例外を伝播させ、古いJWTの値で許可しない）
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      shopId: true,
      role: true,
      // パスワードから作った値を比べるためだけに読む。返り値には入れない
      password: true,
      shop: { select: { isActive: true } },
    },
  });

  if (!user) {
    return { ok: false, reason: "USER_NOT_FOUND" };
  }

  // パスワードが変わっていたら、それより前にログインしたセッションを止める（D3）。値のないセッションも止める（D5）。
  // 店舗の状態より先に確かめる（止めたセッションには、店舗が無効かどうかも伝えない）。
  // AUTH_SECRET がないときの例外は捕捉しない（許可しない）
  if (!isSamePasswordFingerprint(session?.user?.passwordFingerprint, createPasswordFingerprint(user.password))) {
    return { ok: false, reason: "SESSION_REVOKED" };
  }

  // 店舗が取得できない場合も安全側に倒して拒否する
  if (user.shop?.isActive !== true) {
    return { ok: false, reason: "SHOP_INACTIVE" };
  }

  return { ok: true, context: { userId: user.id, shopId: user.shopId, role: user.role } };
}

/**
 * 現在のリクエストの認可コンテキストを、DBの最新状態から取得する。
 * React.cache はServer Componentの描画中だけ同一リクエスト内で結果を共有する（リクエストをまたがない）。
 * それ以外の文脈では毎回DBに問い合わせる。
 */
export const getAuthContext = cache(resolveAuthContext);

/** ロールの単純な一致判定（階層関係は定義しない） */
export function hasRole(context: AuthContext, role: UserRole): boolean {
  return context.role === role;
}

/** reason はサーバー内部の判定用。利用者への表示文言にそのまま使わない */
export type AdminAuthResult =
  | { ok: true; context: AuthContext }
  | { ok: false; reason: Extract<AuthResult, { ok: false }>["reason"] | "NOT_ADMIN" };

/**
 * 運営者（ADMIN）だけに許す処理の認可。管理者の機能（ページ・Server Action）では必ずこれを使う。
 * role は DB の最新の値で判定する（getAuthContext と同じ照合を通る）。JWT の role は使わない。
 * proxy.ts の /dashboard/admin の振り分けは JWT の値で行う使いやすさのためのもので、認可の根拠にしない。
 * DB 障害などの例外は捕捉せずに伝播させる（古い JWT の値で許可しない）。
 */
export async function getAdminContext(): Promise<AdminAuthResult> {
  const result = await getAuthContext();
  if (!result.ok) return result;
  if (!hasRole(result.context, "ADMIN")) {
    return { ok: false, reason: "NOT_ADMIN" };
  }
  return result;
}
