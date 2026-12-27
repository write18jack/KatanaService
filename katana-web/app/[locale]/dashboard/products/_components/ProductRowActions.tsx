"use client";

import type { ProductStatus } from "@prisma/client";
import { Eye, Pencil } from "lucide-react";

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
        <Link href={`/dashboard/products/${productId}`}>
          <Eye className="h-4 w-4" />
        </Link>
      </Button>

      <Button variant="outline" size="icon" asChild>
        <Link href={`/dashboard/products/${productId}/edit`}>
          <Pencil className="h-4 w-4" />
        </Link>
      </Button>
    </div>
  );
}
