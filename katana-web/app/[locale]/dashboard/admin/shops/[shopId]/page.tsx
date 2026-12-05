import { ChevronLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { getShopDetailForAdmin } from "@/lib/admin/shops";
import { formatJstDateTime } from "@/lib/dashboard/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdminPageContext } from "../../../_lib/requireAdminPageContext";
import { CreateShopUserForm } from "./_components/CreateShopUserForm";

type AdminShopDetailPageProps = {
  params: Promise<{ shopId: string }>;
};

/** 管理者の画面：店舗の詳細と、その店舗のユーザーの一覧と作成 */
export default async function AdminShopDetailPage({ params }: AdminShopDetailPageProps) {
  const { shopId } = await params;
  // 店舗とユーザーの情報を読む前に、DB の最新の role で ADMIN かを確かめる
  await requireAdminPageContext();

  const [t, shop] = await Promise.all([getTranslations("AdminShopDetail"), getShopDetailForAdmin(shopId)]);
  if (!shop) {
    notFound();
  }

  const orNotSet = (value: string | null) => value ?? t("notSet");

  return (
    <div className="space-y-8 py-4 sm:p-8">
      <div className="space-y-2">
        <Button variant="ghost" asChild className="p-0 hover:bg-transparent">
          <Link href="/dashboard/admin/shops">
            <ChevronLeft className="h-4 w-4" />
            <span>{t("backToShops")}</span>
          </Link>
        </Button>
        <h1 className="text-3xl font-bold">{shop.name}</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("shopInfo")}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[max-content_1fr]">
            <dt className="text-muted-foreground">{t("fields.status")}</dt>
            <dd>
              {shop.isActive ? <Badge>{t("active")}</Badge> : <Badge variant="secondary">{t("inactive")}</Badge>}
            </dd>
            <dt className="text-muted-foreground">{t("fields.email")}</dt>
            <dd>{orNotSet(shop.email)}</dd>
            <dt className="text-muted-foreground">{t("fields.phone")}</dt>
            <dd>{orNotSet(shop.phone)}</dd>
            <dt className="text-muted-foreground">{t("fields.address")}</dt>
            <dd>{orNotSet(shop.address)}</dd>
            <dt className="text-muted-foreground">{t("fields.createdAt")}</dt>
            <dd>{formatJstDateTime(shop.createdAt)}</dd>
          </dl>
        </CardContent>
      </Card>

      {!shop.isActive && (
        <Alert>
          <AlertDescription>{t("inactiveNotice")}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t("create.title")}</CardTitle>
          <CardDescription>{t("create.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <CreateShopUserForm shopId={shop.id} />
        </CardContent>
      </Card>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">{t("usersTitle")}</h2>
        {shop.users.length === 0 ? (
          <p className="text-muted-foreground">{t("usersEmpty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.name")}</TableHead>
                <TableHead>{t("columns.email")}</TableHead>
                <TableHead>{t("columns.role")}</TableHead>
                <TableHead>{t("columns.createdAt")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shop.users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">{user.name}</TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>
                    <Badge variant={user.role === "ADMIN" ? "default" : "outline"}>{t(`roles.${user.role}`)}</Badge>
                  </TableCell>
                  <TableCell>{formatJstDateTime(user.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
