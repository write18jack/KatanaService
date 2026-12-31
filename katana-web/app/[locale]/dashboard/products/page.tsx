import { getTranslations } from "next-intl/server";

import { getMarketFilterMasters } from "@/lib/dashboard/marketFilterMasters";
import type { RawSearchParams } from "@/lib/dashboard/marketFilters";
import { getOwnProductList, hasHiddenProducts } from "@/lib/products/list";
import { buildProductListHref, hasProductListFilter, parseProductListParams } from "@/lib/products/listParams";
import { requireDashboardContext } from "../_lib/requireDashboardContext";
import EmptyState from "./_components/EmptyState";
import { ProductListControls } from "./_components/ProductListControls";
import ProductPagination from "./_components/ProductPagination";
import ProductTable from "./_components/ProductTable";
import ProductToolbar from "./_components/ProductToolbar";

type ProductsPageProps = {
  searchParams: Promise<RawSearchParams>;
};

export default async function ProductsPage({ searchParams }: ProductsPageProps) {
  // 商品の取得前に、DBの最新状態で認可する（shopIdはDB由来）
  const { shopId } = await requireDashboardContext();

  const [t, rawSearchParams, { categoryId, swordEraId }] = await Promise.all([
    getTranslations("Products"),
    searchParams,
    getMarketFilterMasters(),
  ]);
  const masters = { categoryId, swordEraId };
  const params = parseProductListParams(rawSearchParams, masters);
  const { products, total, page, totalPages } = await getOwnProductList(shopId, params);

  // 条件がないのに0件なら、まだ商品がない（非表示の商品だけがある場合を含む）
  const hasNoProducts = total === 0 && !hasProductListFilter(params);

  return (
    <main className="space-y-6 p-8">
      <ProductToolbar />

      {hasNoProducts ? (
        <EmptyState hasHidden={await hasHiddenProducts(shopId)} />
      ) : (
        <>
          <ProductListControls params={params} masters={masters} />
          <p className="text-muted-foreground text-sm" role="status">
            {total === 0 ? t("noMatch") : t("total", { count: total })}
          </p>
          {total > 0 && <ProductTable products={products} />}
          <ProductPagination
            buildHref={(target) => buildProductListHref({ ...params, page: target })}
            page={page}
            totalPages={totalPages}
          />
        </>
      )}
    </main>
  );
}
