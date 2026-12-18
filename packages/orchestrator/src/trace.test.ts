import type { AgentEvent } from "@bughound/agents";
import { PROMPTS_VERSION } from "@bughound/agents";
import { DESCRIPTIONS_VERSION } from "@bughound/findings-mcp";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createTraceRecorder, MAX_TOOL_TEXT, readTrace, TRACE_VERSION, type RunEvent, type TraceLine } from "./trace.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bughound-trace-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));

/** A clock the test moves by hand. */
function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, tick: (ms: number) => (t += ms) };
}

const header = { runId: "run-1", runner: "api" as const, model: "claude-haiku-5-5", effort: "high", url: "http://localhost:4200" };
const call = (id: string): AgentEvent => ({ type: "tool_call", agent: "tester-cart", id, toolset: "browser", tool: "browser_click", input: { ref: "e1" } });
const result = (id: string, extra: Partial<Extract<AgentEvent, { type: "tool_result" }>> = {}): AgentEvent => ({
  type: "tool_result",
  agent: "tester-cart",
  id,
  tool: "browser_click",
  isError: false,
  text: "ok",
  images: 0,
  ...extra,
});

test("the header names the tool descriptions version the run asked for", () => {
  const trace = createTraceRecorder(dir, { ...header, descriptionsVersion: "v1" });
  expect(readTrace(trace.path).header.descriptionsVersion).toBe("v1");
  const unset = createTraceRecorder(dir, { ...header, descriptionsVersion: undefined });
  expect(readTrace(unset.path).header.descriptionsVersion).toBe(DESCRIPTIONS_VERSION);
});

test("the first line is a versioned header; every event after it gets seq and time since the start", () => {
  const time = clock(Date.UTC(2026, 11, 18, 8, 0, 0));
  const trace = createTraceRecorder(dir, { ...header, bugs: ["BUG_A"] }, { now: time.now });
  time.tick(5);
  trace.queue({ type: "job_started", jobId: "planner", attempt: 1 });
  time.tick(10);
  trace.agent({ type: "thinking", agent: "planner", text: "", tokens: 270 });
  trace.agent({ type: "text", agent: "planner", text: "Let me look." });

  const { header: saved, lines } = readTrace(trace.path);
  expect(saved).toEqual({
    traceVersion: TRACE_VERSION,
    startedAt: "2026-12-18T08:00:00.000Z",
    promptsVersion: PROMPTS_VERSION,
    descriptionsVersion: DESCRIPTIONS_VERSION,
    ...header,
    bugs: ["BUG_A"],
  });
  expect(lines).toEqual([
    { seq: 1, at: 5, source: "queue", event: { type: "job_started", jobId: "planner", attempt: 1 } },
    { seq: 2, at: 15, source: "agent", event: { type: "thinking", agent: "planner", text: "", tokens: 270 } },
    { seq: 3, at: 15, source: "agent", event: { type: "text", agent: "planner", text: "Let me look." } },
  ]);
  // The dashboard reads trace lines as its own run events.
  const asRunEvents: RunEvent[] = lines;
  expect(asRunEvents).toHaveLength(3);
});

test("a tool result gets the time since its own call, also when calls of different agents overlap", () => {
  const time = clock();
  const trace = createTraceRecorder(dir, header, { now: time.now });
  trace.agent(call("t1"));
  time.tick(100);
  trace.agent({ ...call("t1"), agent: "tester-checkout" });
  time.tick(250);
  trace.agent(result("t1"));
  time.tick(50);
  trace.agent({ ...result("t1"), agent: "tester-checkout" });
  trace.agent(result("never-called"));

  const results = readTrace(trace.path).lines.flatMap((l) => (l.source === "agent" && l.event.type === "tool_result" ? [l.event] : []));
  expect(results.map((e) => [e.agent, e.durationMs])).toEqual([
    ["tester-cart", 350],
    ["tester-checkout", 300],
    ["tester-cart", undefined],
  ]);
});

test("long tool results are cut, keeping the original length", () => {
  const trace = createTraceRecorder(dir, header);
  const snapshot = "x".repeat(MAX_TOOL_TEXT + 1234);
  trace.agent(call("t1"));
  trace.agent(result("t1", { text: snapshot }));
  trace.agent(call("t2"));
  trace.agent(result("t2", { text: "short" }));

  const [long, short] = readTrace(trace.path).lines.filter((l) => l.event.type === "tool_result");
  expect(long?.event).toMatchObject({ textLength: MAX_TOOL_TEXT + 1234 });
  expect((long?.event as { text: string }).text).toHaveLength(MAX_TOOL_TEXT);
  expect(short?.event).toMatchObject({ text: "short" });
  expect(short?.event).not.toHaveProperty("textLength");
});

test("screenshots are saved as files next to the trace, not inlined", () => {
  const trace = createTraceRecorder(dir, header);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 4, 5]);
  trace.agent(call("t1"));
  trace.agent(result("t1", { images: 1, imageData: [{ mediaType: "image/png", data: png.toString("base64") }] }));
  trace.agent(call("t2"));
  trace.agent(
    result("t2", {
      images: 2,
      imageData: [
        { mediaType: "image/png", data: png.toString("base64") },
        { mediaType: "image/jpeg", data: jpg.toString("base64") },
      ],
    }),
  );

  const raw = readFileSync(trace.path, "utf8");
  expect(raw).not.toContain(png.toString("base64"));
  const [one, two] = readTrace(trace.path).lines.filter((l): l is TraceLine & { source: "agent" } => l.event.type === "tool_result");
  expect(one?.event).toMatchObject({ images: 1, screenshots: ["screenshots/2.png"] });
  expect(one?.event).not.toHaveProperty("imageData");
  expect(two?.event).toMatchObject({ images: 2, screenshots: ["screenshots/4-1.png", "screenshots/4-2.jpg"] });
  expect(readFileSync(join(dir, "screenshots", "2.png"))).toEqual(png);
  expect(readFileSync(join(dir, "screenshots", "4-2.jpg"))).toEqual(jpg);
});

test("a trace from a newer format version is refused, not misread", () => {
  const path = join(dir, "trace.jsonl");
  writeFileSync(path, `${JSON.stringify({ traceVersion: TRACE_VERSION + 1, runId: "x" })}\n`);
  expect(() => readTrace(path)).toThrow(/trace version/);
  writeFileSync(path, `${JSON.stringify({ seq: 1 })}\n`);
  expect(() => readTrace(path)).toThrow(/not a BugHound trace/);
});
