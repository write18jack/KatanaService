import type { Prisma } from "@prisma/client";

/**
 * このジョブのアップロードの後に、自店のほかの取込が確定しているか。
 * 確定していれば、このファイルは最新の全在庫とは言えないので、全在庫では確定できない。
 * shopId には、認可を通した DB 由来の値だけを渡すこと。
 */
export async function hasNewerCompletedImport(
  client: Pick<Prisma.TransactionClient, "importJob">,
  shopId: string,
  job: { id: string; createdAt: Date },
): Promise<boolean> {
  const count = await client.importJob.count({
    where: { shopId, id: { not: job.id }, status: "COMPLETED", completedAt: { gt: job.createdAt } },
  });
  return count > 0;
}
