import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * 画面の JavaScript の準備（ハイドレーション）が終わったら true。サーバーが送る HTML と、準備が終わるまでは false。
 * パスワードを送るフォームのボタンを、準備が終わるまで押せなくするために使う（docs/PLAN-form-url-leak.md の D1）。
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
