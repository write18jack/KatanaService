import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireDashboardContext } from "../_lib/requireDashboardContext";
import { ChangePasswordForm } from "./_components/ChangePasswordForm";

/** 自分のアカウント（ログインしているすべてのユーザー）：パスワードの変更 */
export default async function AccountPage() {
  // 表示の前に、DB の最新の状態で認可する（ユーザーがいて、所属店舗が有効なこと。role は問わない）
  await requireDashboardContext();
  const t = await getTranslations("Account");

  return (
    <div className="space-y-8 py-4 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground mt-1">{t("description")}</p>
      </div>

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>{t("password.title")}</CardTitle>
          <CardDescription>{t("password.description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <Alert>
            <AlertDescription>{t("password.sessionNotice")}</AlertDescription>
          </Alert>
          <ChangePasswordForm />
        </CardContent>
      </Card>
    </div>
  );
}
