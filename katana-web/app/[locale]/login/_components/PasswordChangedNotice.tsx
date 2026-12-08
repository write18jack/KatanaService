"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";

/**
 * パスワードを変えた後に移ってきたときの案内（docs/PLAN-session-hardening.md の D4）。
 * changePassword（actions/account/changePassword.ts）が、ログアウトの後に `?passwordChanged=1` を付けて移す。
 * 決まった文言を出すだけで、クエリの値は表示しない。クエリは誰でも付けられるので、案内のほかには使わない。
 */
export function PasswordChangedNotice() {
  const t = useTranslations("Login");
  const searchParams = useSearchParams();
  if (searchParams.get("passwordChanged") !== "1") return null;

  return (
    <Alert>
      <AlertDescription>{t("passwordChanged")}</AlertDescription>
    </Alert>
  );
}
