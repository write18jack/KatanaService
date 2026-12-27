"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { createProduct } from "@/actions/products/createProduct";
import { createProductSchema, type ProductFormValues } from "@/actions/validation/product-schema";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link, useRouter } from "@/i18n/navigation";
import type { MarketFilterKey, MarketFilterMasterOptions } from "@/lib/dashboard/marketFilters";

const EMPTY_VALUES: ProductFormValues = {
  productCode: "",
  title: "",
  price: "",
  categoryId: "",
  swordEraId: "",
  makerId: "",
  appraiserId: "",
  gradeId: "",
  rankId: "",
  periodId: "",
  provinceId: "",
  bladeLength: "",
  curvature: "",
};

/** Select は空文字の選択肢を持てないので、「未設定」を表す値を使う */
const NOT_SET = "NOT_SET";

const MASTER_FIELDS: { key: MarketFilterKey; label: string; required?: boolean }[] = [
  { key: "categoryId", label: "category", required: true },
  { key: "swordEraId", label: "swordEra", required: true },
  { key: "makerId", label: "maker" },
  { key: "appraiserId", label: "appraiser" },
  { key: "gradeId", label: "grade" },
  { key: "rankId", label: "rank" },
  { key: "periodId", label: "period" },
  { key: "provinceId", label: "province" },
];

type TextFieldKey = "productCode" | "title" | "price" | "bladeLength" | "curvature";

type ProductFormProps = {
  masters: MarketFilterMasterOptions;
};

/** 商品の登録のフォーム。認可と検証は Server Action（createProduct）の側でも必ず行う */
export function ProductForm({ masters }: ProductFormProps) {
  const t = useTranslations("ProductForm");
  const tField = useTranslations("ProductDetail.fields");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(createProductSchema),
    defaultValues: EMPTY_VALUES,
  });

  function onSubmit(values: ProductFormValues) {
    startTransition(async () => {
      const result = await createProduct(values);
      if (result.error !== undefined) {
        toast.error(result.error);
        return;
      }
      toast.success(t("created"));
      router.push(`/dashboard/products/${result.productId}`);
    });
  }

  const textField = (
    name: TextFieldKey,
    { required = false, unit, inputMode }: { required?: boolean; unit?: string; inputMode?: "numeric" | "decimal" } = {},
  ) => {
    const label = unit ? t("labelWithUnit", { label: tField(name), unit }) : tField(name);
    return (
      <FormField
        control={form.control}
        name={name}
        render={({ field }) => (
          <FormItem className="content-start">
            <FormLabel>{required ? t("requiredLabel", { label }) : label}</FormLabel>
            <FormControl>
              <Input {...field} disabled={isPending} autoComplete="off" inputMode={inputMode} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    );
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2">
        {textField("productCode", { required: true })}
        {textField("title", { required: true })}
        {textField("price", { unit: t("yen"), inputMode: "numeric" })}
        {MASTER_FIELDS.map(({ key, label, required }) => (
          <FormField
            key={key}
            control={form.control}
            name={key}
            render={({ field }) => (
              <FormItem className="content-start">
                <FormLabel>{required ? t("requiredLabel", { label: tField(label) }) : tField(label)}</FormLabel>
                <Select
                  value={field.value}
                  onValueChange={(value) => field.onChange(value === NOT_SET ? "" : value)}
                  disabled={isPending}
                >
                  <FormControl>
                    <SelectTrigger ref={field.ref} onBlur={field.onBlur} className="w-full">
                      <SelectValue placeholder={required ? t("select") : t("notSet")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {!required && <SelectItem value={NOT_SET}>{t("notSet")}</SelectItem>}
                    {masters[key].map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        ))}
        {textField("bladeLength", { unit: "cm", inputMode: "decimal" })}
        {textField("curvature", { unit: "cm", inputMode: "decimal" })}
        <div className="flex gap-3 sm:col-span-2">
          <Button type="submit" disabled={isPending}>
            {isPending ? t("submitting") : t("create")}
          </Button>
          <Button type="button" variant="outline" asChild>
            <Link href="/dashboard/products">{t("cancel")}</Link>
          </Button>
        </div>
      </form>
    </Form>
  );
}
