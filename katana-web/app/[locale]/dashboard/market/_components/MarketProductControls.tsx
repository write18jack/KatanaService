"use client";

import { useRef, useTransition, type FormEvent } from "react";
import { RotateCcw, Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MARKET_FILTER_FIELDS, type MarketFilterMasterOptions } from "@/lib/dashboard/marketFilters";
import { MARKET_FILTER_LABEL_KEYS } from "@/lib/market-products/filterFields";
import {
  buildMarketProductListHref,
  DEFAULT_MARKET_PRODUCT_LIST_PARAMS,
  MARKET_PRODUCT_SORTS,
  MARKET_PRODUCT_STATUSES,
  type MarketProductListParams,
} from "@/lib/market-products/listParams";

const ALL_VALUE = "ALL";

type MarketProductControlsProps = {
  /** サーバーで検証した、今の条件 */
  params: MarketProductListParams;
  masters: MarketFilterMasterOptions;
};

type FilterSelectProps = {
  id: string;
  label: string;
  value: string;
  options: readonly { id: string; name: string }[];
  disabled: boolean;
  onChange: (value: string) => void;
};

function FilterSelect({ id, label, value, options, disabled, onChange }: FilterSelectProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`market-product-${id}`}>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={`market-product-${id}`} className="bg-background w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** 市場の商品の検索・絞り込み・並べ替え。URL を変えるだけで、検証と検索はサーバー側（page.tsx）で行う */
export function MarketProductControls({ params, masters }: MarketProductControlsProps) {
  const t = useTranslations("MarketProducts.controls");
  const tField = useTranslations("ProductDetail.fields");
  const tStatus = useTranslations("ProductStatus");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const qRef = useRef<HTMLInputElement>(null);
  const minPriceRef = useRef<HTMLInputElement>(null);
  const maxPriceRef = useRef<HTMLInputElement>(null);

  function navigate(href: string) {
    startTransition(() => {
      router.push(href, { scroll: false });
    });
  }

  /** 条件を変えたら1ページ目に戻す。入力の途中の品名と価格も一緒に反映する */
  function apply(changes: Partial<MarketProductListParams>) {
    navigate(
      buildMarketProductListHref({
        ...params,
        q: qRef.current?.value.trim() ?? params.q,
        minPrice: minPriceRef.current?.value.trim() ?? params.minPrice,
        maxPrice: maxPriceRef.current?.value.trim() ?? params.maxPrice,
        page: 1,
        ...changes,
      }),
    );
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    apply({});
  }

  /** 並べ替えだけは残す */
  function handleReset() {
    for (const ref of [qRef, minPriceRef, maxPriceRef]) {
      if (ref.current) ref.current.value = "";
    }
    navigate(buildMarketProductListHref({ ...DEFAULT_MARKET_PRODUCT_LIST_PARAMS, sort: params.sort }));
  }

  // key：戻る・進むで条件が変わったら、入力欄も作り直して合わせる
  const priceInput = (id: "minPrice" | "maxPrice", ref: typeof minPriceRef) => (
    <div className="space-y-1.5">
      <Label htmlFor={`market-product-${id}`}>{t(id)}</Label>
      <Input
        key={params[id]}
        ref={ref}
        id={`market-product-${id}`}
        name={id}
        inputMode="numeric"
        autoComplete="off"
        defaultValue={params[id] ?? ""}
        className="bg-background"
      />
    </div>
  );

  return (
    <div className="bg-muted/30 space-y-4 rounded-lg border p-4" aria-busy={isPending}>
      <form onSubmit={handleSubmit} role="search" className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="market-product-q">{t("searchLabel")}</Label>
          <Input
            key={params.q}
            ref={qRef}
            id="market-product-q"
            name="q"
            type="search"
            defaultValue={params.q}
            className="bg-background"
          />
        </div>
        {priceInput("minPrice", minPriceRef)}
        {priceInput("maxPrice", maxPriceRef)}
        <Button type="submit" disabled={isPending} className="justify-self-start">
          <Search className="h-4 w-4" />
          {t("search")}
        </Button>
      </form>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {MARKET_FILTER_FIELDS.map(({ key }) => (
          <FilterSelect
            key={key}
            id={key}
            label={tField(MARKET_FILTER_LABEL_KEYS[key])}
            value={params.filters[key] ?? ALL_VALUE}
            options={[{ id: ALL_VALUE, name: t("all") }, ...masters[key]]}
            disabled={isPending}
            onChange={(value) =>
              apply({ filters: { ...params.filters, [key]: value === ALL_VALUE ? undefined : value } })
            }
          />
        ))}
        <FilterSelect
          id="status"
          label={t("status")}
          value={params.status}
          options={MARKET_PRODUCT_STATUSES.map((status) => ({ id: status, name: tStatus(status) }))}
          disabled={isPending}
          onChange={(value) => apply({ status: value as MarketProductListParams["status"] })}
        />
        <FilterSelect
          id="sort"
          label={t("sort")}
          value={params.sort}
          options={MARKET_PRODUCT_SORTS.map((sort) => ({ id: sort, name: t(`sorts.${sort}`) }))}
          disabled={isPending}
          onChange={(value) => apply({ sort: value as MarketProductListParams["sort"] })}
        />
      </div>

      <Button type="button" variant="outline" onClick={handleReset} disabled={isPending}>
        <RotateCcw className="h-4 w-4" />
        {t("reset")}
      </Button>
    </div>
  );
}
