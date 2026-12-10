import type { NextConfig } from "next";

const config: NextConfig = {
  // The e2e build with every bug on goes to its own folder (see playwright.config.ts).
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // Stop `next dev` from writing AGENTS.md files into the app.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
