/** Builds and starts Bugikauppa with exactly the given bugs on. */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { plantedBugs } from "./bugs.ts";

const shopDir = resolve(import.meta.dirname, "..", "..", "apps", "bugikauppa");

/** Every flag is set explicitly, so one left on in the shell or in .env.local cannot leak into a run. */
export function shopEnv(enabled: readonly string[], base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base, NEXT_DIST_DIR: ".next-eval" };
  // The shop needs no API credentials.
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  for (const { id } of plantedBugs) env[`NEXT_PUBLIC_${id}`] = enabled.includes(id) ? "1" : "0";
  return env;
}

export interface Shop {
  url: string;
  stop(): Promise<void>;
}

export async function startShop(enabled: readonly string[], port: number): Promise<Shop> {
  const url = `http://localhost:${port}`;
  // Testing some other application that happens to listen there would give nonsense scores.
  if (await answers(url)) throw new Error(`Something is already running at ${url}; stop it or pass --port.`);

  const next = createRequire(join(shopDir, "package.json")).resolve("next/dist/bin/next");
  const env = shopEnv(enabled);
  const run = (args: string[]) => spawn(process.execPath, [next, ...args], { cwd: shopDir, env, stdio: ["ignore", "ignore", "inherit"] });

  const [code] = await once(run(["build"]), "exit");
  if (code !== 0) throw new Error(`Building the shop failed (exit code ${code}).`);

  const server = run(["start", "--port", String(port)]);
  const stop = async () => {
    if (server.exitCode !== null || server.signalCode !== null) return;
    const exited = once(server, "exit");
    server.kill();
    await exited;
  };
  for (let waited = 0; !(await answers(url)); waited += 250) {
    if (server.exitCode !== null || waited > 60_000) {
      await stop();
      throw new Error(`The shop did not start at ${url}.`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return { url, stop };
}

const answers = (url: string) =>
  fetch(url, { signal: AbortSignal.timeout(2000) }).then(
    () => true,
    () => false,
  );
