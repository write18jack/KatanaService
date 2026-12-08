/**
 * ログインからの最長期間（docs/PLAN-session-hardening.md の D2：7日）。
 * Auth.js の maxAge（使わない期間の上限。既定30日）とは別のもの。JWT は使われるたびに期限が延びるので、
 * 使い続けていても、ログインからこの期間を過ぎたら無効にする。
 */
export const SESSION_MAX_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * ログインした時刻が、今より先でも許す幅（サーバーの時計のわずかなずれのため）。
 * これより先の時刻は、最長期間を延ばしてしまうので無効にする。
 */
export const CLOCK_SKEW_TOLERANCE_MS = 60 * 1000;

/**
 * JWT に入れた、ログインした時刻（ミリ秒）が、ログインからの最長期間の内にあるか。
 * 時刻がない・有限の数でないとき（この変更の前に発行された JWT など。D5）は、無効とする。
 */
export function isWithinSessionLifetime(authTime: unknown, now: number): boolean {
  if (typeof authTime !== "number" || !Number.isFinite(authTime)) return false;
  if (authTime > now + CLOCK_SKEW_TOLERANCE_MS) return false;
  return now - authTime < SESSION_MAX_LIFETIME_MS;
}
