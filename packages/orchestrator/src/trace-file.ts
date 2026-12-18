/**
 * The trace file format and its reader, apart from the recorder so that a
 * reader (the dashboard) needs nothing at run time but node:fs. See trace.ts.
 */
import type { AgentEvent } from "@bughound/agents";
import { readFileSync } from "node:fs";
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

/** Parses the text of a trace file; refuses a format newer than this code knows. */
export function parseTrace(text: string, name = "trace"): { header: TraceHeader; lines: TraceLine[] } {
  const [first, ...rest] = text.split("\n").filter(Boolean);
  if (!first) throw new Error(`${name} is empty.`);
  const header = JSON.parse(first) as TraceHeader;
  if (typeof header.traceVersion !== "number") throw new Error(`${name} is not a BugHound trace.`);
  if (header.traceVersion > TRACE_VERSION) throw new Error(`${name} is trace version ${header.traceVersion}; this code reads up to ${TRACE_VERSION}.`);
  return { header, lines: rest.map((l) => JSON.parse(l) as TraceLine) };
}

/** Reads a saved trace; refuses a format newer than this code knows. */
export function readTrace(path: string): { header: TraceHeader; lines: TraceLine[] } {
  return parseTrace(readFileSync(path, "utf8"), path);
}
