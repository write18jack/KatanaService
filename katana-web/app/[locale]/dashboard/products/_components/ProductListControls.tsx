"use client";

import { useRef, useTransition, type FormEvent } from "react";
import { RotateCcw, Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  buildProductListHref,
  hasProductListFilter,
  PRODUCT_LIST_STATUSES,
  PRODUCT_SORTS,
  type ProductListMasters,
  type ProductListParams,
} from "@/lib/products/listParams";

const ALL_VALUE = "ALL";

type ProductListControlsProps = {
  /** サーバーで検証した、今の条件 */
  params: ProductListParams;
  masters: ProductListMasters;
};

/** 商品一覧の検索・絞り込み・並べ替え。URL を変えるだけで、検索はサーバー側（page.tsx）で行う */
export function ProductListControls({ params, masters }: ProductListControlsProps) {
  const t = useTranslations("Products.controls");
  const tField = useTranslations("ProductDetail.fields");
  const tStatus = useTranslations("ProductStatus");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);

  /** 条件を変えたら1ページ目に戻す。入力の途中の検索の文字も一緒に反映する */
  function apply(changes: Partial<ProductListParams>) {
    const q = searchRef.current?.value.trim() ?? params.q;
    startTransition(() => {
      router.push(buildProductListHref({ ...params, q, page: 1, ...changes }), { scroll: false });
    });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    apply({});
  }

  function handleReset() {
    if (searchRef.current) searchRef.current.value = "";
    apply({ q: "", status: null, categoryId: null, swordEraId: null });
  }

  const select = (
    key: "status" | "categoryId" | "swordEraId",
    label: string,
    options: { id: string; name: string }[],
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`product-list-${key}`}>{label}</Label>
      <Select
        value={params[key] ?? ALL_VALUE}
        onValueChange={(value) => apply({ [key]: value === ALL_VALUE ? null : value })}
        disabled={isPending}
      >
        <SelectTrigger id={`product-list-${key}`} className="bg-background w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_VALUE}>{t("all")}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="bg-muted/30 space-y-4 rounded-lg border p-4" aria-busy={isPending}>
      <form onSubmit={handleSubmit} role="search" className="flex gap-2">
        {/* 戻る・進むで条件が変わったら、入力欄も作り直して合わせる */}
        <Input
          key={params.q}
          ref={searchRef}
          name="q"
          type="search"
          defaultValue={params.q}
          aria-label={t("searchLabel")}
          placeholder={t("searchLabel")}
          className="bg-background max-w-md"
        />
        <Button type="submit" disabled={isPending}>
          <Search className="h-4 w-4" />
          {t("search")}
        </Button>
      </form>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {select("status", t("status"), PRODUCT_LIST_STATUSES.map((status) => ({ id: status, name: tStatus(status) })))}
        {select("categoryId", tField("category"), masters.categoryId)}
        {select("swordEraId", tField("swordEra"), masters.swordEraId)}
        <div className="space-y-1.5">
          <Label htmlFor="product-list-sort">{t("sort")}</Label>
          <Select
            value={params.sort}
            onValueChange={(value) => apply({ sort: value as ProductListParams["sort"] })}
            disabled={isPending}
          >
            <SelectTrigger id="product-list-sort" className="bg-background w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRODUCT_SORTS.map((sort) => (
                <SelectItem key={sort} value={sort}>
                  {t(`sorts.${sort}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Button type="button" variant="outline" onClick={handleReset} disabled={isPending || !hasProductListFilter(params)}>
        <RotateCcw className="h-4 w-4" />
        {t("reset")}
      </Button>
    </div>
  );
}
