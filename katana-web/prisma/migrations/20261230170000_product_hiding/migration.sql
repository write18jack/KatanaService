-- AlterEnum
ALTER TYPE "ProductHistoryAction" ADD VALUE 'RESTORE';

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "deletedAt" TIMESTAMP(3);
