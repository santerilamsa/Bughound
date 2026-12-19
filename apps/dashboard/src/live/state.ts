import type { AgentEvent, StopReason } from "@bughound/agents";
import type { Severity } from "@bughound/findings-mcp";
import type { QueueEvent, TracedAgentEvent, TracedToolResult, TraceLine } from "@bughound/orchestrator";
import type { RunEvent } from "./types";

export type AgentStatus = "queued" | "running" | "retrying" | "done" | "dead";

export interface AgentState {
  id: string;
  status: AgentStatus;
  attempt: number;
  turns: number;
  /** Cost of the current attempt and of the failed ones before it. */
  costUsd: number;
  failedCostUsd: number;
  reason?: StopReason;
  error?: string;
}

/** What the agent wrote and thought since its previous tool call: its reasons for this one. */
export interface Lead {
  texts: string[];
  /** Thinking blocks; their text is usually empty (the model does not show it). */
  thinking: number;
  /** Claude Code's estimate of the thinking tokens, when it gave one. */
  thinkingTokens: number;
  thinkingTexts: string[];
}

export interface ToolCall {
  key: string;
  /** Line number in the trace, for saved runs. */
  seq?: number;
  agent: string;
  attempt: number;
  at: number;
  endAt?: number;
  toolset: string;
  tool: string;
  input: unknown;
  result?: {
    isError: boolean;
    text: string;
    images: number;
    /** Length of the whole text when the trace cut it. */
    textLength?: number;
    /** Paths relative to the trace file. */
    screenshots?: string[];
  };
  /** The agent crashed before the result arrived. */
  interrupted?: boolean;
  lead: Lead;
  /** The model turn that made the call, and its share of that turn's cost (an even split between the turn's calls). */
  turn?: number;
  costUsd?: number;
}

export interface Finding {
  key: string;
  /** Id in the findings store, when the tool result tells it. */
  id?: number;
  agent: string;
  at: number;
  title: string;
  severity: Severity;
  url: string;
  steps: string[];
  expected: string;
  actual: string;
  screenshot?: string;
}

export type LogItem =
  | { kind: "call"; key: string; agent: string; at: number; call: ToolCall }
  | { kind: "text"; key: string; agent: string; at: number; text: string }
  | { kind: "thinking"; key: string; agent: string; at: number; tokens?: number; text: string; redacted: boolean }
  | { kind: "queue"; key: string; agent: string; at: number; event: QueueEvent };

export interface RunView {
  /** In the order the queue first saw them. */
  agents: AgentState[];
  log: LogItem[];
  calls: ToolCall[];
  findings: Finding[];
  costUsd: number;
  elapsedMs: number;
}

/**
 * Turns the event stream into what the page shows. A pure function of all the
 * events so far, so the mock playback and a real event stream work the same.
 */
