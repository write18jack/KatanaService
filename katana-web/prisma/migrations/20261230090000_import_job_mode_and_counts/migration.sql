-- CreateEnum
CREATE TYPE "ImportMode" AS ENUM ('FULL', 'PARTIAL');

-- AlterTable
ALTER TABLE "ImportJob" ADD COLUMN     "mode" "ImportMode",
ADD COLUMN     "relistedCount" INTEGER,
ADD COLUMN     "soldCount" INTEGER;
