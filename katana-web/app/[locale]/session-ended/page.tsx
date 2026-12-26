import { KeyRound, LogOut } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { logoutFromSessionEnded } from "./actions";

/**
 * パスワードが変わった後のセッション（getAuthContext() の SESSION_REVOKED）向けの、ログインし直してもらう画面
 * （docs/PLAN-session-hardening.md の D3）。
 * ログイン画面へ送ると、JWT が残っているので proxy が /dashboard へ戻し、ループする。そのため、アクセス停止画面と同じく、
 * ダッシュボードの外に置き、認可や DB 参照は行わない。Cookie は Server Action でしか消せないので、ログアウトのボタンを置く。
 */
export default async function SessionEndedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "SessionEnded" });

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-4">
      <div className="max-w-xl space-y-6 text-center">
        <div className="flex justify-center">
          <KeyRound className="text-muted-foreground h-16 w-16" />
        </div>
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("description")}</p>
        <form action={logoutFromSessionEnded.bind(null, locale)} className="flex justify-center">
          <Button variant="outline" type="submit" className="gap-2">
            <LogOut className="size-4" />
            {t("logout")}
          </Button>
        </form>
      </div>
    </div>
  );
}
