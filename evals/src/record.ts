/**
 * What is saved of one eval run, under evals/results/<runId>/:
 *   run.json        how the run was made and everything the agents reported
 *   judgments.json  which planted bug each finding describes
 *   score.json      the numbers
 *   trace.jsonl     every step of every agent (see @bughound/orchestrator trace.ts),
 *                   with screenshots/ next to it
 */
import type { Finding, Report } from "@bughound/findings-mcp";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { plantedBugs, type PlantedBug } from "./bugs.ts";
import { llmJudge, manualJudgments, parseJudgments, UNJUDGED, verdictsOf, type Judgments, type LlmJudgeOptions } from "./judge.ts";
import { score, type Score } from "./score.ts";

export interface RunRecord {
  runId: string;
  /** Ids of the bugs that were on. */
  bugs: string[];
  /** How the agents were run; absent for runs that were scored afterwards. */
  settings?: {
    /** "api" is our own agent loop, "claude-code" is `claude -p`; do not compare scores across them. */
    runner: "api" | "claude-code";
    claudeCodeVersion?: string;
    model: string;
    effort: string;
    testers: number;
    maxTurns: number;
    budgetUsd: number;
    promptsVersion: string;
    /** Findings tool descriptions the agents saw; absent in runs made before it could be chosen (all v2). */
    descriptionsVersion?: string;
    /** "summarized" when thinking summaries were asked for (API runner). */
    thinkingDisplay?: string;
    costUsd: number;
    /** True when the budget ran out, so agents stopped early. */
    budgetExceeded: boolean;
    /** Agents that failed every attempt. */
    failedAgents: string[];
    durationSeconds: number;
  };
  findings: Finding[];
  report?: Report;
}

/** "all", "none" or a comma-separated list of bug ids; returned in answer key order. */
export function selectBugs(spec: string): PlantedBug[] {
  if (spec === "all") return [...plantedBugs];
  if (spec === "none") return [];
  const ids = spec.split(",").map((s) => s.trim());
  const unknown = ids.filter((id) => !plantedBugs.some((b) => b.id === id));
  if (unknown.length) throw new Error(`Unknown bug: ${unknown.join(", ")}.`);
  return plantedBugs.filter((b) => ids.includes(b.id));
}

const write = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

export function saveRun(resultsDir: string, record: RunRecord) {
  const dir = join(resultsDir, record.runId);
  mkdirSync(dir, { recursive: true });
  write(join(dir, "run.json"), record);
}

export function loadRun(resultsDir: string, runId: string): RunRecord | undefined {
  const path = join(resultsDir, runId, "run.json");
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as RunRecord) : undefined;
}

export interface Judged {
  judgments: Judgments;
  /** The judgments file. */
  path: string;
  /** Absent while a human still has to fill in verdicts. */
  score?: Score;
}

/**
 * Scores a saved run. An existing judgments file is used as it is (so verdicts
 * corrected by hand stay), unless `rejudge`. Without a model the file is left
 * for a human to fill in.
 */
export async function judgeAndScore(
  resultsDir: string,
  record: RunRecord,
  opts: { llm?: LlmJudgeOptions; rejudge?: boolean } = {},
): Promise<Judged> {
  const dir = join(resultsDir, record.runId);
  const path = join(dir, "judgments.json");
  const enabled = selectBugs(record.bugs.join(",") || "none");

  let judgments: Judgments;
  if (existsSync(path) && !opts.rejudge) {
    judgments = parseJudgments(readFileSync(path, "utf8"));
  } else {
    judgments = opts.llm ? await llmJudge(record.findings, enabled, opts.llm) : manualJudgments(record.findings, enabled);
    mkdirSync(dir, { recursive: true });
    write(path, judgments);
  }

  if (judgments.judgments.some((j) => j.bug === UNJUDGED)) return { judgments, path };
  const result = score(
    record.findings.map((f) => f.id),
    verdictsOf(judgments, record.findings),
    enabled,
    record.report,
  );
  write(join(dir, "score.json"), {
    runId: record.runId,
    judge: judgments.judge,
    judgeVersion: judgments.judgeVersion,
    judgeCostUsd: judgments.costUsd,
    ...(record.settings ? { settings: record.settings } : {}),
    ...result,
  });
  return { score: result, judgments, path };
}
