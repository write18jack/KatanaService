"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { relistProduct } from "@/actions/products/relistProduct";

type RelistDialogProps = {
  productId: string;
  productCode: string;
  productTitle: string;
};

export default function RelistDialog({
  productId,
  productCode,
  productTitle,
}: RelistDialogProps) {
  const t = useTranslations("Relist");
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const handleConfirm = () => {
    startTransition(async () => {
      const result = await relistProduct(productId);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(t("success"));
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline">{t("submit")}</Button>
      </AlertDialogTrigger>

      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("title")}</AlertDialogTitle>

          <AlertDialogDescription>
            {t("productCode", { value: productCode })}
            <br />
            {t("productTitle", { value: productTitle })}
            <br />
            {t("note")}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>{t("cancel")}</AlertDialogCancel>

          <AlertDialogAction onClick={handleConfirm} disabled={isPending}>
            {isPending ? t("submitting") : t("submit")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
