import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";

type ProductPaginationProps = {
  /** そのページの URL */
  buildHref: (page: number) => string;
  page: number;
  totalPages: number;
};

export default function ProductPagination({ buildHref, page, totalPages }: ProductPaginationProps) {
  const t = useTranslations("Products.pagination");
  if (totalPages <= 1) return null;

  const pageButton = (target: number, label: string) =>
    target >= 1 && target <= totalPages ? (
      <Button variant="outline" asChild>
        <Link href={buildHref(target)}>{label}</Link>
      </Button>
    ) : (
      <Button variant="outline" disabled>
        {label}
      </Button>
    );

  return (
    <nav aria-label={t("label")} className="flex items-center justify-end gap-2">
      {pageButton(page - 1, t("previous"))}
      <span className="text-sm">
        {page} / {totalPages}
      </span>
      {pageButton(page + 1, t("next"))}
    </nav>
  );
}
