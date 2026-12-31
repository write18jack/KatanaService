import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import type { RawSearchParams } from "@/lib/dashboard/marketFilters";
import { MARKET_FILTER_LABEL_KEYS } from "@/lib/market-products/filterFields";
import { getMarketProductList } from "@/lib/market-products/list";
import { buildMarketProductListHref, parseMarketProductListParams } from "@/lib/market-products/listParams";
import { requireDashboardContext } from "../_lib/requireDashboardContext";
import ProductPagination from "../products/_components/ProductPagination";
import { MarketProductControls } from "./_components/MarketProductControls";
import { MarketProductTable } from "./_components/MarketProductTable";

type MarketProductsPageProps = {
  searchParams: Promise<RawSearchParams>;
};

/** 市場の商品の検索（docs/PLAN-market-product-search.md）。どの店舗の商品かが分かるものは表示しない */
export default async function MarketProductsPage({ searchParams }: MarketProductsPageProps) {
  // 商品の取得前に、DBの最新状態で認可する（shopIdはDB由来）
  const { shopId } = await requireDashboardContext();

  const [t, tField, rawSearchParams, masters] = await Promise.all([
    getTranslations("MarketProducts"),
    getTranslations("ProductDetail.fields"),
    searchParams,
    getMarketFilterMasters(),
  ]);
  const { params, invalidKeys } = parseMarketProductListParams(rawSearchParams, masters);
  const { products, total, page, totalPages } = await getMarketProductList(shopId, params);

  const invalidFields = invalidKeys.map((key) =>
    key === "minPrice" || key === "maxPrice" ? t(`controls.${key}`) : tField(MARKET_FILTER_LABEL_KEYS[key]),
  );

  return (
    <div className="space-y-6 py-4 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground mt-1">{t("description")}</p>
      </div>

      {invalidFields.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>{t("invalidConditions", { fields: invalidFields.join(" / ") })}</AlertDescription>
        </Alert>
      )}

      <MarketProductControls params={params} masters={masters} />

      <div className="space-y-1">
        <p className="text-muted-foreground text-sm" role="status">
          {total === 0 ? t("noMatch") : t("total", { count: total })}
        </p>
        {params.status === "SOLD" && <p className="text-muted-foreground text-sm">{t("soldPriceNote")}</p>}
      </div>

      {products.length > 0 && <MarketProductTable products={products} />}
      <ProductPagination
        buildHref={(target) => buildMarketProductListHref({ ...params, page: target })}
        page={page}
        totalPages={totalPages}
      />
    </div>
  );
}
