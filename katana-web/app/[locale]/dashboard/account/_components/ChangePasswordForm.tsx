"use client";

import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { changePassword } from "@/actions/account/changePassword";
import { changePasswordSchema, type ChangePasswordInput } from "@/actions/validation/account-schema";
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

const EMPTY_VALUES: ChangePasswordInput = { currentPassword: "", newPassword: "", confirmPassword: "" };

/** 本人のパスワードの変更のフォーム。認可と検証は Server Action（changePassword）の側でも必ず行う */
export function ChangePasswordForm() {
  const t = useTranslations("Account.password");
  // 変えた後は、ログアウトして今の言語のログイン画面へ移る（Server Action の側で移る）
  const locale = useLocale();
  const [isPending, startTransition] = useTransition();
  const isHydrated = useHydrated();

  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: EMPTY_VALUES,
  });

  function onSubmit(values: ChangePasswordInput) {
    startTransition(async () => {
      // 成功したときは、Server Action がログイン画面へ移すので、ふつうはここから先へ戻らない
      const result = await changePassword(values, locale);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(result.success ?? t("success"));
      // パスワードを画面に残さない
      form.reset(EMPTY_VALUES);
    });
  }

  return (
    <Form {...form}>
      <form method="post" onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
        <FormField
          control={form.control}
          name="currentPassword"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("currentPassword")}</FormLabel>
              <FormControl>
                <Input {...field} type="password" disabled={isPending} autoComplete="current-password" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="newPassword"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("newPassword")}</FormLabel>
              <FormControl>
                <Input {...field} type="password" disabled={isPending} autoComplete="new-password" />
              </FormControl>
              <FormDescription>{t("newPasswordHint")}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="confirmPassword"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("confirmPassword")}</FormLabel>
              <FormControl>
                <Input {...field} type="password" disabled={isPending} autoComplete="new-password" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div>
          <Button type="submit" disabled={!isHydrated || isPending}>
            {isPending ? t("submitting") : t("submit")}
          </Button>
        </div>
      </form>
    </Form>
  );
}
