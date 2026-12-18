import type Anthropic from "@anthropic-ai/sdk";
import { addUsage, emptyUsage, supportsServerFallbacks, usageOf, type Budget, type Usage } from "./cost.ts";
import type { McpToolset } from "./mcp.ts";

/** What happens during a run; the orchestrator forwards these to the dashboard (SSE). */
export type AgentEvent =
  | { type: "text"; agent: string; text: string }
  /**
   * A thinking block. Current models return it with empty text unless thinking
   * display is "summarized"; `redacted` blocks carry no text at all. `tokens` is
   * Claude Code's own estimate of the thinking tokens before the block.
   */
  | { type: "thinking"; agent: string; text: string; redacted?: boolean; tokens?: number }
  | { type: "tool_call"; agent: string; id: string; toolset: string; tool: string; input: unknown }
  | {
      type: "tool_result";
      agent: string;
      id: string;
      tool: string;
      isError: boolean;
      /** The whole text of the result; whoever stores it may shorten it. */
      text: string;
      images: number;
      /** The images themselves (base64), for the trace; not for logs or the browser. */
      imageData?: ToolImage[];
    }
  | { type: "usage"; agent: string; turn: number; usage: Usage; total: Usage }
  | { type: "done"; agent: string; reason: StopReason; turns: number; total: Usage };

export interface ToolImage {
  mediaType: string;
  /** Base64. */
  data: string;
}

export type StopReason = "finished" | "max_turns" | "refusal" | "max_tokens" | "budget";

/** The one API call the loop makes; injectable so tests can script the model. */
export type CreateMessage = (params: Anthropic.Beta.MessageCreateParamsNonStreaming) => Promise<Anthropic.Beta.BetaMessage>;

export interface AgentOptions {
  agent: string;
  model: string;
  effort: "low" | "medium" | "high" | "xhigh" | "max";
  system: string;
  task: string;
  toolsets: McpToolset[];
  createMessage: CreateMessage;
  /** Hard cap on model turns so a confused agent cannot run (and spend) forever. */
  maxTurns: number;
  /** Spending cap shared with the other agents of the run; checked before every turn. */
  budget?: Budget;
  /**
   * "summarized" asks the API for readable thinking summaries for the trace.
   * Visibility only: the model thinks (and is billed) the same either way.
   * Unset keeps the model's default, where thinking text comes back empty.
   */
  thinkingDisplay?: "summarized";
  onEvent?: (event: AgentEvent) => void;
}

export interface AgentResult {
  reason: StopReason;
  turns: number;
  finalText: string;
  usage: Usage;
}

/**
 * The run crashed (API, MCP or browser error). Carries what the finished turns
 * cost, so a retried agent's failed attempts still count towards the run.
 */
export class AgentFailedError extends Error {
  readonly agent: string;
  readonly turns: number;
  readonly usage: Usage;

  constructor(agent: string, cause: unknown, turns: number, usage: Usage) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "AgentFailedError";
    this.agent = agent;
    this.turns = turns;
    this.usage = usage;
  }
}

/**
 * The agent loop: ask the model, run the tools it asks for through MCP, send
 * the results back, repeat until it stops. A manual loop (not the SDK's tool
 * runner) so that every tool call can be reported as an event.
 */
export async function runAgent(opts: AgentOptions): Promise<AgentResult> {
  const { agent, toolsets } = opts;
  const emit = opts.onEvent ?? (() => {});
  const owner = toolOwners(toolsets);
  const tools = toolsets.flatMap((t) => t.tools);
  // If a safety classifier declines a turn, the API retries it on a fallback model (where the model has one).
  const fallbacks = supportsServerFallbacks(opts.model)
    ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
    : {};

  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.task }];
  let total = emptyUsage();
  let finalText = "";

  // Turns the API has charged for, so a crash can still report their cost.
  let paidTurns = 0;
  try {
    for (let turn = 1; turn <= opts.maxTurns; turn++) {
      if (opts.budget?.exceeded()) return done("budget", turn - 1);
      const response = await opts.createMessage({
        model: opts.model,
        max_tokens: 16000,
        system: opts.system,
        tools,
        messages,
        output_config: { effort: opts.effort },
        // Caches the growing conversation, so each turn pays full price only for what is new.
        cache_control: { type: "ephemeral" },
        ...(opts.thinkingDisplay ? { thinking: { type: "adaptive" as const, display: opts.thinkingDisplay } } : {}),
        ...fallbacks,
      });

      const usage = usageOf(opts.model, response.usage);
      total = addUsage(total, usage);
      opts.budget?.add(usage.costUsd);
      paidTurns = turn;
      emit({ type: "usage", agent, turn, usage, total });

      // Thinking blocks must go back unchanged, so the whole content is appended.
      messages.push({ role: "assistant", content: response.content });

      for (const block of response.content) {
        if (block.type === "thinking") emit({ type: "thinking", agent, text: block.thinking });
        else if (block.type === "redacted_thinking") emit({ type: "thinking", agent, text: "", redacted: true });
      }

      const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (text) {
        finalText = text;
        emit({ type: "text", agent, text });
      }

      if (response.stop_reason === "refusal") return done("refusal", turn);
      // A tool call cut off at max_tokens may look valid but be truncated: never run it.
      if (response.stop_reason === "max_tokens") return done("max_tokens", turn);

      const calls = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (calls.length === 0) return done("finished", turn);

      // All results of one turn go back in a single user message.
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        const toolset = owner.get(call.name);
        emit({ type: "tool_call", agent, id: call.id, toolset: toolset?.name ?? "?", tool: call.name, input: call.input });
        const result = toolset
          ? await toolset.call(call.name, call.input)
          : { content: [{ type: "text" as const, text: `Unknown tool ${call.name}.` }], isError: true };
        emit({
          type: "tool_result",
          agent,
          id: call.id,
          tool: call.name,
          isError: result.isError,
          text: result.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("\n"),
          ...imagesOf(result.content),
        });
        results.push({ type: "tool_result", tool_use_id: call.id, content: result.content, is_error: result.isError });
      }
      messages.push({ role: "user", content: results });
    }

    return done("max_turns", opts.maxTurns);
  } catch (err) {
    throw new AgentFailedError(agent, err, paidTurns, total);
  }

  function done(reason: StopReason, turns: number): AgentResult {
    emit({ type: "done", agent, reason, turns, total });
    return { reason, turns, finalText, usage: total };
  }
}

/** The image blocks of a tool result, counted and as data. */
export function imagesOf(content: readonly { type: string; source?: unknown }[]): { images: number; imageData?: ToolImage[] } {
  const imageData = content.flatMap((c) => {
    const source = c.source as { type?: string; media_type?: string; data?: string } | undefined;
    return c.type === "image" && source?.type === "base64" && source.media_type && source.data
      ? [{ mediaType: source.media_type, data: source.data }]
      : [];
  });
  const images = content.filter((c) => c.type === "image").length;
  return imageData.length ? { images, imageData } : { images };
}

function toolOwners(toolsets: McpToolset[]) {
  const owner = new Map<string, McpToolset>();
  for (const set of toolsets) {
    for (const tool of set.tools) {
      const other = owner.get(tool.name);
      if (other) throw new Error(`Tool ${tool.name} is offered by both ${other.name} and ${set.name}.`);
      owner.set(tool.name, set);
    }
  }
  return owner;
}
