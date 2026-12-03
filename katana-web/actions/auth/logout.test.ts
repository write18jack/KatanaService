import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({
  signOut: vi.fn(),
}));

import { signOut } from "@/auth";
import { logout } from "./logout";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("logout", () => {
  it.each([
    ["ja", "/ja/login"],
    ["en", "/en/login"],
  ])("%s ロケールでは、その言語のログイン画面へ移る", async (locale, target) => {
    await logout(locale);

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith({ redirectTo: target });
  });

  it.each(["fr", "", "/evil", "https://example.com", "ja/../admin"])(
    "対応外のロケール %j は既定ロケール（ja）のログイン画面へ移る",
    async (locale) => {
      await logout(locale);

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(signOut).toHaveBeenCalledWith({ redirectTo: "/ja/login" });
    },
  );
});
