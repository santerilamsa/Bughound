import type { TraceLine } from "@bughound/orchestrator/trace-file";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createJobWatch, createRunStream, LIVE_TOOL_TEXT, lightLine, resumeAfter, tailTrace } from "./stream";

const header = { traceVersion: 1, runId: "live", startedAt: "2026-12-19T10:00:00.000Z", runner: "api", model: "m", effort: "low", url: "http://x", promptsVersion: "v3", descriptionsVersion: "v2" };

let seq = 0;
const queue = (event: Record<string, unknown>): TraceLine => ({ seq: ++seq, at: seq * 10, source: "queue", event }) as TraceLine;
const agent = (event: Record<string, unknown>): TraceLine => ({ seq: ++seq, at: seq * 10, source: "agent", event }) as TraceLine;
const json = (l: object) => `${JSON.stringify(l)}\n`;

let dir: string;
let path: string;
beforeEach(() => {
  seq = 0;
  dir = mkdtempSync(join(tmpdir(), "bughound-live-"));
  path = join(dir, "trace.jsonl");
  writeFileSync(path, json(header));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("tailTrace", () => {
  it("returns only the lines added since the last read", () => {
    const tail = tailTrace(path);
    appendFileSync(path, json(queue({ type: "job_queued", jobId: "planner" })));
    expect(tail.read().map((l) => l.seq)).toEqual([1]);
    expect(tail.header?.runId).toBe("live");
    expect(tail.read()).toEqual([]);
    appendFileSync(path, json(queue({ type: "job_started", jobId: "planner", attempt: 1 })) + json(agent({ type: "text", agent: "planner", text: "ok" })));
    expect(tail.read().map((l) => l.seq)).toEqual([2, 3]);
  });

  it("waits for a half-written line, also one cut inside a multi-byte character", () => {
    const tail = tailTrace(path);
    const whole = Buffer.from(json(agent({ type: "text", agent: "planner", text: "Ostoskori näyttää väärän määrän" })));
    const cut = whole.indexOf(Buffer.from("ä")) + 1; // between the two bytes of "ä"
    appendFileSync(path, whole.subarray(0, cut));
    expect(tail.read()).toEqual([]);
    appendFileSync(path, whole.subarray(cut));
    expect(tail.read()).toMatchObject([{ seq: 1, event: { text: "Ostoskori näyttää väärän määrän" } }]);
  });

  it("refuses a newer trace format", () => {
    writeFileSync(path, json({ ...header, traceVersion: 99 }));
    expect(() => tailTrace(path).read()).toThrow(/version 99/);
  });
});

describe("lightLine", () => {
  it("cuts long tool results and remembers the whole length", () => {
    const long = agent({ type: "tool_result", agent: "t", id: "1", tool: "browser_snapshot", isError: false, images: 0, text: "x".repeat(5000) });
    const light = lightLine(long) as Extract<TraceLine, { source: "agent" }>;
    expect(light.event).toMatchObject({ textLength: 5000 });
    expect((light.event as { text: string }).text).toHaveLength(LIVE_TOOL_TEXT);
    // The trace had already cut it: the original length wins.
    const cutBefore = agent({ type: "tool_result", agent: "t", id: "2", tool: "browser_snapshot", isError: false, images: 0, text: "x".repeat(5000), textLength: 90_000 });
    expect(lightLine(cutBefore).event).toMatchObject({ textLength: 90_000 });
    const short = agent({ type: "text", agent: "t", text: "x".repeat(5000) });
    expect(lightLine(short)).toBe(short);
  });
});

describe("createJobWatch", () => {
  it("ends with the reporter, or with a planner that gave up", () => {
    const jobs = createJobWatch();
    for (const l of [queue({ type: "job_queued", jobId: "planner" }), queue({ type: "job_done", jobId: "planner", attempt: 1 }), queue({ type: "job_queued", jobId: "reporter" })]) jobs.add(l);
    expect([jobs.ended(), jobs.settled()]).toEqual([false, false]);
    jobs.add(queue({ type: "job_done", jobId: "reporter", attempt: 1 }));
    expect(jobs.ended()).toBe(true);

    const failed = createJobWatch();
    failed.add(queue({ type: "job_failed", jobId: "planner", attempt: 2, error: "x", willRetry: false }));
    expect(failed.ended()).toBe(true);
  });
});

/** Reads the stream's text until `until` matches or the stream closes. */
async function readStream(stream: ReadableStream<Uint8Array>, until?: (text: string) => boolean) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value);
    if (until?.(text)) {
      await reader.cancel();
      break;
    }
  }
  return text;
}
const ids = (text: string) => [...text.matchAll(/^id: (\d+)$/gm)].map((m) => Number(m[1]));

