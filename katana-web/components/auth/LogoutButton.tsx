"use client";

import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logout } from "@/actions/auth/logout";
import { useLocale, useTranslations } from "next-intl";

export function LogoutButton() {
  const t = useTranslations("Auth");
  // ログアウト後は、今の言語のログイン画面へ移る
  const locale = useLocale();
  return (
    <form action={logout.bind(null, locale)}>
      <Button variant="outline" type="submit" className="gap-2">
        <LogOut className="size-4" />
        {t("logout")}
      </Button>
    </form>
  );
}
