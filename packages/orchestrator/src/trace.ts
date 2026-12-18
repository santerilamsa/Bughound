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
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { QueueEvent } from "./queue.ts";

export const TRACE_VERSION = 1;
export const TRACE_FILE = "trace.jsonl";
/** Screenshots are saved here, next to the trace; lines refer to them by relative path. */
export const SCREENSHOT_DIR = "screenshots";
/** Tool results longer than this (characters) are cut; accessibility snapshots can be huge. */
export const MAX_TOOL_TEXT = 20_000;

/**
 * One line of the run's event stream. `at` is milliseconds since the run
 * started: the events carry no time of their own, so whoever forwards them
 * stamps it.
 */
export type RunEvent = { at: number; source: "agent"; event: AgentEvent } | { at: number; source: "queue"; event: QueueEvent };

type ToolResultEvent = Extract<AgentEvent, { type: "tool_result" }>;

/** A tool result as saved: images as files, long text cut, time taken added. */
export type TracedToolResult = Omit<ToolResultEvent, "imageData"> & {
  /** Since the matching tool_call. */
  durationMs?: number;
  /** Length of the whole text, present only when `text` was cut. */
  textLength?: number;
  /** Paths of the result's images, relative to the trace file. */
  screenshots?: string[];
};

export type TracedAgentEvent = Exclude<AgentEvent, { type: "tool_result" }> | TracedToolResult;

export type TraceLine = { seq: number } & (
  | { at: number; source: "agent"; event: TracedAgentEvent }
  | { at: number; source: "queue"; event: QueueEvent }
);

export interface TraceHeader {
  traceVersion: number;
  runId: string;
  /** ISO time; `at` of every line counts from here. */
  startedAt: string;
  /** "api" is our own agent loop, "claude-code" is `claude -p`. */
  runner: "api" | "claude-code";
  claudeCodeVersion?: string;
  model: string;
  effort: string;
  url: string;
  promptsVersion: string;
  descriptionsVersion: string;
  thinkingDisplay?: string;
  /** Planted bugs that were on (eval runs only). */
  bugs?: string[];
}

export type TraceHeaderInput = Omit<TraceHeader, "traceVersion" | "startedAt" | "promptsVersion" | "descriptionsVersion">;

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
    descriptionsVersion: DESCRIPTIONS_VERSION,
    ...header,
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

/** Reads a saved trace; refuses a format newer than this code knows. */
export function readTrace(path: string): { header: TraceHeader; lines: TraceLine[] } {
  const [first, ...rest] = readFileSync(path, "utf8").split("\n").filter(Boolean);
  if (!first) throw new Error(`${path} is empty.`);
  const header = JSON.parse(first) as TraceHeader;
  if (typeof header.traceVersion !== "number") throw new Error(`${path} is not a BugHound trace.`);
  if (header.traceVersion > TRACE_VERSION) throw new Error(`${path} is trace version ${header.traceVersion}; this code reads up to ${TRACE_VERSION}.`);
  return { header, lines: rest.map((l) => JSON.parse(l) as TraceLine) };
}
