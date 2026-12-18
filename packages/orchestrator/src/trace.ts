/**
 * The trace of a run: every step of every agent, one JSON line each, in
 * trace.jsonl in the run's folder. The first line is a header that says how
 * the run was made; after it, every line is a `TraceLine`, which is also a
 * `RunEvent`, so the dashboard reads saved runs and live runs alike.
 *
 * Bump TRACE_VERSION on every change to the format that a reader would notice,
 * and note it here:
 * - 1: first version.
 */
import type { AgentEvent, ToolImage } from "@bughound/agents";
import { PROMPTS_VERSION } from "@bughound/agents";
import { DESCRIPTIONS_VERSION } from "@bughound/findings-mcp";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { QueueEvent } from "./queue.ts";
import { MAX_TOOL_TEXT, SCREENSHOT_DIR, TRACE_FILE, TRACE_VERSION, type TraceHeader, type TracedToolResult, type TraceLine } from "./trace-file.ts";

export * from "./trace-file.ts";

export type TraceHeaderInput = Omit<TraceHeader, "traceVersion" | "startedAt" | "promptsVersion" | "descriptionsVersion"> & {
  /** The tool descriptions the run's agents saw; the findings server's default when absent. */
  descriptionsVersion?: string;
};

export interface TraceRecorder {
  /** The trace file. */
  readonly path: string;
  agent(event: AgentEvent): void;
  queue(event: QueueEvent): void;
}

const extensions: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };

/** Starts a new trace in `dir`, replacing an earlier one there. */
export function createTraceRecorder(dir: string, header: TraceHeaderInput, opts: { now?: () => number } = {}): TraceRecorder {
  const now = opts.now ?? Date.now;
  const start = now();
  const path = join(dir, TRACE_FILE);
  mkdirSync(dir, { recursive: true });
  const full: TraceHeader = {
    traceVersion: TRACE_VERSION,
    startedAt: new Date(start).toISOString(),
    promptsVersion: PROMPTS_VERSION,
    ...header,
    descriptionsVersion: header.descriptionsVersion ?? DESCRIPTIONS_VERSION,
  };
  writeFileSync(path, `${JSON.stringify(full)}\n`);

  let seq = 0;
  // When each open tool call started, by agent and call id.
  const callStarts = new Map<string, number>();
  const write = (line: TraceLine) => appendFileSync(path, `${JSON.stringify(line)}\n`);

  function saveImages(lineSeq: number, images: ToolImage[]) {
    mkdirSync(join(dir, SCREENSHOT_DIR), { recursive: true });
    return images.map((image, i) => {
      const name = `${SCREENSHOT_DIR}/${lineSeq}${images.length > 1 ? `-${i + 1}` : ""}.${extensions[image.mediaType] ?? "bin"}`;
      writeFileSync(join(dir, name), Buffer.from(image.data, "base64"));
      return name;
    });
  }

  return {
    path,
    agent(event) {
      const at = now() - start;
      const lineSeq = ++seq;
      const key = `${event.agent}\u0000${"id" in event ? event.id : ""}`;
      if (event.type === "tool_call") callStarts.set(key, at);
      if (event.type !== "tool_result") return write({ seq: lineSeq, at, source: "agent", event });

      const { imageData, text, ...rest } = event;
      const started = callStarts.get(key);
      callStarts.delete(key);
      const traced: TracedToolResult = {
        ...rest,
        text: text.length > MAX_TOOL_TEXT ? text.slice(0, MAX_TOOL_TEXT) : text,
        ...(text.length > MAX_TOOL_TEXT ? { textLength: text.length } : {}),
        ...(started === undefined ? {} : { durationMs: at - started }),
        ...(imageData?.length ? { screenshots: saveImages(lineSeq, imageData) } : {}),
      };
      write({ seq: lineSeq, at, source: "agent", event: traced });
    },
    queue(event) {
      write({ seq: ++seq, at: now() - start, source: "queue", event });
    },
  };
}
