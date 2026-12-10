/**
 * Starts the shop in dev mode with every planted bug on, for trying the bugs
 * yourself or for the Claude Code demo:
 *
 *   pnpm dev:bugit            # http://localhost:3000
 *   pnpm dev:bugit --port 3005
 *
 * Builds into its own folder, so it never mixes with the clean `pnpm dev`.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import * as flags from "../src/bugs.config.ts";

const env: NodeJS.ProcessEnv = { ...process.env, NEXT_DIST_DIR: ".next-bugit" };
for (const name of Object.keys(flags)) env[`NEXT_PUBLIC_${name}`] = "1";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const child = spawn(process.execPath, [next, "dev", ...process.argv.slice(2)], { env, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
