/**
 * Eval runner.
 *
 *   pnpm eval run --budget 0.50     # shop with bugs on, agents, judge, score (costs money)
 *   pnpm eval run --runner claude-code --budget 2   # agents and judge on your Claude subscription
 *   pnpm eval score --run latest    # score an earlier run by hand (free)
 *
 * Options: --bugs all|none|BUG_A,BUG_B   which planted bugs are on (default all)
 *          --runner api|claude-code       paid API (default) or `claude -p` (CLAUDE_BIN)
 *          --judge llm|manual             who matches findings to bugs
 *          --judge-model <id>             default claude-haiku-5-5
 *          --rejudge                      throw away saved verdicts
 *          --thinking-summaries           API runner: readable thinking in the trace
 *          --descriptions v1|v2           findings tool descriptions the agents see (default: current)
 *
 * Every run also saves each agent step to evals/results/<run>/trace.jsonl.
 */
import { claudeCodeAgents, claudeCodeCreateMessage, claudeCreateMessage, claudeVersion, createBudget, DEFAULT_MAX_TURNS, hasPrice, PROMPTS_VERSION, type RunConfig } from "@bughound/agents";
import { openStore, parseDescriptionsVersion } from "@bughound/findings-mcp";
import { createTraceRecorder, runBugHound } from "@bughound/orchestrator";
import { mkdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { judgeAndScore, loadRun, saveRun, selectBugs, type RunRecord } from "./record.ts";
import type { Quality } from "./score.ts";
import { startShop } from "./shop.ts";

const root = resolve(import.meta.dirname, "..", "..");
const dataDir = join(root, "data");
const resultsDir = join(root, "evals", "results");
const db = join(dataDir, "bughound.db");

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    bugs: { type: "string", default: "all" },
    run: { type: "string", default: "latest" },
    judge: { type: "string" },
    runner: { type: "string", default: "api" },
    "judge-model": { type: "string", default: "claude-haiku-5-5" },
    rejudge: { type: "boolean", default: false },
    "thinking-summaries": { type: "boolean", default: false },
    descriptions: { type: "string" },
    port: { type: "string", default: "4200" },
    testers: { type: "string", default: "2" },
    attempts: { type: "string", default: "2" },
    "max-turns": { type: "string", default: String(DEFAULT_MAX_TURNS) },
    model: { type: "string", default: process.env.BUGHOUND_MODEL ?? "claude-haiku-5-5" },
    effort: { type: "string", default: "high" },
    budget: { type: "string", default: process.env.BUGHOUND_BUDGET ?? "0.50" },
  },
});

const command = positionals[0];
if (command !== "run" && command !== "score") {
  console.log(`Käyttö:
  pnpm eval run   [--bugs all|none|BUG_A,BUG_B] [--model id] [--budget 0.50]   koko eval-ajo (maksaa API-kutsuja)
                  [--runner claude-code]                                       ... Claude-tilauksella, ei API-laskua
                  [--descriptions v1|v2]                                       työkalukuvausten versio (oletus: uusin)
  pnpm eval score [--run latest|<ajo>] [--judge manual|llm]                    pisteytä aiempi ajo`);
  process.exit(command ? 1 : 0);
}

const runner = values.runner;
if (runner !== "api" && runner !== "claude-code") throw new Error("--runner must be api or claude-code");

// A run is paid for anyway, so the model judges it; scoring is free unless asked.
const judge = values.judge ?? (command === "run" ? "llm" : "manual");
if (judge !== "llm" && judge !== "manual") throw new Error("--judge must be llm or manual");
if (judge === "llm" && !hasPrice(values["judge-model"])) throw new Error(`Unknown model ${values["judge-model"]}.`);

const record = command === "run" ? await runAgents() : existingRun();
const judged = await judgeAndScore(resultsDir, record, {
  rejudge: values.rejudge,
  ...(judge === "llm" ? { llm: { model: values["judge-model"], createMessage: judgeCall() } } : {}),
});

if (!judged.score) {
  console.log(`
Täytä tuomiot tiedostoon ${relative(root, judged.path)}:
jokaisen löydöksen "bug"-kenttään bugin tunniste (lista tiedoston alussa) tai null, jos se ei ole istutettu bugi.
Aja sitten: pnpm eval score --run ${record.runId}`);
  process.exit(0);
}

const { findings, report, recallByDifficulty } = judged.score;
console.log(`\nAjo ${record.runId} · ${record.bugs.length} bugia päällä · tuomari: ${judged.judgments.judge}`);
print("Testaajien löydökset", findings);
if (report) print("Raportti", report);
const { easy, medium, hard } = recallByDifficulty;
console.log(`Vaikeustasoittain: helpot ${easy.found}/${easy.total}, keskitaso ${medium.found}/${medium.total}, vaikeat ${hard.found}/${hard.total}`);
if (findings.missed.length) console.log(`Löytämättä: ${findings.missed.join(", ")}`);
const cost = record.settings ? `$${record.settings.costUsd.toFixed(3)}` : "ei tiedossa";
console.log(`Agenttien hinta: ${cost} · tuomarin hinta: $${judged.judgments.costUsd.toFixed(4)}`);
if (record.settings?.runner === "claude-code") {
  console.log("Ajettu Claude Codella: hinnat ovat laskennallisia (tilaus), eikä tuloksia saa verrata API-ajoihin.");
}
if (record.settings?.budgetExceeded) console.log("Huom: budjetti loppui kesken, joten tulos ei ole vertailukelpoinen.");

