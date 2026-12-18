/**
 * Two recorded runs side by side: what was set differently (the experiment's
 * variable, e.g. tool descriptions v1 vs v2), how the results moved, which
 * planted bugs each found, and how the agents behaved. Pure functions over
 * what `loadRun` gives, so they are tested without a browser.
 */
import { agentStatus } from "../live/format";
import type { RunView, ToolCall } from "../live/state";
import type { LinkedFinding } from "./analyze";
import type { RunPage } from "./load";

/** What the comparison reads of a run. */
export type ComparedRun = Pick<RunPage, "id" | "header" | "view" | "summary" | "findings" | "judged" | "score" | "settings" | "symptoms">;

// ── Settings ────────────────────────────────────────────────────────────────

export interface SettingRow {
  key: string;
  label: string;
  a: string;
  b: string;
  differs: boolean;
}

export interface BugSetDiff {
  /** Planted bugs that were on in A only, and in B only. */
  onlyA: string[];
  onlyB: string[];
  /** Unknown when a run's header does not list its bugs (`pnpm agents` runs). */
  known: boolean;
}

const runnerLabel: Record<string, string> = { "claude-code": "Claude Code -tilaus", api: "Claude API" };
const missing = "–";

export function settingRows(a: ComparedRun, b: ComparedRun): SettingRow[] {
  const row = (key: string, label: string, get: (r: ComparedRun) => string | number | undefined): SettingRow => {
    const va = String(get(a) ?? missing);
    const vb = String(get(b) ?? missing);
    return { key, label, a: va, b: vb, differs: va !== vb };
  };
  const bugs = (r: ComparedRun) => (r.header.bugs ? [...r.header.bugs].sort().join(", ") || "ei yhtään" : undefined);
  const rows = [
    row("descriptionsVersion", "Työkalukuvaukset", (r) => r.header.descriptionsVersion),
    row("promptsVersion", "Promptit", (r) => r.header.promptsVersion),
    row("model", "Malli", (r) => r.header.model),
    row("effort", "Ajattelun taso (effort)", (r) => r.header.effort),
    row("runner", "Ajotapa", (r) => runnerLabel[r.header.runner] ?? r.header.runner),
    row("claudeCodeVersion", "Claude Coden versio", (r) => r.header.claudeCodeVersion),
    row("maxTurns", "Kierrosraja", (r) => r.settings?.maxTurns),
    row("testers", "Testaajia", (r) => r.settings?.testers),
    row("url", "Osoite", (r) => r.header.url),
    row("bugs", "Bugit päällä", (r) => bugs(r)),
  ];
  // The bug list is long: the row shows counts, bugDiff the names.
  const bugRow = rows.at(-1)!;
  bugRow.a = a.header.bugs ? String(a.header.bugs.length) : missing;
  bugRow.b = b.header.bugs ? String(b.header.bugs.length) : missing;
  return rows;
}

export function bugDiff(a: ComparedRun, b: ComparedRun): BugSetDiff {
  const inA = new Set(a.header.bugs ?? []);
  const inB = new Set(b.header.bugs ?? []);
  return {
    onlyA: [...inA].filter((x) => !inB.has(x)),
    onlyB: [...inB].filter((x) => !inA.has(x)),
    known: a.header.bugs !== undefined && b.header.bugs !== undefined,
  };
}

// ── Metrics ─────────────────────────────────────────────────────────────────

export type MetricFormat = "percent" | "cost" | "duration" | "count";

export interface MetricRow {
  key: string;
  label: string;
  format: MetricFormat;
  a?: number;
  b?: number;
  /** B − A, when both are known. */
  delta?: number;
  /** Which way is better; none for counts that are neither (calls, turns). */
  better?: "higher" | "lower";
  /** "better" | "worse" | "same", from B's point of view. */
  change?: "better" | "worse" | "same";
  /** Where the number came from when it was not the trace. */
  note?: string;
}

export interface RunMetrics {
  recall?: number;
  precision?: number;
  costUsd: number;
  durationMs: number;
  turns: number;
  toolCalls: number;
  errors: number;
  findings: number;
  correct?: number;
  duplicates?: number;
  falsePositives?: number;
}

/**
 * The run's numbers. Recall and precision come from score.json; without it,
 * from the judgments the run has. The rest comes from the trace, so a run
 * without score files still compares on behaviour.
 */
