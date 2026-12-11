import { runPlanner, runReporter, runTester, type RunConfig } from "@bughound/agents";
import { openStore } from "@bughound/findings-mcp";
import type { QueueEvent } from "./queue.ts";
import { orchestrateRun, type RunSummary } from "./run.ts";

export interface RunBugHoundOptions {
  /** How many testers run at the same time. */
  testers: number;
  /** Attempts per agent, the first one included. */
  maxAttempts: number;
  onEvent?: (event: QueueEvent) => void;
  onPlan?: (areaIds: string[]) => void;
  /** Who runs the agents; our own API loop unless given. */
  agents?: Agents;
}

export interface Agents {
  runPlanner: typeof runPlanner;
  runTester: typeof runTester;
  runReporter: typeof runReporter;
}

/** One run with the real agents; used by the command line and the eval runner. */
export async function runBugHound(cfg: RunConfig, opts: RunBugHoundOptions): Promise<RunSummary> {
  const store = openStore(cfg.db);
  const agents = opts.agents ?? { runPlanner, runTester, runReporter };
  try {
    return await orchestrateRun(
      {
        plan: async () => {
          const result = await agents.runPlanner(cfg);
          const areas = store.getTestPlan(cfg.runId)?.areas;
          if (areas) opts.onPlan?.(areas.map((a) => a.id));
          return { result, areas };
        },
        test: (agentId, areaId) => agents.runTester(cfg, agentId, areaId),
        report: async () => (store.listFindings(cfg.runId).length ? agents.runReporter(cfg) : undefined),
      },
      { testers: opts.testers, maxAttempts: opts.maxAttempts, ...(opts.onEvent ? { onEvent: opts.onEvent } : {}) },
    );
  } finally {
    store.close();
  }
}
