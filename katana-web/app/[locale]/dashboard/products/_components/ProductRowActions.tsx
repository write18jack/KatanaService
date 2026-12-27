"use client";

import type { ProductStatus } from "@prisma/client";
import { Eye, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import MarkSoldDialog from "./MarkSoldDialog";

type ProductRowActionsProps = {
  productId: string;
  productCode: string;
  productTitle: string;
  status: ProductStatus;
};

export default function ProductRowActions({
  productId,
  productCode,
  productTitle,
  status,
}: ProductRowActionsProps) {
  const t = useTranslations("Products.actions");
  return (
    <div className="flex items-center justify-end gap-2">
      {status === "ACTIVE" && (
        <MarkSoldDialog
          productId={productId}
          productCode={productCode}
          productTitle={productTitle}
        />
      )}

      <Button variant="outline" size="icon" asChild>
        <Link href={`/dashboard/products/${productId}`} aria-label={t("detail", { code: productCode })}>
          <Eye className="h-4 w-4" />
        </Link>
      </Button>

      {status === "ACTIVE" && (
        <Button variant="outline" size="icon" asChild>
          <Link href={`/dashboard/products/${productId}/edit`} aria-label={t("edit", { code: productCode })}>
            <Pencil className="h-4 w-4" />
          </Link>
        </Button>
      )}
    </div>
  );
}
