import { AgentFailedError, type AgentResult } from "@bughound/agents";
import type { TestArea } from "@bughound/findings-mcp";
import { createQueue, DeadLetterError, exponentialBackoff, type DeadLetter, type QueueEvent } from "./queue.ts";

/** What the orchestrator needs from the agents; tests pass fakes, so no API calls. */
export interface Roles {
  /** Runs the planner; `areas` is the saved test plan, undefined if none was saved. */
  plan(): Promise<{ result: AgentResult; areas: TestArea[] | undefined }>;
  test(agentId: string, areaId: string): Promise<AgentResult>;
  /** Groups the findings into a report; undefined when there is nothing to report. */
  report(): Promise<AgentResult | undefined>;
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
  /** The reporter, unless there was nothing to report or it failed every attempt. */
  reporter?: AgentResult;
  /** Testers and reporter that failed every attempt. */
  dead: DeadLetter[];
  /** Everything the run cost, failed attempts included. */
  costUsd: number;
  /** The part of costUsd spent on attempts that failed. */
  failedCostUsd: number;
}

/** The planner failed every attempt; carries what the run cost until then. */
export class RunFailedError extends Error {
  readonly costUsd: number;

  constructor(message: string, costUsd: number) {
    super(message);
    this.name = "RunFailedError";
    this.costUsd = costUsd;
  }
}

/**
 * One BugHound run: the planner splits the application into areas, then every
 * area becomes its own tester job in the queue. A planner that fails every
 * attempt fails the whole run; a tester that does goes to the dead letters and
 * the others carry on. Last, the reporter groups what the testers found.
 */
export async function orchestrateRun(roles: Roles, opts: OrchestrateOptions): Promise<RunSummary> {
  const queue = createQueue({
    concurrency: opts.testers,
    maxAttempts: opts.maxAttempts,
    retryDelayMs: opts.retryDelayMs ?? exponentialBackoff,
    ...(opts.onEvent ? { onEvent: opts.onEvent } : {}),
  });

  // Every attempt is paid for, also the ones that fail: cost is an eval metric.
  let costUsd = 0;
  let failedCostUsd = 0;
  const failed = (spent: number) => {
    costUsd += spent;
    failedCostUsd += spent;
  };
  /** Runs one agent attempt and books its cost, whether it succeeds or crashes. */
  async function paid<T extends { usage: AgentResult["usage"] }>(attempt: () => Promise<T>): Promise<T> {
    try {
      const result = await attempt();
      costUsd += result.usage.costUsd;
      return result;
    } catch (err) {
      if (err instanceof AgentFailedError) failed(err.usage.costUsd);
      throw err;
    }
  }

  const { result: planner, areas } = await queue
    .add("planner", async () => {
      const planned = await roles.plan().catch((err: unknown) => {
        if (err instanceof AgentFailedError) failed(err.usage.costUsd);
        throw err;
      });
      // Without a plan there is nothing to test: worth another attempt, but this one was paid for.
      if (!planned.areas?.length) {
        failed(planned.result.usage.costUsd);
        throw new Error(`The planner saved no test plan (${planned.result.reason}).`);
      }
      costUsd += planned.result.usage.costUsd;
      return { result: planned.result, areas: planned.areas };
    })
    .catch((err: unknown) => {
      throw err instanceof DeadLetterError ? new RunFailedError(err.letter.error, costUsd) : err;
    });

  const settled = await Promise.allSettled(
    areas.map(async (area) => {
      const agentId = `tester-${area.id}`;
      const result = await queue.add(agentId, () => paid(() => roles.test(agentId, area.id)));
      return { agentId, areaId: area.id, result };
    }),
  );
  const testers = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  const other = settled.find((s) => s.status === "rejected" && !(s.reason instanceof DeadLetterError));
  if (other) throw (other as PromiseRejectedResult).reason;

  // The findings are already saved, so a reporter that keeps failing does not fail the run.
  const reporter = await queue
    .add("reporter", async () => {
      const result = await roles.report().catch((err: unknown) => {
        if (err instanceof AgentFailedError) failed(err.usage.costUsd);
        throw err;
      });
      costUsd += result?.usage.costUsd ?? 0;
      return result;
    })
    .catch((err: unknown) => {
      if (err instanceof DeadLetterError) return undefined;
      throw err;
    });

  return {
    areas: areas.map((a) => a.id),
    planner,
    testers,
    ...(reporter ? { reporter } : {}),
    dead: queue.deadLetters(),
    costUsd,
    failedCostUsd,
  };
}
