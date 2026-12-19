import { describe, expect, it } from "vitest";
import { mockRun } from "./mock-run";
import { buildRunView } from "./state";
import type { RunEvent } from "./types";

const total = (costUsd: number) => ({ inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0, costUsd });

const call = (at: number, id: string, tool: string, input: unknown): RunEvent => ({
  at,
  source: "agent",
  event: { type: "tool_call", agent: "tester-a", id, toolset: "findings", tool, input },
});
const result = (at: number, id: string, text: string, isError = false): RunEvent => ({
  at,
  source: "agent",
  event: { type: "tool_result", agent: "tester-a", id, tool: "create_finding", isError, text, images: 0 },
});
const bug = { title: "Bugi", severity: "high", url: "/", steps: ["a"], expected: "b", actual: "c" };

describe("buildRunView", () => {
  it("shows a finding only once the server has accepted it", () => {
    const sent = call(0, "1", "create_finding", bug);
    expect(buildRunView([sent]).findings).toEqual([]);
    expect(buildRunView([sent, result(1, "1", "Invalid", true)]).findings).toEqual([]);
    expect(buildRunView([sent, result(1, "1", '{"finding": {"id": 7, "title": "cut off')]).findings).toMatchObject([
      { id: 7, title: "Bugi", agent: "tester-a" },
    ]);
  });

  it("keeps the cost of a failed attempt and marks its open call interrupted", () => {
    const usage = (at: number, costUsd: number): RunEvent => ({
      at,
      source: "agent",
      event: { type: "usage", agent: "tester-a", turn: 1, usage: total(costUsd), total: total(costUsd) },
    });
    const view = buildRunView([
      { at: 0, source: "queue", event: { type: "job_started", jobId: "tester-a", attempt: 1 } },
      usage(1, 0.25),
      call(2, "1", "browser_snapshot", {}),
      { at: 3, source: "queue", event: { type: "job_failed", jobId: "tester-a", attempt: 1, error: "x", willRetry: true } },
      { at: 4, source: "queue", event: { type: "job_started", jobId: "tester-a", attempt: 2 } },
      usage(5, 0.5),
    ]);
    expect(view.costUsd).toBeCloseTo(0.75);
    expect(view.calls[0]?.interrupted).toBe(true);
    expect(view.agents).toMatchObject([{ id: "tester-a", status: "running", attempt: 2 }]);
  });

  it("builds the whole mock run", () => {
    const view = buildRunView(mockRun.events);
    expect(view.agents.map((a) => [a.id, a.status])).toEqual([
      ["planner", "done"],
      ["tester-haku", "done"],
      ["tester-kori", "done"],
      ["tester-kassa", "done"],
      ["reporter", "done"],
    ]);
    expect(view.findings.map((f) => f.id)).toEqual([1, 2, 3]);
    expect(view.calls.filter((c) => !c.result).map((c) => c.interrupted)).toEqual([true]);
  });
});

describe("tool results", () => {
  it("drops terminal colour codes from the result text", () => {
    const sent = call(0, "1", "browser_type", {});
    const view = buildRunView([sent, result(1, "1", "Call log:\u001b[2m - waiting\u001b[22m", true)]);
    expect(view.calls[0]?.result?.text).toBe("Call log: - waiting");
  });
});
