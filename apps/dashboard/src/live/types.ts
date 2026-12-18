import type { RunEvent } from "@bughound/orchestrator";

/** One line of the run's event stream: the same lines as a saved trace (trace.jsonl). */
export type { RunEvent };

export interface Run {
  id: string;
  url: string;
  model: string;
  budgetUsd: number;
  events: RunEvent[];
}
