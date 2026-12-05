import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { seedMaster } from "./seeds";
import { readInitialAdminConfig, seedInitialAdmin } from "./seeds/initialAdmin";

// ロジェクト全体のエントリーポイント

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const prisma = new PrismaClient({ adapter });

async function main() {
  // 最初の ADMIN の設定は、DB を変える前に検証する（設定の誤りで、マスタだけが入った状態にしない）
  const initialAdmin = readInitialAdminConfig(process.env);

  await seedMaster(prisma);

  if (initialAdmin === null) {
    console.log("最初の ADMIN：KATANA_INITIAL_ADMIN_* が設定されていないので、作りません。");
    return;
  }

  // パスワードとメールアドレスは表示しない
  const result = await seedInitialAdmin(prisma, initialAdmin);
  if (result.status === "SKIPPED_ADMIN_EXISTS") {
    console.log(`最初の ADMIN：ADMIN がすでに ${result.adminCount} 人いるので、作りません。`);
  } else {
    console.log(`最初の ADMIN：運営用の店舗「${initialAdmin.shopName}」と、そこに属する ADMIN を1人作りました。`);
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
    console.log("✅ Master data seeded.");
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
