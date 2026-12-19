// Replays a saved run as if it were running now: writes its trace lines into a
// new folder under data/ at the pace they were recorded (or faster), so the
// live view can be tried and filmed without paid model calls.
//
//   pnpm --filter @bughound/dashboard replay <run folder or trace.jsonl> [--speed 10] [--from <seq>]
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { speed: { type: "string", default: "10" }, from: { type: "string", default: "0" } },
});
const root = resolve(import.meta.dirname, "..", "..", "..");
const source = positionals[0] && resolve(process.env.INIT_CWD ?? process.cwd(), positionals[0]);
if (!source || !existsSync(source)) {
  console.error("Anna tallennetun ajon kansio tai sen trace.jsonl.");
  process.exit(1);
}
const tracePath = statSync(source).isDirectory() ? join(source, "trace.jsonl") : source;
const sourceDir = dirname(tracePath);
const speed = Number(values.speed);
// Lines up to --from are written at once: the run is joined half way.
const from = Number(values.from);

const [headerText, ...lineTexts] = readFileSync(tracePath, "utf8").split("\n").filter(Boolean);
const runId = `replay-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const outDir = join(root, "data", runId);
mkdirSync(outDir, { recursive: true });
const header = { ...JSON.parse(headerText), runId, startedAt: new Date().toISOString() };
writeFileSync(join(outDir, "trace.jsonl"), `${JSON.stringify(header)}\n`);
console.log(`Toistetaan ${basename(sourceDir)} → data/${runId} (${speed}× nopeudella)`);
console.log(`Live-näkymä: http://localhost:3001/live/${runId}`);

const start = Date.now();
const firstAt = lineTexts.length ? JSON.parse(lineTexts.find((t) => JSON.parse(t).seq > from) ?? lineTexts[0]).at : 0;
for (const text of lineTexts) {
  const line = JSON.parse(text);
  if (line.seq > from) {
    const due = start + (line.at - firstAt) / speed;
    const wait = due - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }
  // Screenshots go first, as the recorder saves them before the line.
  for (const shot of line.event?.screenshots ?? []) {
    mkdirSync(dirname(join(outDir, shot)), { recursive: true });
    if (existsSync(join(sourceDir, shot))) copyFileSync(join(sourceDir, shot), join(outDir, shot));
  }
  appendFileSync(join(outDir, "trace.jsonl"), `${text}\n`);
}
console.log(`Valmis: ${lineTexts.length} riviä ${((Date.now() - start) / 1000).toFixed(0)} sekunnissa.`);
