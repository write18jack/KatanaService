import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * パスワードから作った値（docs/PLAN-session-hardening.md の D3 案 A）。
 * ログインのときに、DB のパスワードのハッシュから作って JWT に入れ、認可のたびに DB のハッシュから作り直して比べる。
 * パスワードを変えるとハッシュが変わるので、それより前にログインしたセッションは、すべて止まる。
 *
 * - 鍵は AUTH_SECRET。値はセッションの情報（/api/auth/session）で本人に見えるが、HMAC なので、
 *   パスワードもハッシュも分からない。JWT は AUTH_SECRET で暗号化されているので、鍵を知らなければ値を入れ替えられない。
 * - 同じ AUTH_SECRET を Auth.js の JWT の暗号化にも使うので、ほかの用途の値と混ざらないよう、ラベルを付けて作る。
 * - ラベルや作り方を変えると、すべてのセッションが止まる（全員がログインし直す）。
 */
const FINGERPRINT_LABEL = "katana:session-password-fingerprint:v1";

/**
 * DB のパスワードのハッシュから、パスワードから作った値を作る。
 * AUTH_SECRET がない（空を含む）ときは例外を投げる（鍵なしで作らない。例外は捕捉せずに伝える）。
 */
export function createPasswordFingerprint(passwordHash: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET が設定されていないため、パスワードから作る値を作れません。");
  }
  return createHmac("sha256", secret).update(`${FINGERPRINT_LABEL}\0${passwordHash}`).digest("base64url");
}

/**
 * セッションの値（fromSession）が、DB から作り直した値（expected）と同じか。
 * セッションの値がない・文字列でない・空のとき（この変更の前にログインしたセッションなど）は、違うとする。
 */
export function isSamePasswordFingerprint(fromSession: unknown, expected: string): boolean {
  if (typeof fromSession !== "string" || fromSession.length === 0) return false;
  const actual = Buffer.from(fromSession);
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}
