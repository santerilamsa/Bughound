import type { AgentEvent } from "@bughound/agents";
import type { QueueEvent } from "@bughound/orchestrator";

/**
 * One line of the run's event stream. The events are the agents' and the
 * queue's own types; `at` (milliseconds since the run started) is added by
 * whoever forwards them, because the events carry no time of their own.
 */
export type RunEvent =
  | { at: number; source: "agent"; event: AgentEvent }
  | { at: number; source: "queue"; event: QueueEvent };

export interface Run {
  id: string;
  url: string;
  model: string;
  budgetUsd: number;
  events: RunEvent[];
}
