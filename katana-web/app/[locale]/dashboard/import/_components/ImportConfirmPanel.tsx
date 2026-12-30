"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ImportMode } from "@prisma/client";
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { confirmImport } from "@/actions/product-import/confirm";
import { FormError } from "@/components/form-error";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { ImportPreview } from "@/lib/product-import/preview";
import ImportPlanSummary from "./ImportPlanSummary";

type Props = {
  importJobId: string;
  preview: ImportPreview;
  /** 取り込める行が1件もない */
  disabled?: boolean;
};

const count = (n: number) => n.toLocaleString("ja-JP");

export default function ImportConfirmPanel({ importJobId, preview, disabled }: Props) {
  // 間違えると市場の集計まで狂うので、最初はどちらも選ばない
  const [mode, setMode] = useState<ImportMode>();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const fullBlockers = [
    preview.unreadableRowNumbers.length > 0 &&
      `商品コードが読めない行があります（行番号: ${preview.unreadableRowNumbers.slice(0, 10).join("、")}${
        preview.unreadableRowNumbers.length > 10 ? ` ほか${count(preview.unreadableRowNumbers.length - 10)}行` : ""
      }）。どの商品の行か分からないため、ファイルを直してもう一度アップロードしてください。`,
    preview.hasNewerImport &&
      "アップロードの後に別の取込が確定しています。最新のファイルをもう一度アップロードしてください。",
  ].filter((message) => message !== false);
  const canUseFull = fullBlockers.length === 0;

  // 画面を読み直して「全在庫」を選べなくなったときは、選んでいない状態として扱う
  const selectedMode = mode === "FULL" && !canUseFull ? undefined : mode;
  const plan = selectedMode && preview[selectedMode];

  const options: { value: ImportMode; label: string; description: string; blockers: string[] }[] = [
    {
      value: "FULL",
      label: "全在庫",
      description: "今あるすべての在庫が載っているファイル。載っていない販売中の商品は、販売済み（SOLD）になります。",
      blockers: fullBlockers,
    },
    {
      value: "PARTIAL",
      label: "追加・更新だけ",
      description: "在庫の一部だけが載っているファイル。載っていない商品は変わりません。",
      blockers: [],
    },
  ];

  const submit = () => {
    if (!selectedMode || !plan) return;
    setError(undefined);
    startTransition(async () => {
      const result = await confirmImport(importJobId, { mode: selectedMode, planKey: plan.planKey });
      setIsDialogOpen(false);
      if (result.error) {
        setError(result.error);
        if (result.planChanged) router.refresh();
        return;
      }
      toast.success(result.success ?? "取込を確定しました。");
      router.refresh();
    });
  };

  return (
    <section className="space-y-4 rounded-lg border p-4">
      <fieldset className="space-y-3" disabled={isPending || disabled}>
        <legend className="mb-3 text-lg font-semibold">このファイルの種類を選んでください</legend>
        {options.map((option) => {
          const blocked = option.blockers.length > 0;
          return (
            <label
              key={option.value}
              className="has-checked:border-primary flex items-start gap-3 rounded-md border p-3 has-disabled:opacity-70"
            >
              <input
                type="radio"
                name="import-mode"
                className="mt-1"
                value={option.value}
                checked={selectedMode === option.value}
                disabled={blocked}
                onChange={() => {
                  setMode(option.value);
                  setError(undefined);
                }}
              />
              <span className="space-y-1">
                <span className="block font-medium">{option.label}</span>
                <span className="text-muted-foreground block text-sm">{option.description}</span>
                {option.blockers.map((message) => (
                  <span key={message} className="text-destructive block text-sm">
                    選べません：{message}
                  </span>
                ))}
              </span>
            </label>
          );
        })}
      </fieldset>

      {disabled && <p className="text-muted-foreground text-sm">取り込める行がありません。</p>}
      {plan && <ImportPlanSummary plan={plan} />}

      <Button
        onClick={() => (plan && plan.sold.length > 0 ? setIsDialogOpen(true) : submit())}
        disabled={isPending || disabled || !plan}
      >
        {isPending ? "確定中..." : "この内容で取り込む"}
      </Button>
      <FormError title="エラー" message={error} />

      {plan && (
        <AlertDialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{count(plan.sold.length)}件の商品が販売済み（SOLD）になります</AlertDialogTitle>
              <AlertDialogDescription>
                販売中の{count(plan.activeCount)}件のうち、ファイルに載っていない{count(plan.sold.length)}
                件を販売済みにします。販売日時は、取り込んだ時刻になります。
              </AlertDialogDescription>
            </AlertDialogHeader>
            {plan.isLargeSold && (
              <p className="text-destructive flex gap-2 text-sm font-medium" role="alert">
                <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
                販売中の商品の半分以上が販売済みになります。一部の商品だけのファイルではありませんか？
              </p>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isPending}>戻る</AlertDialogCancel>
              <AlertDialogAction
                onClick={(event) => {
                  // 結果が返るまで、ダイアログを閉じない
                  event.preventDefault();
                  submit();
                }}
                disabled={isPending}
              >
                {isPending ? "確定中..." : `${count(plan.sold.length)}件を販売済みにして取り込む`}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </section>
  );
}