export function buildRunView(events: readonly (RunEvent | TraceLine)[]): RunView {
  const agents = new Map<string, AgentState>();
  const calls = new Map<string, ToolCall>();
  // Per agent: what it said since its last call, and the turn it is on with that turn's cost.
  const leads = new Map<string, Lead>();
  const turns = new Map<string, { turn: number; costUsd: number }>();
  const turnCosts = new Map<string, number>();
  const turnKey = (agent: string, attempt: number, turn: number) => `${agent}/${attempt}/${turn}`;
  const lead = (agent: string) => {
    let l = leads.get(agent);
    if (!l) {
      l = { texts: [], thinking: 0, thinkingTokens: 0, thinkingTexts: [] };
      leads.set(agent, l);
    }
    return l;
  };
  const log: LogItem[] = [];
  const findings: Finding[] = [];
  let elapsedMs = 0;

  function agentState(id: string) {
    let state = agents.get(id);
    if (!state) {
      state = { id, status: "queued", attempt: 0, turns: 0, costUsd: 0, failedCostUsd: 0 };
      agents.set(id, state);
    }
    return state;
  }

  function onQueue(event: QueueEvent, at: number, key: string) {
    const state = agentState(event.jobId);
    switch (event.type) {
      case "job_queued":
        return;
      case "job_started":
        state.status = "running";
        state.attempt = event.attempt;
        // The new attempt reports its totals from zero again.
        state.failedCostUsd = state.costUsd;
        delete state.error;
        turns.delete(event.jobId);
        leads.delete(event.jobId);
        break;
      case "job_failed":
        state.status = event.willRetry ? "retrying" : "dead";
        state.error = event.error;
        for (const call of calls.values()) {
          if (call.agent === event.jobId && !call.result) call.interrupted = true;
        }
        break;
      case "job_done":
        state.status = "done";
        break;
      case "job_dead":
        state.status = "dead";
        state.error = event.error;
        // job_failed has already told the same story in the log.
        return;
    }
    log.push({ kind: "queue", key, agent: event.jobId, at, event });
  }

  function onAgent(event: AgentEvent | TracedAgentEvent, at: number, key: string, seq: number | undefined) {
    const state = agentState(event.agent);
    switch (event.type) {
      case "text":
        lead(event.agent).texts.push(event.text);
        log.push({ kind: "text", key, agent: event.agent, at, text: event.text });
        break;
      case "thinking": {
        const l = lead(event.agent);
        l.thinking++;
        l.thinkingTokens += event.tokens ?? 0;
        if (event.text) l.thinkingTexts.push(event.text);
        log.push({
          kind: "thinking",
          key,
          agent: event.agent,
          at,
          ...(event.tokens ? { tokens: event.tokens } : {}),
          text: event.text,
          redacted: event.redacted === true,
        });
        break;
      }
      case "tool_call": {
        const turn = turns.get(event.agent);
        const call: ToolCall = {
          key: `${event.agent}/${event.id}`,
          ...(seq === undefined ? {} : { seq }),
          agent: event.agent,
          attempt: state.attempt,
          at,
          toolset: event.toolset,
          tool: event.tool,
          input: event.input,
          lead: lead(event.agent),
          ...(turn ? { turn: turn.turn } : {}),
        };
        leads.delete(event.agent);
        calls.set(call.key, call);
        log.push({ kind: "call", key, agent: event.agent, at, call });
        break;
      }
      case "tool_result": {
        const call = calls.get(`${event.agent}/${event.id}`);
        if (!call) break;
        const traced = event as TracedToolResult;
        call.endAt = traced.durationMs === undefined ? at : call.at + traced.durationMs;
        call.result = {
          isError: event.isError,
          text: stripAnsi(event.text),
          images: event.images,
          ...(traced.textLength === undefined ? {} : { textLength: traced.textLength }),
          ...(traced.screenshots?.length ? { screenshots: traced.screenshots } : {}),
        };
        // A finding exists once the findings server has accepted it.
        if (call.tool === "create_finding" && !event.isError) {
          const finding = toFinding(call, at, event.text);
          if (finding) findings.push(finding);
        }
        break;
      }
      case "usage":
        turns.set(event.agent, { turn: event.turn, costUsd: event.usage.costUsd });
        turnCosts.set(turnKey(event.agent, state.attempt, event.turn), event.usage.costUsd);
        state.turns = event.turn;
        state.costUsd = state.failedCostUsd + event.total.costUsd;
        break;
      case "done":
        state.reason = event.reason;
        state.turns = event.turns;
        state.costUsd = state.failedCostUsd + event.total.costUsd;
        break;
    }
  }

  events.forEach((entry, index) => {
    elapsedMs = Math.max(elapsedMs, entry.at);
    const seq = "seq" in entry ? entry.seq : undefined;
    if (entry.source === "queue") onQueue(entry.event, entry.at, `q${index}`);
    else onAgent(entry.event, entry.at, `a${index}`, seq);
  });

  // Each turn's cost, split evenly between the calls the turn made.
  const allCalls = [...calls.values()];
  const perTurn = new Map<string, ToolCall[]>();
  for (const call of allCalls) {
    if (call.turn === undefined) continue;
    const k = turnKey(call.agent, call.attempt, call.turn);
    perTurn.set(k, [...(perTurn.get(k) ?? []), call]);
  }
  for (const [k, group] of perTurn) {
    const cost = turnCosts.get(k);
    if (cost !== undefined) for (const call of group) call.costUsd = cost / group.length;
  }

  const all = [...agents.values()];
  return {
    agents: all,
    log,
    calls: allCalls,
    findings,
    costUsd: all.reduce((sum, a) => sum + a.costUsd, 0),
    elapsedMs,
  };
}

/** The finding is what the agent sent to create_finding; the result adds the id. */
// Playwright's error messages carry terminal colour codes such as "\u001b[2m".
const ANSI = /\u001b\[[0-9;]*m/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI, "");
}

function toFinding(call: ToolCall, at: number, resultText: string): Finding | undefined {
  const input = call.input as Partial<Finding> | null;
  if (!input?.title || !input.severity) return undefined;
  // Not JSON.parse: the event's text is cut at 2000 characters.
  const id = /"id":\s*(\d+)/.exec(resultText)?.[1];
  return {
    key: call.key,
    ...(id ? { id: Number(id) } : {}),
    agent: call.agent,
    at,
    title: input.title,
    severity: input.severity,
    url: input.url ?? "",
    steps: input.steps ?? [],
    expected: input.expected ?? "",
    actual: input.actual ?? "",
    ...(input.screenshot ? { screenshot: input.screenshot } : {}),
  };
}
