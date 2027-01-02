import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  // next dev が AGENTS.md を自動で作らないようにする（AI ツール向けの決まりは CLAUDE.md にまとめる）
  agentRules: false,
  experimental: {
    // Next.js の版は docs/PLAN-dependency-update.md に沿って上げるので、AGENTS.md への更新の案内も止める
    agentUpgrade: false,
    serverActions: {
      // Excel/CSVインポートのファイルアップロードのため既定の1MBから引き上げ
      bodySizeLimit: "10mb",
    },
  },
};

export default withNextIntl(nextConfig);
