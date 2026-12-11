/**
 * Prints the findings of a run: by default the run that reported most recently.
 *
 *   pnpm findings
 *   pnpm findings --run demo-2026-12-10T18-30-00-000Z
 */
import { openStore } from "@bughound/findings-mcp";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { run: { type: "string" } } });
const db = join(resolve(import.meta.dirname, "..", "..", ".."), "data", "bughound.db");
if (!existsSync(db)) {
  console.log("Löydöksiä ei ole vielä: tietokantaa ei ole luotu.");
  process.exit(0);
}

const store = openStore(db);
const runId = values.run ?? store.latestRunId();
if (!runId) {
  console.log("Löydöksiä ei ole vielä.");
  process.exit(0);
}

const findings = store.listFindings(runId);
const report = store.getReport(runId);
store.close();

console.log(`Ajo ${runId}: ${findings.length} löydöstä\n`);
for (const f of findings) {
  console.log(`#${f.id} [${f.severity}] ${f.title}`);
  console.log(`   ${f.url}`);
  f.steps.forEach((step, i) => console.log(`   ${i + 1}. ${step}`));
  console.log(`   Odotettu: ${f.expected}`);
  console.log(`   Todellinen: ${f.actual}\n`);
}

if (report) {
  console.log(`Raportti: ${report.bugs.length} eri bugia. ${report.summary}`);
  for (const b of report.bugs) console.log(`- [${b.severity}] ${b.title} (löydökset ${b.findingIds.map((id) => `#${id}`).join(", ")})`);
}
