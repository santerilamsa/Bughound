/**
 * Server side of the live view: follows a run's trace.jsonl as the recorder
 * appends to it and sends each new line as a Server-Sent Event. The file is
 * the run's own log, so a browser that reconnects with Last-Event-ID (the
 * line's seq) gets exactly the lines it missed, and a finished run plays the
 * same way as a running one.
 */
import { TRACE_FILE, TRACE_VERSION, type TraceHeader, type TraceLine } from "@bughound/orchestrator/trace-file";
import { closeSync, existsSync, fstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";

/** Tool result text sent live; the whole text (up to the trace's own cut) is in the run viewer. */
export const LIVE_TOOL_TEXT = 600;

/** Reads the lines a trace file has gained since the previous call. */
export interface TraceTail {
  readonly header: TraceHeader | undefined;
  read(): TraceLine[];
}

export function tailTrace(path: string): TraceTail {
  let offset = 0;
  let rest = Buffer.alloc(0);
  let header: TraceHeader | undefined;
  return {
    get header() {
      return header;
    },
    read() {
      if (!existsSync(path)) return [];
      const fd = openSync(path, "r");
      let added: Buffer;
      try {
        const size = fstatSync(fd).size;
        if (size <= offset) return [];
        added = Buffer.alloc(size - offset);
        readSync(fd, added, 0, added.length, offset);
        offset = size;
      } finally {
        closeSync(fd);
      }
      // Only whole lines: the recorder may be half way through one. "\n" is one
      // byte that never occurs inside a UTF-8 character, so cutting there is safe.
      const all = Buffer.concat([rest, added]);
      const end = all.lastIndexOf(10);
      if (end < 0) {
        rest = all;
        return [];
      }
      rest = all.subarray(end + 1);
      const lines: TraceLine[] = [];
      for (const text of all.subarray(0, end).toString("utf8").split("\n")) {
        if (!text) continue;
        const parsed = JSON.parse(text) as TraceHeader | TraceLine;
        if (header) {
          lines.push(parsed as TraceLine);
        } else {
          header = parsed as TraceHeader;
          if (typeof header.traceVersion !== "number") throw new Error(`${path} is not a BugHound trace.`);
          if (header.traceVersion > TRACE_VERSION) throw new Error(`${path} is trace version ${header.traceVersion}; this code reads up to ${TRACE_VERSION}.`);
        }
      }
      return lines;
    },
  };
}

/** A line without the heavy parts: long tool results (accessibility snapshots) are cut. Images are never in lines, only their paths. */
export function lightLine(line: TraceLine): TraceLine {
  if (line.source !== "agent" || line.event.type !== "tool_result") return line;
  const { text } = line.event;
  if (text.length <= LIVE_TOOL_TEXT) return line;
  const textLength = "textLength" in line.event && line.event.textLength !== undefined ? line.event.textLength : text.length;
  return { ...line, event: { ...line.event, text: text.slice(0, LIVE_TOOL_TEXT), textLength } };
}

type JobStatus = "queued" | "running" | "retrying" | "done" | "dead";

/** Follows the queue's events to tell when the run is over. */
export function createJobWatch() {
  const jobs = new Map<string, JobStatus>();
  return {
    add(line: TraceLine) {
      if (line.source !== "queue") return;
      const e = line.event;
      const status: JobStatus =
        e.type === "job_queued" ? "queued" : e.type === "job_started" ? "running" : e.type === "job_failed" ? (e.willRetry ? "retrying" : "dead") : e.type === "job_done" ? "done" : "dead";
      jobs.set(e.jobId, status);
    },
    /** The reporter is the last job; a planner that gave up ends the run before the testers. */
    ended() {
      const reporter = jobs.get("reporter");
      return reporter === "done" || reporter === "dead" || jobs.get("planner") === "dead";
    },
    /** No job queued or working. A run with no findings has no reporter, so this plus a quiet moment also means the end. */
    settled() {
      return jobs.size > 0 && [...jobs.values()].every((s) => s === "done" || s === "dead");
    },
  };
}

export const sseLine = (line: TraceLine) => `id: ${line.seq}\ndata: ${JSON.stringify(line)}\n\n`;
export const sseEvent = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

export interface RunStreamOptions {
  /** The run's folder (trace.jsonl, maybe run.json). */
  dir: string;
  /** Send only lines after this seq: the browser's Last-Event-ID. */
  after?: number;
  pollMs?: number;
  /** How long all jobs must have been settled, with no new line, before a run without a reporter counts as finished. */
  quietMs?: number;
  /** Comment line that keeps proxies from closing an idle connection. */
  pingMs?: number;
  signal?: AbortSignal;
  now?: () => number;
}

/**
 * The event stream of one run: `header` first, then one message per trace
 * line (id = seq), and `end` once the run is over, after which the stream
 * closes. The browser must close its EventSource on `end`, or it reconnects.
 */
export function createRunStream(opts: RunStreamOptions): ReadableStream<Uint8Array> {
  const { dir, after = 0, pollMs = 300, quietMs = 15_000, pingMs = 15_000, signal, now = Date.now } = opts;
  const tail = tailTrace(join(dir, TRACE_FILE));
  const jobs = createJobWatch();
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  return new ReadableStream({
    start(controller) {
      let sentHeader = false;
      let lastLine = now();
      let lastSent = now();
      const send = (text: string) => {
        controller.enqueue(encoder.encode(text));
        lastSent = now();
      };
      const stop = () => {
        closed = true;
        clearInterval(timer);
      };
      const tick = () => {
        if (closed) return;
        try {
          const lines = tail.read();
          if (lines.length) lastLine = now();
          if (!sentHeader && tail.header) {
            send(sseEvent("header", tail.header));
            sentHeader = true;
          }
          let chunk = "";
          for (const line of lines) {
            jobs.add(line);
            if (line.seq > after) chunk += sseLine(lightLine(line));
          }
          if (chunk) send(chunk);
          // The eval writes run.json once the run is over.
          if (jobs.ended() || existsSync(join(dir, "run.json")) || (jobs.settled() && now() - lastLine >= quietMs)) {
            send(sseEvent("end", {}));
            stop();
            controller.close();
            return;
          }
          if (now() - lastSent >= pingMs) send(": ping\n\n");
        } catch (err) {
          send(sseEvent("failure", { message: err instanceof Error ? err.message : String(err) }));
          stop();
          controller.close();
        }
      };
      tick();
      if (!closed) timer = setInterval(tick, pollMs);
      signal?.addEventListener("abort", stop);
    },
    cancel() {
      closed = true;
      clearInterval(timer);
    },
  });
}

/** The seq to continue after: EventSource sends Last-Event-ID when it reconnects. */
export function resumeAfter(request: Request): number {
  const id = request.headers.get("last-event-id") ?? new URL(request.url).searchParams.get("after");
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : 0;
}
