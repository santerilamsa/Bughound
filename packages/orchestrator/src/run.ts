import type { AgentResult } from "@bughound/agents";
import type { TestArea } from "@bughound/findings-mcp";
import { createQueue, DeadLetterError, exponentialBackoff, type DeadLetter, type QueueEvent } from "./queue.ts";

/** What the orchestrator needs from the agents; tests pass fakes, so no API calls. */
export interface Roles {
  /** Runs the planner; `areas` is the saved test plan, undefined if none was saved. */
  plan(): Promise<{ result: AgentResult; areas: TestArea[] | undefined }>;
  test(agentId: string, areaId: string): Promise<AgentResult>;
}

export interface OrchestrateOptions {
  /** How many testers run at the same time. */
  testers: number;
  /** Attempts per agent, the first one included. */
  maxAttempts: number;
  retryDelayMs?: (attempt: number) => number;
  onEvent?: (event: QueueEvent) => void;
}

export interface RunSummary {
  /** The areas of the test plan, in plan order. */
  areas: string[];
  planner: AgentResult;
  testers: { agentId: string; areaId: string; result: AgentResult }[];
  /** Testers that failed every attempt. */
  dead: DeadLetter[];
  /** Cost of the agents that finished. Failed attempts are not included yet. */
  costUsd: number;
}

/**
 * One BugHound run: the planner splits the application into areas, then every
 * area becomes its own tester job in the queue. A planner that fails every
 * attempt fails the whole run; a tester that does goes to the dead letters and
 * the others carry on.
 */
export async function orchestrateRun(roles: Roles, opts: OrchestrateOptions): Promise<RunSummary> {
  const queue = createQueue({
    concurrency: opts.testers,
    maxAttempts: opts.maxAttempts,
    retryDelayMs: opts.retryDelayMs ?? exponentialBackoff,
    ...(opts.onEvent ? { onEvent: opts.onEvent } : {}),
  });

  const { result: planner, areas } = await queue
    .add("planner", async () => {
      const planned = await roles.plan();
      // Without a plan there is nothing to test: worth another attempt.
      if (!planned.areas?.length) throw new Error(`The planner saved no test plan (${planned.result.reason}).`);
      return { result: planned.result, areas: planned.areas };
    })
    .catch((err: unknown) => {
      throw err instanceof DeadLetterError ? new Error(err.letter.error) : err;
    });

  const settled = await Promise.allSettled(
    areas.map(async (area) => {
      const agentId = `tester-${area.id}`;
      const result = await queue.add(agentId, () => roles.test(agentId, area.id));
      return { agentId, areaId: area.id, result };
    }),
  );
  const testers = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  const other = settled.find((s) => s.status === "rejected" && !(s.reason instanceof DeadLetterError));
  if (other) throw (other as PromiseRejectedResult).reason;

  return {
    areas: areas.map((a) => a.id),
    planner,
    testers,
    dead: queue.deadLetters(),
    costUsd: [planner, ...testers.map((t) => t.result)].reduce((sum, r) => sum + r.usage.costUsd, 0),
  };
}
