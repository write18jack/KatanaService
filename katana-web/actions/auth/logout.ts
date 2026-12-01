"use server";

import { signOut } from "@/auth";
import { routing } from "@/i18n/routing";

/**
 * ヘッダーなどからのログアウト。今の言語のログイン画面へ移る。
 * locale はリダイレクト先の組み立てにだけ使い、対応ロケール以外は既定ロケールに置き換える
 * （外部の URL や任意のパスへ移らないようにするため）。
 */
export async function logout(locale: string) {
  const target = (routing.locales as readonly string[]).includes(locale) ? locale : routing.defaultLocale;
  await signOut({ redirectTo: `/${target}/login` });
}
