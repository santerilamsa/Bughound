import type { AgentEvent, StopReason } from "@bughound/agents";
import type { Severity } from "@bughound/findings-mcp";
import type { QueueEvent } from "@bughound/orchestrator";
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

export interface ToolCall {
  key: string;
  agent: string;
  at: number;
  endAt?: number;
  toolset: string;
  tool: string;
  input: unknown;
  result?: { isError: boolean; text: string; images: number };
  /** The agent crashed before the result arrived. */
  interrupted?: boolean;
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
export function buildRunView(events: RunEvent[]): RunView {
  const agents = new Map<string, AgentState>();
  const calls = new Map<string, ToolCall>();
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

  function onAgent(event: AgentEvent, at: number, key: string) {
    const state = agentState(event.agent);
    switch (event.type) {
      case "text":
        log.push({ kind: "text", key, agent: event.agent, at, text: event.text });
        break;
      case "tool_call": {
        const call: ToolCall = {
          key: `${event.agent}/${event.id}`,
          agent: event.agent,
          at,
          toolset: event.toolset,
          tool: event.tool,
          input: event.input,
        };
        calls.set(call.key, call);
        log.push({ kind: "call", key, agent: event.agent, at, call });
        break;
      }
      case "tool_result": {
        const call = calls.get(`${event.agent}/${event.id}`);
        if (!call) break;
        call.endAt = at;
        call.result = { isError: event.isError, text: event.text, images: event.images };
        // A finding exists once the findings server has accepted it.
        if (call.tool === "create_finding" && !event.isError) {
          const finding = toFinding(call, at, event.text);
          if (finding) findings.push(finding);
        }
        break;
      }
      case "usage":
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
    if (entry.source === "queue") onQueue(entry.event, entry.at, `q${index}`);
    else onAgent(entry.event, entry.at, `a${index}`);
  });

  const all = [...agents.values()];
  return {
    agents: all,
    log,
    calls: [...calls.values()],
    findings,
    costUsd: all.reduce((sum, a) => sum + a.costUsd, 0),
    elapsedMs,
  };
}

/** The finding is what the agent sent to create_finding; the result adds the id. */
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
