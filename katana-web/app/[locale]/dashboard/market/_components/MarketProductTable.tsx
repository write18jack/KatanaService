import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatYen } from "@/lib/dashboard/format";
import type { MarketProductListItem } from "@/lib/market-products/list";

/** 市場の商品の表。状態は検索の条件でそろっているので、列にしない */
export function MarketProductTable({ products }: { products: MarketProductListItem[] }) {
  const t = useTranslations("MarketProducts");
  const tField = useTranslations("ProductDetail.fields");

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tField("title")}</TableHead>
            <TableHead>{tField("price")}</TableHead>
            <TableHead>{tField("category")}</TableHead>
            <TableHead>{tField("swordEra")}</TableHead>
            <TableHead>{tField("maker")}</TableHead>
            <TableHead>{tField("grade")}</TableHead>
            <TableHead>{tField("bladeLength")}</TableHead>
            <TableHead>{t("listedMonth")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {products.map((product) => (
            <TableRow key={product.id}>
              <TableCell className="min-w-48 whitespace-normal">
                <Link
                  href={`/dashboard/market/${product.id}`}
                  className="font-medium break-all underline-offset-4 hover:underline"
                >
                  {product.title}
                </Link>
                {product.isOwn && (
                  <Badge variant="outline" className="ml-2">
                    {t("own")}
                  </Badge>
                )}
              </TableCell>
              <TableCell>{formatYen(product.price)}</TableCell>
              <TableCell>{product.category}</TableCell>
              <TableCell>{product.swordEra}</TableCell>
              <TableCell>{product.maker ?? "—"}</TableCell>
              <TableCell>{product.grade ?? "—"}</TableCell>
              <TableCell>{product.bladeLength === null ? "—" : `${product.bladeLength} cm`}</TableCell>
              <TableCell>{product.listedMonth ?? "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
