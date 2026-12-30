import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { redirect } from "@/i18n/navigation";
import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import { getOwnProductForEdit, withCurrentMasters } from "@/lib/products/edit";
import { Card, CardContent } from "@/components/ui/card";
import { requireDashboardContext } from "../../../_lib/requireDashboardContext";
import { ProductForm } from "../../_components/ProductForm";

type EditProductPageProps = {
  params: Promise<{ productId: string }>;
};

/** 自店の販売中の商品の編集。販売済み・非表示の商品は編集できないので、詳細画面へ移す（docs/PLAN-product-management.md の D3） */
export default async function EditProductPage({ params }: EditProductPageProps) {
  const { productId } = await params;
  // 商品の取得前に、DBの最新状態で認可する（shopIdはDB由来）
  const { shopId } = await requireDashboardContext();

  const product = await getOwnProductForEdit(shopId, productId);
  // 他店の商品も、ない商品と同じ扱いにする
  if (!product) {
    notFound();
  }
  if (product.status !== "ACTIVE" || product.deletedAt) {
    return redirect({ href: `/dashboard/products/${product.id}`, locale: await getLocale() });
  }

  const [t, masters] = await Promise.all([getTranslations("ProductForm"), getMarketFilterMasters()]);

  return (
    <div className="space-y-8 py-4 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold">{t("editTitle")}</h1>
        <p className="text-muted-foreground mt-1">{t("editDescription")}</p>
      </div>
      <Card className="max-w-3xl">
        <CardContent>
          <ProductForm
            masters={withCurrentMasters(masters, product.masters)}
            product={{
              id: product.id,
              updatedAt: product.updatedAt.toISOString(),
              values: {
                productCode: product.productCode,
                title: product.title,
                price: product.price === null ? "" : String(product.price),
                categoryId: product.masters.categoryId?.id ?? "",
                swordEraId: product.masters.swordEraId?.id ?? "",
                makerId: product.masters.makerId?.id ?? "",
                appraiserId: product.masters.appraiserId?.id ?? "",
                gradeId: product.masters.gradeId?.id ?? "",
                rankId: product.masters.rankId?.id ?? "",
                periodId: product.masters.periodId?.id ?? "",
                provinceId: product.masters.provinceId?.id ?? "",
                bladeLength: product.bladeLength ?? "",
                curvature: product.curvature ?? "",
              },
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