describe("createRunStream", () => {
  const finished = () => [
    queue({ type: "job_queued", jobId: "planner" }),
    queue({ type: "job_started", jobId: "planner", attempt: 1 }),
    agent({ type: "text", agent: "planner", text: "Suunnitelma valmis." }),
    queue({ type: "job_done", jobId: "planner", attempt: 1 }),
    queue({ type: "job_queued", jobId: "reporter" }),
    queue({ type: "job_done", jobId: "reporter", attempt: 1 }),
  ];

  it("sends the header, every line with its seq as id, then end, and closes", async () => {
    appendFileSync(path, finished().map(json).join(""));
    const text = await readStream(createRunStream({ dir, pollMs: 5 }));
    expect(text.startsWith("event: header\n")).toBe(true);
    expect(ids(text)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(text.endsWith("event: end\ndata: {}\n\n")).toBe(true);
  });

  it("continues after Last-Event-ID on reconnect: no line twice, none lost", async () => {
    const lines = finished();
    appendFileSync(path, lines.slice(0, 3).map(json).join(""));
    // First connection: reads what is there, then drops.
    const first = await readStream(createRunStream({ dir, pollMs: 5 }), (t) => ids(t).includes(3));
    expect(ids(first)).toEqual([1, 2, 3]);
    // Meanwhile the run goes on.
    appendFileSync(path, lines.slice(3).map(json).join(""));
    const request = new Request("http://localhost/live/x/tapahtumat", { headers: { "Last-Event-ID": "3" } });
    const second = await readStream(createRunStream({ dir, pollMs: 5, after: resumeAfter(request) }));
    expect(ids(second)).toEqual([4, 5, 6]);
    expect(second).toContain("event: end");
  });

  it("sends lines as the recorder writes them", async () => {
    const lines = finished();
    const stream = createRunStream({ dir, pollMs: 5 });
    const writer = (async () => {
      for (const line of lines) {
        await new Promise((r) => setTimeout(r, 15));
        appendFileSync(path, json(line));
      }
    })();
    const text = await readStream(stream);
    await writer;
    expect(ids(text)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("ends a run without a reporter once all jobs are over and the trace has gone quiet", async () => {
    let clock = 0;
    appendFileSync(path, finished().slice(0, 4).map(json).join(""));
    const stream = createRunStream({ dir, pollMs: 5, quietMs: 1000, now: () => clock });
    const reading = readStream(stream);
    await new Promise((r) => setTimeout(r, 30));
    clock = 1000;
    const text = await reading;
    expect(ids(text)).toEqual([1, 2, 3, 4]);
    expect(text).toContain("event: end");
  });

  it("ends when the eval has written run.json", async () => {
    appendFileSync(path, finished().slice(0, 2).map(json).join(""));
    writeFileSync(join(dir, "run.json"), "{}");
    expect(await readStream(createRunStream({ dir, pollMs: 5 }))).toContain("event: end");
  });
});

describe("resumeAfter", () => {
  it("reads Last-Event-ID and ignores anything that is not a seq", () => {
    expect(resumeAfter(new Request("http://x/", { headers: { "Last-Event-ID": "42" } }))).toBe(42);
    expect(resumeAfter(new Request("http://x/?after=7"))).toBe(7);
    expect(resumeAfter(new Request("http://x/", { headers: { "Last-Event-ID": "abc" } }))).toBe(0);
    expect(resumeAfter(new Request("http://x/"))).toBe(0);
  });
});
