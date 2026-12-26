import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getAdminContext, type AuthContext } from "@/lib/auth/context";

/**
 * 管理者の画面（/dashboard/admin 配下）のページで、データを取得する前に呼ぶ認可チェック。
 * DB の最新の role で判定し、成功時は DB 由来のコンテキストを返す。
 * proxy.ts の /dashboard/admin の振り分けは JWT の値なので、認可の根拠にしない。
 * - 未ログイン → ログイン画面
 * - 削除済みユーザー・無効店舗 → アクセス停止画面（requireDashboardContext と同じ）
 * - パスワードが変わった後のセッション（SESSION_REVOKED）→ ログインし直してもらう画面（requireDashboardContext と同じ）
 * - ADMIN でない → /403
 * - DB 障害などの例外は捕捉せずに伝播させる（古い JWT の値で表示しない）
 */
export async function requireAdminPageContext(): Promise<AuthContext> {
  const result = await getAdminContext();
  if (result.ok) return result.context;

  const locale = await getLocale();
  switch (result.reason) {
    case "UNAUTHENTICATED":
      return redirect({ href: "/login", locale });
    case "NOT_ADMIN":
      return redirect({ href: "/403", locale });
    case "SESSION_REVOKED":
      return redirect({ href: "/session-ended", locale });
    default:
      return redirect({ href: "/access-suspended", locale });
  }
}
