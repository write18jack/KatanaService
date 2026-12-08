import Credentials from "next-auth/providers/credentials";
import type { NextAuthConfig } from "next-auth";
import { loginSchema } from "@/types/login-form";
import { getUserFromDb } from "@/data/user";
import { UserRole } from "@prisma/client";
import { isWithinSessionLifetime } from "@/lib/auth/sessionLifetime";

// 認証ロジックだけをまとめる
export default {
  session: { strategy: "jwt" },

  providers: [
    // ここではプロバイダーを空にするか、検証なしの定義のみにする
    // Credentials({
    //   credentials: { username: {}, password: {} },
    //   authorize: async (credentials) => {
    //     const { username, password } =
    //       await loginSchema.parseAsync(credentials);
    //     const user = await getUserFromDb(username, password);
    //     if (!user) throw new Error("ユーザー名かパスワードが違います。");
    //     return user;
    //   },
    // }),
  ],
  callbacks: {
    // // role に応じたリダイレクト処理
    // authorized({ auth, request: { nextUrl } }) {
    //   const isLoggedIn = !!auth?.user;
    //   const isAdmin = auth?.user?.role === "admin";

    //   // 例: 管理者専用ページへのアクセス制限
    //   if (nextUrl.pathname.startsWith("/dashboard/admin")) {
    //     return isLoggedIn && isAdmin;
    //   }
    //   return isLoggedIn;
    // },
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role;
        // Prisma で KatanaRequest を作成する際、applicantId に
        // session.user.id を割り当てる必要があるためuser.id を token に持たせる
        token.id = user.id;
        token.shopId = user.shopId; // token に shopId を持たせる
        // ログインした時刻。iat は署名し直すたびに新しくなるので、ログインからの最長期間はこれで数える
        token.authTime = Date.now();
        // パスワードから作った値（D3）。getAuthContext() が DB のハッシュから作り直して比べる。ここでは比べない
        token.passwordFingerprint = user.passwordFingerprint;
        return token;
      }
      // ログインからの最長期間（docs/PLAN-session-hardening.md の D2）を過ぎた JWT と、
      // ログインした時刻を持たない JWT（この変更の前に発行されたもの。D5）は無効にする。
      // null を返すと Auth.js が Cookie を消し、proxy がログイン画面へ移す。
      // ここでは DB を読まない（この callback が例外を投げると、Auth.js が Cookie を消すため）。
      if (!isWithinSessionLifetime(token.authTime, Date.now())) {
        return null;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role as UserRole;
        session.user.id = token.id as string; // token から session.user に id を渡す
        session.user.shopId = token.shopId as string; // token から session.user に shopId を渡す
        // getAuthContext() は auth() の戻り値（このセッション）しか読めないので、ここで渡す。
        // /api/auth/session で本人に見えるが、HMAC なので、パスワードもハッシュも分からない
        session.user.passwordFingerprint = token.passwordFingerprint;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
