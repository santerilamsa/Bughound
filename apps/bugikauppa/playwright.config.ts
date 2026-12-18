import { defineConfig, devices } from "@playwright/test";
import { BUGS_PORT, CLEAN_PORT } from "./e2e/ports.ts";
import * as flags from "./src/bugs.config.ts";

// E2E tests run against production builds on their own ports, so they never
// clash with `pnpm dev` on port 3000. The ports are unusual on purpose, and an
// already running server is never reused: if a port is taken by some other
// app, the run fails loudly instead of testing the wrong application.
// - "puhdas" (clean): every bug flag off; the shop must work correctly.
// - "bugit": every bug flag on; each planted bug must really show up.
// The builds go to separate folders so they do not overwrite each other.
const CI = !!process.env.CI;

// Both builds set every flag explicitly, so a flag left on in the shell or in
// .env.local can never leak into the clean build.
const bugEnv = (value: "0" | "1") =>
  Object.fromEntries(Object.keys(flags).map((name) => [`NEXT_PUBLIC_${name}`, value]));

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    locale: "fi-FI",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "puhdas",
      testIgnore: "bugit/**",
      use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${CLEAN_PORT}` },
    },
    {
      name: "bugit",
      testMatch: "bugit/**/*.spec.ts",
      use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${BUGS_PORT}` },
    },
  ],
  webServer: [
    {
      command: `pnpm build && pnpm exec next start --port ${CLEAN_PORT}`,
      url: `http://localhost:${CLEAN_PORT}`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: bugEnv("0"),
    },
    {
      command: `pnpm build && pnpm exec next start --port ${BUGS_PORT}`,
      url: `http://localhost:${BUGS_PORT}`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: { ...bugEnv("1"), NEXT_DIST_DIR: ".next-bugit" },
    },
  ],
});
