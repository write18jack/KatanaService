import type { ProductStatus } from "@prisma/client";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";

type ProductStatusBadgeProps = {
  status: ProductStatus;
};

export default function ProductStatusBadge({ status }: ProductStatusBadgeProps) {
  const t = useTranslations("ProductStatus");
  return <Badge variant={status === "ACTIVE" ? "default" : "secondary"}>{t(status)}</Badge>;
}
