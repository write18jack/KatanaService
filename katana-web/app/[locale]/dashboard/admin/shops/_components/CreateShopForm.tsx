"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { createShop } from "@/actions/admin/createShop";
import { createShopSchema, type CreateShopInput } from "@/actions/validation/admin-schema";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";

const EMPTY_VALUES: CreateShopInput = { name: "", email: "", phone: "", address: "" };

/** 店舗の作成のフォーム。認可と検証は Server Action（createShop）の側でも必ず行う */
export function CreateShopForm() {
  const t = useTranslations("AdminShops.create");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const form = useForm<CreateShopInput>({
    resolver: zodResolver(createShopSchema),
    defaultValues: EMPTY_VALUES,
  });

  function onSubmit(values: CreateShopInput) {
    startTransition(async () => {
      const result = await createShop(values);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(result.success ?? "店舗を作成しました。");
      form.reset(EMPTY_VALUES);
      router.refresh();
    });
  }

  const optionalLabel = (label: string) => t("optionalLabel", { label });

  return (
    <Form {...form}>
      <form method="post" onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("name")}</FormLabel>
              <FormControl>
                <Input {...field} disabled={isPending} autoComplete="off" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{optionalLabel(t("email"))}</FormLabel>
              <FormControl>
                <Input {...field} type="email" disabled={isPending} autoComplete="off" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="phone"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{optionalLabel(t("phone"))}</FormLabel>
              <FormControl>
                <Input {...field} type="tel" disabled={isPending} autoComplete="off" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="address"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{optionalLabel(t("address"))}</FormLabel>
              <FormControl>
                <Input {...field} disabled={isPending} autoComplete="off" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="sm:col-span-2">
          <Button type="submit" disabled={isPending}>
            {isPending ? t("submitting") : t("submit")}
          </Button>
        </div>
      </form>
    </Form>
  );
}
