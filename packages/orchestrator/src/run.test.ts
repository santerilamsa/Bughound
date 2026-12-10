import type { AgentResult } from "@bughound/agents";
import type { TestArea } from "@bughound/findings-mcp";
import { expect, test } from "vitest";
import type { QueueEvent } from "./queue.ts";
import { orchestrateRun, type Roles } from "./run.ts";

const area = (id: string): TestArea => ({ id, title: id, goal: "", startUrl: "/" });

const result = (costUsd: number): AgentResult => ({
  reason: "finished",
  turns: 1,
  finalText: "",
  usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd },
});

function fakeRoles(areas: TestArea[], overrides: Partial<Roles> = {}): Roles & { tested: string[] } {
  const tested: string[] = [];
  return {
    tested,
    plan: async () => ({ result: result(1), areas }),
    test: async (agentId, areaId) => {
      tested.push(`${agentId}:${areaId}`);
      return result(2);
    },
    ...overrides,
  };
}

const fast = { testers: 2, maxAttempts: 2, retryDelayMs: () => 0 };

test("the planner runs first, then every area of the plan gets a tester", async () => {
  const roles = fakeRoles([area("search"), area("cart"), area("checkout")]);
  const run = await orchestrateRun(roles, fast);

  expect(roles.tested.sort()).toEqual(["tester-cart:cart", "tester-checkout:checkout", "tester-search:search"]);
  expect(run.areas).toEqual(["search", "cart", "checkout"]);
  expect(run.dead).toEqual([]);
  expect(run.costUsd).toBe(1 + 3 * 2);
});

test("a planner that saves no plan is retried, then the run fails", async () => {
  let attempts = 0;
  const roles = fakeRoles([], {
    plan: async () => {
      attempts++;
      return { result: result(1), areas: undefined };
    },
  });
  await expect(orchestrateRun(roles, fast)).rejects.toThrow(/test plan/);
  expect(attempts).toBe(2);
});

test("a crashing tester is retried; one that keeps crashing goes to the dead letters", async () => {
  const events: QueueEvent[] = [];
  let cartAttempts = 0;
  const roles = fakeRoles([area("search"), area("cart")], {
    test: async (_agent, areaId) => {
      if (areaId === "cart") {
        cartAttempts++;
        throw new Error("browser crashed");
      }
      return result(2);
    },
  });
  const run = await orchestrateRun(roles, { ...fast, onEvent: (e) => events.push(e) });

  expect(cartAttempts).toBe(2);
  expect(run.dead).toEqual([{ jobId: "tester-cart", attempts: 2, error: "browser crashed" }]);
  expect(run.costUsd).toBe(1 + 2);
  expect(events.filter((e) => e.type === "job_dead").map((e) => e.jobId)).toEqual(["tester-cart"]);
});
