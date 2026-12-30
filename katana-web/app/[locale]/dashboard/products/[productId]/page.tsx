import { ChevronLeft, Pencil } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { formatJstDateTime, formatYen } from "@/lib/dashboard/format";
import { getOwnProductDetail, PRODUCT_HISTORY_LIMIT } from "@/lib/products/detail";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireDashboardContext } from "../../_lib/requireDashboardContext";
import MarkSoldDialog from "../_components/MarkSoldDialog";
import ProductStatusBadge from "../_components/ProductStatusBadge";
import ProductVisibilityDialog from "../_components/ProductVisibilityDialog";
import RelistDialog from "../_components/RelistDialog";

type ProductDetailPageProps = {
  params: Promise<{ productId: string }>;
};

/** 自店の商品の詳細と、価格の履歴・変更の履歴（docs/PLAN-product-management.md の D6） */
export default async function ProductDetailPage({ params }: ProductDetailPageProps) {
  const { productId } = await params;
  // 商品の取得前に、DBの最新状態で認可する（shopIdはDB由来）
  const { shopId } = await requireDashboardContext();

  const [t, product] = await Promise.all([
    getTranslations("ProductDetail"),
    getOwnProductDetail(shopId, productId),
  ]);
  // 他店の商品も、ない商品と同じ扱いにする
  if (!product) {
    notFound();
  }

  const fields: [label: string, value: string | null][] = [
    [t("fields.productCode"), product.productCode],
    [t("fields.price"), product.price === null ? null : formatYen(product.price)],
    [t("fields.category"), product.category],
    [t("fields.swordEra"), product.swordEra],
    [t("fields.maker"), product.maker],
    [t("fields.appraiser"), product.appraiser],
    [t("fields.grade"), product.grade],
    [t("fields.rank"), product.rank],
    [t("fields.period"), product.period],
    [t("fields.province"), product.province],
    [t("fields.bladeLength"), product.bladeLength === null ? null : `${product.bladeLength} cm`],
    [t("fields.curvature"), product.curvature === null ? null : `${product.curvature} cm`],
    [t("fields.listedAt"), formatJstDateTime(product.listedAt)],
    [t("fields.updatedAt"), formatJstDateTime(product.updatedAt)],
  ];
  if (product.status === "SOLD") {
    fields.push([t("fields.soldAt"), formatJstDateTime(product.soldAt)]);
  }

  const isHidden = product.deletedAt !== null;
  if (isHidden) {
    fields.push([t("fields.hiddenAt"), formatJstDateTime(product.deletedAt)]);
  }
  const dialogProps = { productId: product.id, productCode: product.productCode, productTitle: product.title };

  return (
    <div className="space-y-8 py-4 sm:p-8">
      <div className="space-y-2">
        <Button variant="ghost" asChild className="p-0 hover:bg-transparent">
          <Link href="/dashboard/products">
            <ChevronLeft className="h-4 w-4" />
            <span>{t("backToProducts")}</span>
          </Link>
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold break-all">{product.title}</h1>
            <ProductStatusBadge status={product.status} isHidden={isHidden} />
          </div>
          {isHidden ? (
            <ProductVisibilityDialog operation="restore" {...dialogProps} />
          ) : (
            <div className="flex flex-wrap gap-2">
              {product.status === "ACTIVE" ? (
                <>
                  <Button asChild>
                    <Link href={`/dashboard/products/${product.id}/edit`}>
                      <Pencil className="h-4 w-4" />
                      {t("edit")}
                    </Link>
                  </Button>
                  <MarkSoldDialog {...dialogProps} />
                </>
              ) : (
                <RelistDialog {...dialogProps} />
              )}
              <ProductVisibilityDialog operation="hide" {...dialogProps} />
            </div>
          )}
        </div>
        {isHidden && (
          <p className="bg-muted rounded-md border p-3 text-sm" role="status">
            {t("hiddenNotice")}
          </p>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("productInfo")}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[max-content_1fr]">
            {fields.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="break-all">{value ?? t("notSet")}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">{t("priceHistory.title")}</h2>
          <p className="text-muted-foreground mt-1 text-sm">{t("latest", { count: PRODUCT_HISTORY_LIMIT })}</p>
        </div>
        {product.priceChanges.length === 0 ? (
          <p className="text-muted-foreground">{t("priceHistory.empty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("priceHistory.changedAt")}</TableHead>
                <TableHead>{t("priceHistory.oldPrice")}</TableHead>
                <TableHead>{t("priceHistory.newPrice")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {product.priceChanges.map((change) => (
                <TableRow key={change.id}>
                  <TableCell>{formatJstDateTime(change.changedAt)}</TableCell>
                  <TableCell>{formatYen(change.oldPrice)}</TableCell>
                  <TableCell>{formatYen(change.newPrice)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">{t("history.title")}</h2>
          <p className="text-muted-foreground mt-1 text-sm">{t("latest", { count: PRODUCT_HISTORY_LIMIT })}</p>
        </div>
        {product.changes.length === 0 ? (
          <p className="text-muted-foreground">{t("history.empty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("history.createdAt")}</TableHead>
                <TableHead>{t("history.action")}</TableHead>
                <TableHead>{t("history.changedBy")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {product.changes.map((change) => (
                <TableRow key={change.id}>
                  <TableCell>{formatJstDateTime(change.createdAt)}</TableCell>
                  <TableCell>
                    {t(`history.actions.${change.action}`)}
                    {change.statusChange && (
                      <p className="text-muted-foreground text-xs">
                        {t(`history.statusChange.${change.statusChange.to}`, {
                          previousSoldAt: formatJstDateTime(change.statusChange.previousSoldAt) ?? t("notSet"),
                        })}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>{change.changedByName ?? t("history.unknownUser")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
