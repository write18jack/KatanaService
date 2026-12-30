import { Prisma } from "@prisma/client";
import type { MarketFilters } from "./types";

/**
 * Prismaのquery builder（count/aggregate）で使うwhere断片を組み立てる。
 * 指定されたfilterのみAND条件として適用し、未指定のfilterは無視する。
 *
 * 店舗が非表示にした商品（deletedAt あり。間違えて登録した商品）は、常に除く。
 * 市場の集計はすべてこの関数か marketFilterSql を通すので、条件はこの2か所にだけ置く。
 * 過去の時点の集計からも除き、もともとなかった商品として扱う（docs/PLAN-product-hiding.md の D2）。
 */
export function marketFilterWhere(filters: MarketFilters): Prisma.ProductWhereInput {
  return {
    deletedAt: null,
    ...(filters.categoryId && { categoryId: filters.categoryId }),
    ...(filters.gradeId && { gradeId: filters.gradeId }),
    ...(filters.rankId && { rankId: filters.rankId }),
    ...(filters.periodId && { periodId: filters.periodId }),
    ...(filters.provinceId && { provinceId: filters.provinceId }),
    ...(filters.swordEraId && { swordEraId: filters.swordEraId }),
    ...(filters.makerId && { makerId: filters.makerId }),
    ...(filters.appraiserId && { appraiserId: filters.appraiserId }),
  };
}

/**
 * raw SQL（$queryRaw）に埋め込むfilter断片を組み立てる。
 * marketFilterWhereと同一semantics（非表示の商品は常に除く・未指定は無視・複数指定はAND）。
 * 必ず "AND " で始まるので、呼び出し側では WHERE の条件の後ろに置く。
 * 値はPrisma.sqlのテンプレート補間により必ずparameterized bindとなり、
 * 文字列連結は行わない。呼び出し側のSQLでは別名 "p" のProductを前提とする。
 */
export function marketFilterSql(filters: MarketFilters): Prisma.Sql {
  const conditions: Prisma.Sql[] = [Prisma.sql`p."deletedAt" IS NULL`];

  if (filters.categoryId) conditions.push(Prisma.sql`p."categoryId" = ${filters.categoryId}`);
  if (filters.gradeId) conditions.push(Prisma.sql`p."gradeId" = ${filters.gradeId}`);
  if (filters.rankId) conditions.push(Prisma.sql`p."rankId" = ${filters.rankId}`);
  if (filters.periodId) conditions.push(Prisma.sql`p."periodId" = ${filters.periodId}`);
  if (filters.provinceId) conditions.push(Prisma.sql`p."provinceId" = ${filters.provinceId}`);
  if (filters.swordEraId) conditions.push(Prisma.sql`p."swordEraId" = ${filters.swordEraId}`);
  if (filters.makerId) conditions.push(Prisma.sql`p."makerId" = ${filters.makerId}`);
  if (filters.appraiserId) conditions.push(Prisma.sql`p."appraiserId" = ${filters.appraiserId}`);

  return Prisma.join(conditions, " AND ", "AND ");
}
