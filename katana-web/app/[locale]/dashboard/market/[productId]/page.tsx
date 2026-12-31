import { ChevronLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatYen } from "@/lib/dashboard/format";
import { getMarketProductDetail } from "@/lib/market-products/detail";
import { requireDashboardContext } from "../../_lib/requireDashboardContext";
import ProductStatusBadge from "../../products/_components/ProductStatusBadge";

type MarketProductDetailPageProps = {
  params: Promise<{ productId: string }>;
};

/** 市場の商品の詳細。どの店舗の商品かが分かるものと、価格の履歴は表示しない（docs/PLAN-market-product-search.md の D2・D6） */
export default async function MarketProductDetailPage({ params }: MarketProductDetailPageProps) {
  const { productId } = await params;
  // 商品の取得前に、DBの最新状態で認可する（shopIdはDB由来）
  const { shopId } = await requireDashboardContext();

  const [t, tDetail, product] = await Promise.all([
    getTranslations("MarketProducts"),
    getTranslations("ProductDetail"),
    getMarketProductDetail(shopId, productId),
  ]);
  // 非表示の商品と無効な店舗の商品も、ない商品と同じ扱いにする
  if (!product) {
    notFound();
  }

  const isSold = product.status === "SOLD";
  const fields: [label: string, value: string | null][] = [
    [tDetail("fields.price"), product.price === null ? null : formatYen(product.price)],
    [tDetail("fields.category"), product.category],
    [tDetail("fields.swordEra"), product.swordEra],
    [tDetail("fields.maker"), product.maker],
    [tDetail("fields.appraiser"), product.appraiser],
    [tDetail("fields.grade"), product.grade],
    [tDetail("fields.rank"), product.rank],
    [tDetail("fields.period"), product.period],
    [tDetail("fields.province"), product.province],
    [tDetail("fields.bladeLength"), product.bladeLength === null ? null : `${product.bladeLength} cm`],
    [tDetail("fields.curvature"), product.curvature === null ? null : `${product.curvature} cm`],
    [t("listedMonth"), product.listedMonth],
  ];
  if (isSold) {
    fields.push([t("soldMonth"), product.soldMonth]);
  }

  return (
    <div className="space-y-8 py-4 sm:p-8">
      <div className="space-y-2">
        <Button variant="ghost" asChild className="p-0 hover:bg-transparent">
          <Link href="/dashboard/market">
            <ChevronLeft className="h-4 w-4" />
            <span>{t("backToList")}</span>
          </Link>
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold break-all">{product.title}</h1>
            <ProductStatusBadge status={product.status} isHidden={false} />
            {product.isOwn && <Badge variant="outline">{t("own")}</Badge>}
          </div>
          {product.isOwn && (
            <Button variant="outline" asChild>
              <Link href={`/dashboard/products/${product.id}`}>{t("openOwn")}</Link>
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{tDetail("productInfo")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[max-content_1fr]">
            {fields.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="break-all">{value ?? tDetail("notSet")}</dd>
              </div>
            ))}
          </dl>
          {isSold && <p className="text-muted-foreground text-sm">{t("soldPriceNote")}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
