/**
 * Runs one BugHound test run from the command line: the planner makes a test
 * plan, then testers explore its areas in parallel. Until the orchestrator
 * exists (step 3) this is the way to try the agents.
 *
 *   pnpm agents --url http://localhost:3000 --testers 2
 *
 * Costs real money: every turn is a Claude API call.
 */
import { openStore } from "@bughound/findings-mcp";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { hasPrice, type Usage } from "./cost.ts";
import type { AgentEvent } from "./loop.ts";
import { runPlanner, runTester, type RunConfig } from "./roles.ts";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    testers: { type: "string", default: "1" },
    "max-turns": { type: "string", default: "40" },
    model: { type: "string", default: process.env.BUGHOUND_MODEL ?? "claude-opus-5-5" },
    effort: { type: "string", default: "high" },
    headed: { type: "boolean", default: false },
  },
});

const efforts = ["low", "medium", "high", "xhigh", "max"] as const;
const effort = efforts.find((e) => e === values.effort);
if (!effort) throw new Error(`--effort must be one of ${efforts.join(", ")}`);
if (!hasPrice(values.model)) throw new Error(`Unknown model ${values.model}: add its price to src/cost.ts.`);

const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const dataDir = resolve(import.meta.dirname, "..", "..", "..", "data");
const outputDir = join(dataDir, runId);
mkdirSync(outputDir, { recursive: true });

const cfg: RunConfig = {
  url: values.url,
  runId,
  db: join(dataDir, "bughound.db"),
  model: values.model,
  effort,
  maxTurns: Number(values["max-turns"]),
  outputDir,
  headless: !values.headed,
  onEvent: log,
};

console.log(`Ajo ${runId} · ${cfg.model} (${effort}) · ${cfg.url}`);

const planner = await runPlanner(cfg);
const store = openStore(cfg.db);
const plan = store.getTestPlan(runId);
if (!plan) {
  console.error(`Suunnittelija ei tallentanut testisuunnitelmaa (${planner.reason}).`);
  process.exit(1);
}

const areas = plan.areas.slice(0, Number(values.testers));
console.log(`\nTestisuunnitelma: ${plan.areas.map((a) => a.id).join(", ")}. Testataan: ${areas.map((a) => a.id).join(", ")}\n`);

const testers = await Promise.all(areas.map((area, i) => runTester(cfg, `tester-${i + 1}`, area.id)));

const findings = store.listFindings(runId);
store.close();
const total = [planner, ...testers].reduce((sum, r) => sum + r.usage.costUsd, 0);

console.log(`\n=== ${findings.length} löydöstä ===`);
for (const f of findings) console.log(`- [${f.severity}] ${f.title} (${f.agentId}) ${f.url}`);
console.log(`\nHinta yhteensä: ${usd(total)} · tiedostot: ${outputDir}`);

function log(e: AgentEvent) {
  const who = e.agent.padEnd(9);
  switch (e.type) {
    case "tool_call":
      console.log(`${who} → ${e.tool} ${short(JSON.stringify(e.input))}`);
      break;
    case "tool_result":
      if (e.isError) console.log(`${who}   ✗ ${short(e.text)}`);
      break;
    case "text":
      console.log(`${who} 💬 ${short(e.text, 300)}`);
      break;
    case "done":
      console.log(`${who} valmis: ${e.reason}, ${e.turns} kierrosta, ${usd(e.total.costUsd)} ${cache(e.total)}`);
      break;
  }
}

function short(text: string, max = 140) {
  const one = text.replace(/\s+/g, " ");
  return one.length > max ? `${one.slice(0, max)}…` : one;
}

function usd(n: number) {
  return `$${n.toFixed(3)}`;
}

function cache(u: Usage) {
  const read = u.cacheReadTokens;
  const all = u.inputTokens + u.cacheWriteTokens + read;
  return all ? `(välimuistista ${Math.round((100 * read) / all)} %)` : "";
}
