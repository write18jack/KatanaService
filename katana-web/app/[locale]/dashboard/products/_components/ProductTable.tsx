"use client";

import { useTranslations } from "next-intl";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import ProductRow, { type ProductRowData } from "./ProductRow";

type ProductTableProps = {
  products: ProductRowData[];
};

export default function ProductTable({ products }: ProductTableProps) {
  const t = useTranslations("Products.columns");

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("productCode")}</TableHead>
            <TableHead>{t("title")}</TableHead>
            <TableHead>{t("price")}</TableHead>
            <TableHead>{t("status")}</TableHead>
            <TableHead className="text-right">{t("actions")}</TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          {products.map((product) => (
            <ProductRow key={product.id} product={product} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
