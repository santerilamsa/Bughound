/**
 * What the recorded-run page adds on top of the live view's state: a summary
 * of where time and money went, and each finding tied to the step that made
 * it and to the eval's verdict on it. Pure functions, so they are tested
 * without a browser.
 */
import type { Severity } from "@bughound/findings-mcp";
import { agentStatus } from "../live/format";
import type { RunView, ToolCall } from "../live/state";

/** A finding as run.json saves it (the findings store's row). */
export interface RunFinding {
  id: number;
  agentId: string;
  title: string;
  severity: Severity;
  url: string;
  steps: string[];
  expected: string;
  actual: string;
  screenshot?: string;
}

/** judgments.json: which planted bug each finding describes (evals/src/judge.ts). */
export interface JudgmentsFile {
  judge: string;
  judgeVersion: string;
  /** Symptom of each bug that was on. */
  bugs: Record<string, string>;
  judgments: { findingId: number; title: string; bug: string | null; reason?: string }[];
}

/** Marks a verdict a human still has to give (evals/src/judge.ts UNJUDGED). */
const UNJUDGED = "?";

export type Verdict =
  | { kind: "correct"; bug: string }
  /** Right, but an earlier finding already covered the bug: scored as no new bug. */
  | { kind: "duplicate"; bug: string; of: number }
  | { kind: "false_positive" }
  | { kind: "unjudged" };

export interface LinkedFinding {
  /** Id in the findings store; unknown when the trace alone tells of the finding and its result was cut. */
  id?: number;
  agent: string;
  title: string;
  severity: Severity;
  url: string;
  steps: string[];
  expected: string;
  actual: string;
  /** The create_finding call that saved it, when the trace has it. */
  stepKey?: string;
  at?: number;
  verdict?: Verdict;
  /** The judge's reason for its verdict. */
  reason?: string;
}

/**
 * The run's findings, each with its step and verdict. run.json's list is the
 * truth when there is one (`pnpm agents` runs have none: then the trace's
 * create_finding calls are the list). Duplicates are counted in list order, as
 * the eval's score does.
 */
export function linkFindings(view: RunView, saved?: readonly RunFinding[], judgments?: JudgmentsFile): LinkedFinding[] {
  const found: readonly (Omit<RunFinding, "id"> & { id?: number })[] = saved ?? view.findings.map((f) => ({ ...f, agentId: f.agent }));
  const calls = new Map(view.calls.map((c) => [c.key, c]));
  const verdicts = new Map(judgments?.judgments.map((j) => [j.findingId, j]));
  const firstOf = new Map<string, number>();

  return found.map((f): LinkedFinding => {
    const step = stepOf(view, calls, f.id, f.agentId, f.title);
    const judged = f.id === undefined ? undefined : verdicts.get(f.id);
    let verdict: Verdict | undefined;
    if (judgments) {
      if (!judged || judged.bug === UNJUDGED) verdict = { kind: "unjudged" };
      else if (judged.bug === null) verdict = { kind: "false_positive" };
      else {
        const first = firstOf.get(judged.bug);
        if (first === undefined && f.id !== undefined) firstOf.set(judged.bug, f.id);
        verdict = first === undefined ? { kind: "correct", bug: judged.bug } : { kind: "duplicate", bug: judged.bug, of: first };
      }
    }
    return {
      ...(f.id === undefined ? {} : { id: f.id }),
      agent: f.agentId,
      title: f.title,
      severity: f.severity,
      url: f.url,
      steps: f.steps,
      expected: f.expected,
      actual: f.actual,
      ...(step ? { stepKey: step.key, at: step.endAt ?? step.at } : {}),
      ...(verdict ? { verdict } : {}),
      ...(judged?.reason ? { reason: judged.reason } : {}),
    };
  });
}

/** By the id the server answered with; else the same agent's accepted call with the same title. */
function stepOf(view: RunView, calls: Map<string, ToolCall>, id: number | undefined, agent: string, title: string) {
  const byId = id === undefined ? undefined : view.findings.find((f) => f.id === id);
  if (byId) return calls.get(byId.key);
  return view.calls.find(
    (c) => c.tool === "create_finding" && c.agent === agent && c.result && !c.result.isError && (c.input as { title?: unknown } | null)?.title === title,
  );
}

export interface AgentSummary {
  id: string;
  turns: number;
  costUsd: number;
  calls: number;
  errors: number;
  thinkingTokens: number;
  /** How it ended, in words ("Valmis", "Kierrosraja täyttyi", …). */
  status: ReturnType<typeof agentStatus>;
  /** Time from its first to its last step. */
  activeMs: number;
}

export interface ToolUsage {
  tool: string;
  toolset: string;
  count: number;
  errors: number;
  totalMs: number;
}

export interface RunSummary {
  agents: AgentSummary[];
  /** Most used first. */
  tools: ToolUsage[];
  slowest: ToolCall[];
  priciest: ToolCall[];
}

export const durationOf = (c: ToolCall) => (c.endAt === undefined ? undefined : c.endAt - c.at);

export function summarize(view: RunView, top = 5): RunSummary {
  const agents = view.agents.map((a): AgentSummary => {
    const mine = view.calls.filter((c) => c.agent === a.id);
    const times = mine.flatMap((c) => [c.at, c.endAt ?? c.at]);
    return {
      id: a.id,
      turns: a.turns,
      costUsd: a.costUsd,
      calls: mine.length,
      errors: mine.filter((c) => c.result?.isError || c.interrupted).length,
      thinkingTokens: view.log.reduce((sum, i) => sum + (i.kind === "thinking" && i.agent === a.id ? (i.tokens ?? 0) : 0), 0),
      status: agentStatus(a),
      activeMs: times.length ? Math.max(...times) - Math.min(...times) : 0,
    };
  });

  const tools = new Map<string, ToolUsage>();
  for (const c of view.calls) {
    const t = tools.get(c.tool) ?? { tool: c.tool, toolset: c.toolset, count: 0, errors: 0, totalMs: 0 };
    t.count++;
    if (c.result?.isError || c.interrupted) t.errors++;
    t.totalMs += durationOf(c) ?? 0;
    tools.set(c.tool, t);
  }

  return {
    agents,
    tools: [...tools.values()].sort((a, b) => b.count - a.count || a.tool.localeCompare(b.tool)),
    slowest: view.calls
      .filter((c) => durationOf(c) !== undefined)
      .sort((a, b) => durationOf(b)! - durationOf(a)!)
      .slice(0, top),
    priciest: view.calls
      .filter((c) => c.costUsd !== undefined)
      .sort((a, b) => b.costUsd! - a.costUsd!)
      .slice(0, top),
  };
}