export function runMetrics(run: ComparedRun): RunMetrics {
  const { view, summary, findings, score } = run;
  const verdicts = judgedCounts(findings, run.judged);
  const counts =
    verdicts ?? (score ? { correct: score.correct - score.duplicates, duplicates: score.duplicates, falsePositives: score.total - score.correct } : undefined);
  const enabled = run.header.bugs?.length;
  const recall =
    score?.recall ??
    (verdicts && enabled ? new Set(findings.flatMap((f) => (f.verdict?.kind === "correct" ? [f.verdict.bug] : []))).size / enabled : undefined);
  const precision = score?.precision ?? (verdicts && findings.length ? (verdicts.correct + verdicts.duplicates) / findings.length : undefined);
  return {
    ...(recall === null || recall === undefined ? {} : { recall }),
    ...(precision === null || precision === undefined ? {} : { precision }),
    costUsd: view.costUsd,
    durationMs: view.elapsedMs,
    turns: view.agents.reduce((sum, a) => sum + a.turns, 0),
    toolCalls: view.calls.length,
    errors: summary.agents.reduce((sum, a) => sum + a.errors, 0),
    findings: findings.length,
    ...(counts ?? {}),
  };
}

function judgedCounts(findings: readonly LinkedFinding[], judged: boolean) {
  if (!judged) return undefined;
  const count = (kind: string) => findings.filter((f) => f.verdict?.kind === kind).length;
  return { correct: count("correct"), duplicates: count("duplicate"), falsePositives: count("false_positive") };
}

const metricDefs: { key: keyof RunMetrics; label: string; format: MetricFormat; better?: "higher" | "lower" }[] = [
  { key: "recall", label: "Recall (löydetyt bugit)", format: "percent", better: "higher" },
  { key: "precision", label: "Precision (osuvat löydökset)", format: "percent", better: "higher" },
  { key: "correct", label: "Oikeat löydökset (ilman kaksoiskappaleita)", format: "count", better: "higher" },
  { key: "duplicates", label: "Kaksoiskappaleet", format: "count", better: "lower" },
  { key: "falsePositives", label: "Väärät hälytykset", format: "count", better: "lower" },
  { key: "findings", label: "Löydöksiä yhteensä", format: "count" },
  { key: "costUsd", label: "Hinta", format: "cost", better: "lower" },
  { key: "durationMs", label: "Kesto", format: "duration", better: "lower" },
  { key: "turns", label: "Kierrokset", format: "count" },
  { key: "toolCalls", label: "Työkalukutsut", format: "count" },
  { key: "errors", label: "Virheet", format: "count", better: "lower" },
];

export function metricRows(a: ComparedRun, b: ComparedRun): MetricRow[] {
  const ma = runMetrics(a);
  const mb = runMetrics(b);
  return metricDefs.map(({ key, label, format, better }) => {
    const va = ma[key];
    const vb = mb[key];
    const row: MetricRow = {
      key,
      label,
      format,
      ...(va === undefined ? {} : { a: va }),
      ...(vb === undefined ? {} : { b: vb }),
      ...(better ? { better } : {}),
    };
    if (va !== undefined && vb !== undefined) {
      row.delta = vb - va;
      // Float noise in costs and ratios is no change.
      const same = Math.abs(row.delta) < 1e-9;
      if (better) row.change = same ? "same" : row.delta > 0 === (better === "higher") ? "better" : "worse";
    }
    return row;
  });
}

// ── Planted bugs ────────────────────────────────────────────────────────────

export interface FindingRef {
  id?: number;
  title: string;
  agent: string;
  duplicate: boolean;
  /** The create_finding call, for a link to the step. */
  stepKey?: string;
  seq?: number;
}

export type BugCell =
  | { state: "found"; findings: FindingRef[] }
  | { state: "missed" }
  /** The bug was not on in this run. */
  | { state: "off" }
  /** On, but the findings have no verdicts yet (or the run has no bug list). */
  | { state: "unknown" };

export interface BugRow {
  bug: string;
  symptom?: string;
  a: BugCell;
  b: BugCell;
}

export function bugRows(a: ComparedRun, b: ComparedRun): BugRow[] {
  const bugs: string[] = [];
  const add = (bug: string) => {
    if (!bugs.includes(bug)) bugs.push(bug);
  };
  for (const run of [a, b]) {
    run.header.bugs?.forEach(add);
    run.findings.forEach((f) => (f.verdict?.kind === "correct" || f.verdict?.kind === "duplicate") && add(f.verdict.bug));
    run.score?.found?.forEach(add);
    run.score?.missed?.forEach(add);
  }
  return bugs.map((bug) => {
    const symptom = a.symptoms[bug] ?? b.symptoms[bug];
    return { bug, ...(symptom ? { symptom } : {}), a: bugCell(a, bug), b: bugCell(b, bug) };
  });
}

