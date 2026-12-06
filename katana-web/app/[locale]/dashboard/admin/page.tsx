import { Store } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdminPageContext } from "../_lib/requireAdminPageContext";

/** 管理者の画面の入口 */
export default async function AdminPage() {
  // 表示の前に、DB の最新の role で ADMIN かを確かめる
  await requireAdminPageContext();
  const t = await getTranslations("Admin");

  return (
    <div className="space-y-8 py-4 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground mt-1">{t("description")}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link href="/dashboard/admin/shops" className="block">
          <Card className="hover:bg-muted/50 h-full transition-colors">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Store className="h-5 w-5" />
                {t("shopsLink")}
              </CardTitle>
              <CardDescription>{t("shopsLinkDescription")}</CardDescription>
            </CardHeader>
          </Card>
        </Link>
      </div>
    </div>
  );
}
