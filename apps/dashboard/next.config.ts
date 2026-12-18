import type { NextConfig } from "next";

const config: NextConfig = {
  // Stop `next dev` from writing AGENTS.md files into the app.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The trace reader is TypeScript source in the workspace.
  transpilePackages: ["@bughound/orchestrator"],
};

export default config;
