import type { ProductStatus } from "@prisma/client";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";

type ProductStatusBadgeProps = {
  status: ProductStatus;
  /** 非表示の商品なら、元の状態と並べて「非表示」も出す */
  isHidden: boolean;
};

export default function ProductStatusBadge({ status, isHidden }: ProductStatusBadgeProps) {
  const t = useTranslations("ProductStatus");
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge variant={status === "ACTIVE" ? "default" : "secondary"}>{t(status)}</Badge>
      {isHidden && <Badge variant="outline">{t("HIDDEN")}</Badge>}
    </span>
  );
}
