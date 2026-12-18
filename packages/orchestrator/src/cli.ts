/**
 * Runs one BugHound test run from the command line: the planner makes a test
 * plan, then every area of it becomes a tester job in the queue.
 *
 *   pnpm agents --url http://localhost:3000 --testers 2
 *
 * --testers is how many testers run at the same time, not how many areas are
 * tested: every area of the plan is. Costs real money: every turn is a Claude
 * API call, so --budget caps what one run may spend (default $0.50).
 * Every step is saved to data/<run>/trace.jsonl; --thinking-summaries asks the
 * API for readable thinking in it (visibility only, the model thinks the same).
 * --descriptions v1|v2 picks the findings tool descriptions (default: current).
 */
import { createBudget, DEFAULT_MAX_TURNS, hasPrice, type AgentEvent, type RunConfig, type Usage } from "@bughound/agents";
import { openStore, parseDescriptionsVersion } from "@bughound/findings-mcp";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { runBugHound } from "./bughound.ts";
import type { QueueEvent } from "./queue.ts";
import { RunFailedError } from "./run.ts";
import { createTraceRecorder } from "./trace.ts";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    testers: { type: "string", default: "2" },
    attempts: { type: "string", default: "2" },
    "max-turns": { type: "string", default: String(DEFAULT_MAX_TURNS) },
    model: { type: "string", default: process.env.BUGHOUND_MODEL ?? "claude-opus-5-5" },
    effort: { type: "string", default: "high" },
    budget: { type: "string", default: process.env.BUGHOUND_BUDGET ?? "0.50" },
    headed: { type: "boolean", default: false },
    "thinking-summaries": { type: "boolean", default: false },
    descriptions: { type: "string" },
  },
});

const efforts = ["low", "medium", "high", "xhigh", "max"] as const;
const effort = efforts.find((e) => e === values.effort);
if (!effort) throw new Error(`--effort must be one of ${efforts.join(", ")}`);
if (!hasPrice(values.model)) throw new Error(`Unknown model ${values.model}: add its price to packages/agents/src/cost.ts.`);

const budget = createBudget(Number(values.budget));
const descriptionsVersion = parseDescriptionsVersion(values.descriptions);

const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const dataDir = resolve(import.meta.dirname, "..", "..", "..", "data");
const outputDir = join(dataDir, runId);
mkdirSync(outputDir, { recursive: true });

const thinkingDisplay = values["thinking-summaries"] ? ("summarized" as const) : undefined;
const trace = createTraceRecorder(outputDir, {
  runId,
  runner: "api",
  model: values.model,
  effort,
  url: values.url,
  descriptionsVersion,
  ...(thinkingDisplay ? { thinkingDisplay } : {}),
});

const cfg: RunConfig = {
  url: values.url,
  runId,
  db: join(dataDir, "bughound.db"),
  model: values.model,
  effort,
  maxTurns: Number(values["max-turns"]),
  outputDir,
  headless: !values.headed,
  budget,
  descriptionsVersion,
  ...(thinkingDisplay ? { thinkingDisplay } : {}),
  onEvent: (e) => {
    trace.agent(e);
    logAgent(e);
  },
};

console.log(`Ajo ${runId} · ${cfg.model} (${effort}) · ${cfg.url} · kuvaukset ${descriptionsVersion} · budjetti ${usd(budget.limitUsd)}`);

const run = await runBugHound(cfg, {
  testers: Number(values.testers),
  maxAttempts: Number(values.attempts),
  onEvent: (e) => {
    trace.queue(e);
    logQueue(e);
  },
  onPlan: (areas) => console.log(`\nTestisuunnitelma: ${areas.join(", ")}\n`),
}).catch((err: unknown) => {
  console.error(`Ajo epäonnistui: ${err instanceof Error ? err.message : err}`);
  if (err instanceof RunFailedError) console.error(`Hinta yhteensä: ${usd(err.costUsd)}`);
  process.exit(1);
});

const store = openStore(cfg.db);
const findings = store.listFindings(runId);
const report = store.getReport(runId);
store.close();

console.log(`\n=== ${findings.length} löydöstä ===`);
for (const f of findings) console.log(`- [${f.severity}] ${f.title} (${f.agentId}) ${f.url}`);
if (report) {
  console.log(`\n=== Raportti: ${report.bugs.length} eri bugia ===\n${report.summary}`);
  for (const b of report.bugs) console.log(`- [${b.severity}] ${b.title} (löydökset ${b.findingIds.join(", ")})`);
}
for (const d of run.dead) console.log(`✗ ${d.jobId} epäonnistui ${d.attempts} kertaa: ${d.error}`);
const failedPart = run.failedCostUsd ? ` (josta kaatuneet yritykset ${usd(run.failedCostUsd)})` : "";
console.log(`\nHinta yhteensä: ${usd(run.costUsd)}${failedPart} · tiedostot: ${outputDir}`);
if (budget.exceeded()) console.log(`Budjetti ${usd(budget.limitUsd)} tuli täyteen: osa agenteista lopetti kesken (valmis: budget).`);

function logQueue(e: QueueEvent) {
  if (e.type === "job_failed") {
    console.log(`${e.jobId.padEnd(9)} ✗ yritys ${e.attempt} kaatui: ${e.error}${e.willRetry ? " · yritetään uudelleen" : ""}`);
  } else if (e.type === "job_started" && e.attempt > 1) {
    console.log(`${e.jobId.padEnd(9)} ↻ yritys ${e.attempt}`);
  }
}

function logAgent(e: AgentEvent) {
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
