/**
 * Server side: finds saved runs on disk and reads one for the page. Runs are
 * looked up by folder name in every place that writes traces.
 */
import { readTrace, TRACE_FILE, type TraceHeader } from "@bughound/orchestrator/trace-file";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildRunView, type RunView } from "../live/state";
import { createJobWatch, tailTrace } from "../live/stream";
import { linkFindings, summarize, type JudgmentsFile, type LinkedFinding, type RunFinding, type RunSummary } from "./analyze";

export type RunSource = "eval" | "agents" | "example";

/**
 * The repository: `next dev` runs in apps/dashboard. Runs are read at request
 * time, never bundled, so the build is told not to trace these folders.
 */
const root = process.env.BUGHOUND_ROOT ?? resolve(/* turbopackIgnore: true */ process.cwd(), "../..");

const sources: { source: RunSource; dir: string }[] = [
  { source: "eval", dir: join(root, "evals", "results") },
  { source: "agents", dir: join(root, "data") },
  { source: "example", dir: join(root, "apps", "dashboard", "src", "trace", "fixtures") },
];

/** Folder names only: an id never reaches the file system as a path. */
const validId = (id: string) => /^[\w.-]+$/.test(id) && !id.startsWith(".");

function readJson<T>(path: string): T | undefined {
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : undefined;
}

/** The eval's settings, saved in run.json and score.json; the trace header lacks the limits. */
export interface RunSettings {
  testers?: number;
  maxTurns?: number;
  budgetUsd?: number;
  costUsd: number;
  durationSeconds: number;
}

interface RunJson {
  bugs: string[];
  settings?: RunSettings;
  findings: RunFinding[];
}

/** score.json (evals/src/score.ts). `correct` counts duplicates too. */
export interface ScoreJson {
  settings?: RunSettings;
  findings: {
    total: number;
    correct: number;
    duplicates: number;
    found?: string[];
    missed?: string[];
    recall: number | null;
    precision: number | null;
  };
}

export interface RunListItem {
  id: string;
  source: RunSource;
  header: TraceHeader;
  findings?: number;
  costUsd?: number;
  recall?: number | null;
  precision?: number | null;
}

/** Runs that have a trace, newest first, and how many older runs have none. */
export function listRuns(): { runs: RunListItem[]; withoutTrace: number } {
  const runs: RunListItem[] = [];
  let withoutTrace = 0;
  for (const { source, dir } of sources) {
    if (!existsSync(/* turbopackIgnore: true */ dir)) continue;
    for (const entry of readdirSync(/* turbopackIgnore: true */ dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !validId(entry.name)) continue;
      const runDir = join(dir, entry.name);
      const tracePath = join(runDir, TRACE_FILE);
      if (!existsSync(tracePath)) {
        if (existsSync(join(runDir, "run.json"))) withoutTrace++;
        continue;
      }
      const first = readFileSync(tracePath, "utf8").split("\n", 1)[0];
      if (!first) continue;
      const run = readJson<RunJson>(join(runDir, "run.json"));
      const score = readJson<ScoreJson>(join(runDir, "score.json"));
      runs.push({
        id: entry.name,
        source,
        header: JSON.parse(first) as TraceHeader,
        ...(run ? { findings: run.findings.length } : {}),
        ...(run?.settings ? { costUsd: run.settings.costUsd } : {}),
        ...(score ? { recall: score.findings.recall, precision: score.findings.precision } : {}),
      });
    }
  }
  runs.sort((a, b) => (a.source === "example" ? 1 : 0) - (b.source === "example" ? 1 : 0) || b.header.startedAt.localeCompare(a.header.startedAt));
  return { runs, withoutTrace };
}

/** The folder of a run, if it has a trace. */
export function runDir(id: string): { dir: string; source: RunSource } | undefined {
  if (!validId(id)) return undefined;
  for (const { source, dir } of sources) {
    if (existsSync(join(dir, id, TRACE_FILE))) return { dir: join(dir, id), source };
  }
  return undefined;
}

export interface RunPage {
  id: string;
  source: RunSource;
  header: TraceHeader;
  view: RunView;
  summary: RunSummary;
  findings: LinkedFinding[];
  /** What each planted bug looks like, from the judgments. */
  symptoms: Record<string, string>;
  judged: boolean;
  score?: ScoreJson["findings"];
  settings?: RunSettings;
}

export function loadRun(id: string): RunPage | undefined {
  const found = runDir(id);
  return found && readRun(found.dir, id, found.source);
}

/** Reads a run folder: the trace and the eval's files next to it, where they exist. */
export function readRun(dir: string, id: string, source: RunSource): RunPage {
  const { header, lines } = readTrace(join(dir, TRACE_FILE));
  const run = readJson<RunJson>(join(dir, "run.json"));
  const judgments = readJson<JudgmentsFile>(join(dir, "judgments.json"));
  const score = readJson<ScoreJson>(join(dir, "score.json"));
  const view = buildRunView(lines);
  const settings = run?.settings ?? score?.settings;
  return {
    id,
    source,
    header,
    view,
    summary: summarize(view),
    findings: linkFindings(view, run?.findings, judgments),
    symptoms: judgments?.bugs ?? {},
    judged: judgments !== undefined,
    ...(score ? { score: score.findings } : {}),
    ...(settings ? { settings } : {}),
  };
}

/** A trace untouched this long belongs to a run that has stopped, even if it never finished. */
const ACTIVE_MS = 2 * 60_000;

/** The newest run that is still being written: its trace changed lately and its jobs have not finished. */
export function activeRun(now = Date.now()): string | undefined {
  const found: { id: string; mtime: number; dir: string }[] = [];
  for (const { source, dir } of sources) {
    if (source === "example" || !existsSync(/* turbopackIgnore: true */ dir)) continue;
    for (const entry of readdirSync(/* turbopackIgnore: true */ dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !validId(entry.name)) continue;
      const runDir = join(dir, entry.name);
      const tracePath = join(runDir, TRACE_FILE);
      if (!existsSync(tracePath) || existsSync(join(runDir, "run.json"))) continue;
      const mtime = statSync(tracePath).mtimeMs;
      if (now - mtime < ACTIVE_MS) found.push({ id: entry.name, mtime, dir: runDir });
    }
  }
  found.sort((a, b) => b.mtime - a.mtime);
  for (const run of found) {
    const jobs = createJobWatch();
    tailTrace(join(run.dir, TRACE_FILE)).read().forEach(jobs.add);
    if (!jobs.ended()) return run.id;
  }
  return undefined;
}
