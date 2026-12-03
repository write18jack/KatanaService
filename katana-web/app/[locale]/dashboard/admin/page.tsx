import { getTranslations } from "next-intl/server";
import { requireAdminPageContext } from "../_lib/requireAdminPageContext";

/** 管理者の画面の入口。店舗・ユーザーの管理への導線は、後の Step で加える */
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
    </div>
  );
}