/** How the judge is called: on the subscription when that is what the run used. */
function judgeCall() {
  const subscription = values.runner === "claude-code" || record.settings?.runner === "claude-code";
  return subscription ? claudeCodeCreateMessage() : claudeCreateMessage();
}

function print(name: string, q: Quality) {
  const pct = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)} %`);
  console.log(
    `${name}: recall ${pct(q.recall)} (${q.found.length}/${q.found.length + q.missed.length}), ` +
      `precision ${pct(q.precision)} (${q.correct}/${q.total}), päällekkäisiä ${q.duplicates}`,
  );
}

/** A run that is already saved, or one still only in the database (e.g. the Claude Code demo). */
function existingRun(): RunRecord {
  mkdirSync(dataDir, { recursive: true });
  const store = openStore(db);
  try {
    const runId = values.run === "latest" ? store.latestRunId() : values.run;
    if (!runId) throw new Error("There are no findings to score yet.");
    const saved = loadRun(resultsDir, runId);
    if (saved) return saved;
    const findings = store.listFindings(runId);
    if (!findings.length) throw new Error(`No findings for run ${runId}.`);
    const report = store.getReport(runId);
    const record = { runId, bugs: selectBugs(values.bugs).map((b) => b.id), findings, ...(report ? { report } : {}) };
    saveRun(resultsDir, record);
    return record;
  } finally {
    store.close();
  }
}

async function runAgents(): Promise<RunRecord> {
  const efforts = ["low", "medium", "high", "xhigh", "max"] as const;
  const effort = efforts.find((e) => e === values.effort);
  if (!effort) throw new Error(`--effort must be one of ${efforts.join(", ")}`);
  if (!hasPrice(values.model)) throw new Error(`Unknown model ${values.model}: add its price to packages/agents/src/cost.ts.`);
  const bugs = selectBugs(values.bugs).map((b) => b.id);
  const budget = createBudget(Number(values.budget));
  const testers = Number(values.testers);
  const maxTurns = Number(values["max-turns"]);
  const descriptionsVersion = parseDescriptionsVersion(values.descriptions);

  // Checked before the slow build.
  const version = runner === "claude-code" ? await claudeVersion() : undefined;

  const runId = `eval-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const outputDir = join(dataDir, runId);
  mkdirSync(outputDir, { recursive: true });

  console.log(`Eval ${runId} · ${values.model} (${effort}) · kuvaukset ${descriptionsVersion} · ${bugs.length} bugia päällä · budjetti $${budget.limitUsd.toFixed(2)}`);
  console.log("Rakennetaan Bugikauppa…");
  const shop = await startShop(bugs, Number(values.port));
  const started = Date.now();
  // Claude Code cannot ask for thinking summaries, so the flag is for the API runner only.
  const thinkingDisplay = values["thinking-summaries"] && !version ? ("summarized" as const) : undefined;
  const trace = createTraceRecorder(join(resultsDir, runId), {
    runId,
    runner: version ? "claude-code" : "api",
    ...(version ? { claudeCodeVersion: version } : {}),
    model: values.model,
    effort,
    url: shop.url,
    descriptionsVersion,
    ...(thinkingDisplay ? { thinkingDisplay } : {}),
    bugs,
  });
  const cfg: RunConfig = {
    url: shop.url,
    runId,
    db,
    model: values.model,
    effort,
    maxTurns,
    outputDir,
    headless: true,
    budget,
    descriptionsVersion,
    ...(thinkingDisplay ? { thinkingDisplay } : {}),
    onEvent: (e) => {
      trace.agent(e);
      if (e.type === "done") console.log(`${e.agent} valmis: ${e.reason}, ${e.turns} kierrosta, $${e.total.costUsd.toFixed(3)}`);
    },
  };
  const agents = version ? claudeCodeAgents() : undefined;
  const run = await runBugHound(cfg, {
    testers,
    maxAttempts: Number(values.attempts),
    onEvent: trace.queue,
    ...(agents ? { agents } : {}),
  }).finally(shop.stop);

  const store = openStore(db);
  const findings = store.listFindings(runId);
  const report = store.getReport(runId);
  store.close();
  const record: RunRecord = {
    runId,
    bugs,
    settings: {
      runner: version ? "claude-code" : "api",
      ...(version ? { claudeCodeVersion: version } : {}),
      model: values.model,
      effort,
      testers,
      maxTurns,
      budgetUsd: budget.limitUsd,
      promptsVersion: PROMPTS_VERSION,
      descriptionsVersion,
      ...(thinkingDisplay ? { thinkingDisplay } : {}),
      costUsd: run.costUsd,
      budgetExceeded: budget.exceeded(),
      failedAgents: run.dead.map((d) => d.jobId),
      durationSeconds: Math.round((Date.now() - started) / 1000),
    },
    findings,
    ...(report ? { report } : {}),
  };
  // Saved before judging: the run is paid for even if the judge fails.
  saveRun(resultsDir, record);
  return record;
}
