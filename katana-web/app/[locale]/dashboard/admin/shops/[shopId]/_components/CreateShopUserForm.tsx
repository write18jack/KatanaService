"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { createShopUser } from "@/actions/admin/createShopUser";
import { createShopUserSchema, type CreateShopUserInput } from "@/actions/validation/admin-schema";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useHydrated } from "@/lib/useHydrated";

const EMPTY_VALUES: CreateShopUserInput = { name: "", email: "", password: "" };

type CreateShopUserFormProps = {
  shopId: string;
};

/** 店舗のユーザーの作成のフォーム。認可と検証は Server Action（createShopUser）の側でも必ず行う */
export function CreateShopUserForm({ shopId }: CreateShopUserFormProps) {
  const t = useTranslations("AdminShopDetail.create");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const isHydrated = useHydrated();

  const form = useForm<CreateShopUserInput>({
    resolver: zodResolver(createShopUserSchema),
    defaultValues: EMPTY_VALUES,
  });

  function onSubmit(values: CreateShopUserInput) {
    startTransition(async () => {
      const result = await createShopUser(shopId, values);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(result.success ?? "ユーザーを作成しました。");
      // 初期パスワードを画面に残さない
      form.reset(EMPTY_VALUES);
      router.refresh();
    });
  }

  return (
    <Form {...form}>
      <form method="post" onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-3">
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
              <FormLabel>{t("email")}</FormLabel>
              <FormControl>
                <Input {...field} type="email" disabled={isPending} autoComplete="off" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("password")}</FormLabel>
              <FormControl>
                <Input {...field} type="password" disabled={isPending} autoComplete="new-password" />
              </FormControl>
              <FormDescription>{t("passwordHint")}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="sm:col-span-3">
          <Button type="submit" disabled={!isHydrated || isPending}>
            {isPending ? t("submitting") : t("submit")}
          </Button>
        </div>
      </form>
    </Form>
  );
}
