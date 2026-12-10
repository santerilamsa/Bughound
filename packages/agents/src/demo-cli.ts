/**
 * Sets up the free demo: a folder where Claude Code tests the shop with our
 * findings server and Playwright MCP. Each setup starts a new run.
 *
 *   pnpm demo                      # folder ../bughound-demo, shop at localhost:3000
 *   pnpm demo --url http://localhost:3000 --dir C:/somewhere/else
 *
 * Then: cd into the folder, run `claude` and ask it to start testing.
 * See the findings with `pnpm findings`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { demoFiles } from "./demo.ts";

const repo = resolve(import.meta.dirname, "..", "..", "..");
const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    dir: { type: "string", default: join(repo, "..", "bughound-demo") },
  },
});

// pnpm runs scripts in the package folder; resolve --dir from where the user typed the command.
const dir = resolve(process.env.INIT_CWD ?? process.cwd(), values.dir);
if (!relative(repo, dir).startsWith("..")) {
  console.error(`Demokansio ei saa olla repon sisällä (${dir}): Claude Code lukisi repon CLAUDE.md:n, jossa bugit kuvataan.`);
  process.exit(1);
}

const runId = `demo-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const dataDir = join(repo, "data");
const files = demoFiles({ url: values.url, runId, db: join(dataDir, "bughound.db"), outputDir: join(dataDir, runId) });

for (const [name, content] of Object.entries(files)) {
  const path = join(dir, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

console.log(`Demokansio valmis: ${dir}
Ajo: ${runId}

1. Käynnistä kauppa bugit päällä (ks. README) osoitteeseen ${values.url}
2. cd "${dir}"
3. claude   → kirjoita: Aloita testaus
4. Löydökset: pnpm findings`);
