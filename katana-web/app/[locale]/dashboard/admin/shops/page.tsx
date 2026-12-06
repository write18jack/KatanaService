import { ChevronLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { listShopsForAdmin } from "@/lib/admin/shops";
import { formatCount, formatJstDateTime } from "@/lib/dashboard/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdminPageContext } from "../../_lib/requireAdminPageContext";
import { CreateShopForm } from "./_components/CreateShopForm";

/** 管理者の画面：店舗の一覧と作成 */
export default async function AdminShopsPage() {
  // 店舗の一覧を読む前に、DB の最新の role で ADMIN かを確かめる
  await requireAdminPageContext();

  const [t, shops] = await Promise.all([getTranslations("AdminShops"), listShopsForAdmin()]);

  return (
    <div className="space-y-8 py-4 sm:p-8">
      <div className="space-y-2">
        <Button variant="ghost" asChild className="p-0 hover:bg-transparent">
          <Link href="/dashboard/admin">
            <ChevronLeft className="h-4 w-4" />
            <span>{t("backToAdmin")}</span>
          </Link>
        </Button>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("description")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("create.title")}</CardTitle>
          <CardDescription>{t("create.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <CreateShopForm />
        </CardContent>
      </Card>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">{t("listTitle")}</h2>
        {shops.length === 0 ? (
          <p className="text-muted-foreground">{t("empty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.name")}</TableHead>
                <TableHead>{t("columns.status")}</TableHead>
                <TableHead className="text-right">{t("columns.users")}</TableHead>
                <TableHead>{t("columns.createdAt")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shops.map((shop) => (
                <TableRow key={shop.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/dashboard/admin/shops/${encodeURIComponent(shop.id)}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {shop.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {shop.isActive ? (
                      <Badge>{t("active")}</Badge>
                    ) : (
                      <Badge variant="secondary">{t("inactive")}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">{formatCount(shop.userCount)}</TableCell>
                  <TableCell>{formatJstDateTime(shop.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
