"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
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
import { hideProduct, restoreProduct } from "@/actions/products/productVisibility";

const OPERATIONS = {
  hide: { namespace: "HideProduct", action: hideProduct, Icon: EyeOff },
  restore: { namespace: "RestoreProduct", action: restoreProduct, Icon: Eye },
} as const;

type ProductVisibilityDialogProps = {
  operation: keyof typeof OPERATIONS;
  productId: string;
  productCode: string;
  productTitle: string;
};

/** 間違えて登録した商品を非表示にする／非表示の商品を表示に戻す */
export default function ProductVisibilityDialog({
  operation,
  productId,
  productCode,
  productTitle,
}: ProductVisibilityDialogProps) {
  const { namespace, action, Icon } = OPERATIONS[operation];
  const t = useTranslations(namespace);
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const handleConfirm = () => {
    startTransition(async () => {
      const result = await action(productId);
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
        <Button variant="outline">
          <Icon className="h-4 w-4" />
          {t("submit")}
        </Button>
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
        {operation === "hide" && <p className="text-destructive text-sm font-medium">{t("warning")}</p>}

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
