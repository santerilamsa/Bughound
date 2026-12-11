import type Anthropic from "@anthropic-ai/sdk";
import type { CreateMessage } from "@bughound/agents";
import type { Finding } from "@bughound/findings-mcp";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { judgeAndScore, loadRun, saveRun, selectBugs, type RunRecord } from "./record.ts";
import { shopEnv } from "./shop.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bughound-eval-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const finding = (id: number): Finding => ({
  id,
  runId: "run-1",
  agentId: "tester-1",
  title: `finding ${id}`,
  severity: "high",
  url: "/ostoskori",
  steps: ["step"],
  expected: "x",
  actual: "y",
  screenshot: null,
  descriptionsVersion: "v2",
  createdAt: "2026-01-01T00:00:00.000Z",
});

const record: RunRecord = { runId: "run-1", bugs: ["BUG_DISCOUNT_STACKS"], findings: [finding(1), finding(2)] };

/** A judge that answers with the given value and records what it was asked. */
function fakeJudge(answer: unknown) {
  const requests: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const createMessage: CreateMessage = async (params) => {
    requests.push(params);
    return {
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify(answer) }],
      usage: { input_tokens: 1_000_000, output_tokens: 0 },
    } as unknown as Anthropic.Beta.BetaMessage;
  };
  return { requests, llm: { model: "claude-sonnet-5-5", createMessage } };
}

test("a saved run can be loaded again", () => {
  saveRun(dir, record);
  expect(loadRun(dir, "run-1")).toEqual(record);
  expect(loadRun(dir, "other")).toBeUndefined();
});

test("manual scoring waits until a human has judged every finding", async () => {
  const first = await judgeAndScore(dir, record);
  expect(first.score).toBeUndefined();

  const file = JSON.parse(readFileSync(first.path, "utf8"));
  expect(Object.keys(file.bugs)).toEqual(["BUG_DISCOUNT_STACKS"]);
  file.judgments[0].bug = "BUG_DISCOUNT_STACKS";
  file.judgments[1].bug = null;
  writeFileSync(first.path, JSON.stringify(file));

  const second = await judgeAndScore(dir, record);
  expect(second.score?.findings).toMatchObject({ recall: 1, precision: 0.5 });
  expect(JSON.parse(readFileSync(join(dir, "run-1", "score.json"), "utf8")).judge).toBe("manual");
});

test("the model judge sees only the bugs that were on, and its verdicts are reused", async () => {
  const judge = fakeJudge({
    judgments: [
      { findingId: 1, bug: "BUG_DISCOUNT_STACKS", reason: "same" },
      { findingId: 2, bug: null, reason: "other" },
    ],
  });
  const first = await judgeAndScore(dir, record, { llm: judge.llm });
  await judgeAndScore(dir, record, { llm: judge.llm });

  expect(judge.requests).toHaveLength(1);
  expect(JSON.stringify(judge.requests[0])).not.toContain("BUG_NEGATIVE_QUANTITY");
  expect(first.judgments.costUsd).toBe(2);
  expect(first.score?.findings.precision).toBe(0.5);
});

test("a finding the model judge skips is left for a human", async () => {
  const judge = fakeJudge({ judgments: [{ findingId: 1, bug: null, reason: "other" }] });
  const judged = await judgeAndScore(dir, record, { llm: judge.llm });

  expect(judged.score).toBeUndefined();
  expect(judged.judgments.judgments.map((j) => j.bug)).toEqual([null, "?"]);
});

test("bug selection and the shop's flags", () => {
  expect(selectBugs("none")).toEqual([]);
  expect(selectBugs("all")).toHaveLength(8);
  expect(() => selectBugs("BUG_NOPE")).toThrow(/Unknown/);

  const env = shopEnv(["BUG_DISCOUNT_STACKS"], { NEXT_PUBLIC_BUG_NEGATIVE_QUANTITY: "1", ANTHROPIC_API_KEY: "test" });
  expect(env.NEXT_PUBLIC_BUG_DISCOUNT_STACKS).toBe("1");
  expect(env.NEXT_PUBLIC_BUG_NEGATIVE_QUANTITY).toBe("0");
  expect(env.ANTHROPIC_API_KEY).toBeUndefined();
});
