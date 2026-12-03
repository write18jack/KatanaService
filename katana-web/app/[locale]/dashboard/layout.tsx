import { getAdminContext } from "@/lib/auth/context";
import { DashboardHeader } from "./_components/DashboardHeader";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 「管理」へのリンクを出すかどうかを、JWT ではなく DB の最新の role で決める。
  // これは表示のためだけで、認可は各ページと Server Action の getAdminContext() で行う。
  // レイアウトは画面を移っても描き直されないことがあるので、role が変わっても、再読み込みまでは表示が古いことがある。
  const isAdmin = (await getAdminContext()).ok;

  return (
    <>
      <DashboardHeader isAdmin={isAdmin} />
      <main className="p-6">{children}</main>
    </>
  );
}