function bugCell(run: ComparedRun, bug: string): BugCell {
  const seqOf = new Map(run.view.calls.map((c) => [c.key, c.seq]));
  const refs = run.findings.flatMap((f): FindingRef[] => {
    const v = f.verdict;
    if (!v || (v.kind !== "correct" && v.kind !== "duplicate") || v.bug !== bug) return [];
    const seq = f.stepKey ? seqOf.get(f.stepKey) : undefined;
    return [
      {
        ...(f.id === undefined ? {} : { id: f.id }),
        title: f.title,
        agent: f.agent,
        duplicate: v.kind === "duplicate",
        ...(f.stepKey ? { stepKey: f.stepKey } : {}),
        ...(seq === undefined ? {} : { seq }),
      },
    ];
  });
  if (refs.length) return { state: "found", findings: refs };
  if (run.score?.found?.includes(bug)) return { state: "found", findings: [] };
  const on = run.header.bugs ? run.header.bugs.includes(bug) : undefined;
  if (on === false) return { state: "off" };
  if (run.score?.missed?.includes(bug) || (run.judged && on)) return { state: "missed" };
  return { state: "unknown" };
}

// ── Behaviour ───────────────────────────────────────────────────────────────

export interface ToolRow {
  tool: string;
  toolset: string;
  a: number;
  b: number;
  aErrors: number;
  bErrors: number;
  delta: number;
}

/** Every tool either run used, most used first. */
export function toolRows(a: ComparedRun, b: ComparedRun): ToolRow[] {
  const rows = new Map<string, ToolRow>();
  const get = (tool: string, toolset: string) => {
    let row = rows.get(tool);
    if (!row) {
      row = { tool, toolset, a: 0, b: 0, aErrors: 0, bErrors: 0, delta: 0 };
      rows.set(tool, row);
    }
    return row;
  };
  for (const t of a.summary.tools) Object.assign(get(t.tool, t.toolset), { a: t.count, aErrors: t.errors });
  for (const t of b.summary.tools) Object.assign(get(t.tool, t.toolset), { b: t.count, bErrors: t.errors });
  for (const row of rows.values()) row.delta = row.b - row.a;
  return [...rows.values()].sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b) || x.tool.localeCompare(y.tool));
}

export interface AgentSide {
  turns: number;
  costUsd: number;
  calls: number;
  errors: number;
  status: ReturnType<typeof agentStatus>;
}

export interface AgentRow {
  id: string;
  /** Missing when the agent did not take part in that run. */
  a?: AgentSide;
  b?: AgentSide;
}

/** Agents of both runs: A's in their order, then those only B had. */
export function agentRows(a: ComparedRun, b: ComparedRun): AgentRow[] {
  const side = (run: ComparedRun, id: string): AgentSide | undefined => {
    const s = run.summary.agents.find((x) => x.id === id);
    return s && { turns: s.turns, costUsd: s.costUsd, calls: s.calls, errors: s.errors, status: s.status };
  };
  const ids = [...new Set([...a.summary.agents, ...b.summary.agents].map((x) => x.id))];
  return ids.map((id) => {
    const sa = side(a, id);
    const sb = side(b, id);
    return { id, ...(sa ? { a: sa } : {}), ...(sb ? { b: sb } : {}) };
  });
}

/**
 * What the timelines need of a run, without the tool results' texts and the
 * agents' words: the page sends two of these to the browser.
 */
export function timelineView(view: RunView): RunView {
  const calls = view.calls.map((c): ToolCall => ({
    ...c,
    lead: { texts: [], thinking: 0, thinkingTokens: 0, thinkingTexts: [] },
    ...(c.result ? { result: { isError: c.result.isError, text: "", images: c.result.images } } : {}),
  }));
  return { ...view, calls, log: [], findings: view.findings.map((f) => ({ ...f, steps: [], expected: "", actual: "" })) };
}

export interface Comparison {
  settings: SettingRow[];
  bugSet: BugSetDiff;
  metrics: MetricRow[];
  bugs: BugRow[];
  tools: ToolRow[];
  agents: AgentRow[];
  /** One time scale for both timelines: the longer run's length. */
  spanMs: number;
}

export function compareRuns(a: ComparedRun, b: ComparedRun): Comparison {
  return {
    settings: settingRows(a, b),
    bugSet: bugDiff(a, b),
    metrics: metricRows(a, b),
    bugs: bugRows(a, b),
    tools: toolRows(a, b),
    agents: agentRows(a, b),
    spanMs: Math.max(a.view.elapsedMs, b.view.elapsedMs),
  };
}
