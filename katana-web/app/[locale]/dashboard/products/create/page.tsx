import { getTranslations } from "next-intl/server";

import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import { Card, CardContent } from "@/components/ui/card";
import { requireDashboardContext } from "../../_lib/requireDashboardContext";
import { ProductForm } from "../_components/ProductForm";

/** 自店の商品の登録 */
export default async function CreateProductPage() {
  // 表示の前に、DBの最新状態で認可する。登録先の店舗は、Server Action の側で DB から決める
  await requireDashboardContext();
  const [t, masters] = await Promise.all([getTranslations("ProductForm"), getMarketFilterMasters()]);

  return (
    <div className="space-y-8 py-4 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold">{t("createTitle")}</h1>
        <p className="text-muted-foreground mt-1">{t("createDescription")}</p>
      </div>
      <Card className="max-w-3xl">
        <CardContent>
          <ProductForm masters={masters} />
        </CardContent>
      </Card>
    </div>
  );
}
