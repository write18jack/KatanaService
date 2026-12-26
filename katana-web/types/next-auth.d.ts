import { DefaultSession } from "next-auth";
import { UserRole } from "@prisma/client";

declare module "next-auth" {
  interface User {
    id: string;
    name: string;
    email?: string | null;
    role: UserRole;
    shopId: string;
    /**
     * パスワードから作った値（lib/auth/passwordFingerprint.ts）。ログインのときに、DB のパスワードのハッシュから作る。
     * session callback の session.user もこの型を通るので、省略できる形にする（値のないセッションは getAuthContext() が止める）
     */
    passwordFingerprint?: string;
  }

  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      role: UserRole;
      shopId: string;
      /** パスワードから作った値。getAuthContext() が DB のハッシュから作り直した値と比べる。この変更の前のセッションにはない */
      passwordFingerprint?: string;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: UserRole;
    shopId: string;
    /** ログインした時刻（ミリ秒）。ログインからの最長期間に使う。この変更の前に発行された JWT にはない */
    authTime?: number;
    /** パスワードから作った値。ログインのときだけ入れる。この変更の前に発行された JWT にはない */
    passwordFingerprint?: string;
  }
}
