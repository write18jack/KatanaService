import { DefaultSession } from "next-auth";
import { UserRole } from "@prisma/client";

declare module "next-auth" {
  interface User {
    id: string;
    name: string;
    email?: string | null;
    role: UserRole;
    shopId: string;
  }

  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      role: UserRole;
      shopId: string;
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
  }
}
