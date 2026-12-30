"use client";

import { PackageSearch } from "lucide-react";
import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";

type EmptyStateProps = {
  /** 非表示の商品だけがある店舗では、それを見るリンクを出す */
  hasHidden: boolean;
};

export default function EmptyState({ hasHidden }: EmptyStateProps) {
  const t = useTranslations("Products");
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-20">
      <PackageSearch className="mb-4 h-16 w-16 text-gray-400" />

      <h2 className="text-xl font-semibold">{t("empty.title")}</h2>

      <p className="text-muted-foreground mt-2 text-center">{t("empty.description")}</p>

      <div className="mt-8 flex gap-3">
        <Button asChild>
          <Link href="/dashboard/products/create">{t("create")}</Link>
        </Button>

        <Button variant="outline" asChild>
          <Link href="/dashboard/import">{t("import")}</Link>
        </Button>
      </div>

      {hasHidden && (
        <Button variant="link" asChild className="mt-4">
          <Link href="/dashboard/products?status=HIDDEN">{t("empty.showHidden")}</Link>
        </Button>
      )}
    </div>
  );
}
