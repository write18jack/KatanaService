"use client";

import { Settings, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

type DashboardHeaderProps = {
  /** DB の最新の role が ADMIN か（サーバー側で判定した値）。表示のためだけに使う */
  isAdmin: boolean;
};

export function DashboardHeader({ isAdmin }: DashboardHeaderProps) {
  const t = useTranslations("Header");
  return (
    <header className="flex items-center justify-between border-b px-6 py-4">
      <h1 className="text-xl font-bold">
        <Link href="/dashboard" className="hover:opacity-80">
          Katana Dashboard
        </Link>
      </h1>

      <div className="flex items-center gap-4">
        {isAdmin && (
          <Button variant="ghost" asChild className="gap-2">
            <Link href="/dashboard/admin">
              <Settings className="size-4" />
              {t("admin")}
            </Link>
          </Button>
        )}
        {/* 自分のアカウント（パスワードの変更）。ログインしているすべてのユーザーに出す */}
        <Button variant="ghost" asChild className="gap-2">
          <Link href="/dashboard/account">
            <UserRound className="size-4" />
            {t("account")}
          </Link>
        </Button>
        <LogoutButton />
      </div>
    </header>
  );
}
