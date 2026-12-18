/**
 * The same agents run through Claude Code in print mode (`claude -p`) instead
 * of our own loop: they use the user's Claude subscription, so there is no
 * separate API bill. Prompts, tasks and MCP servers are the same as with the
 * API. The harness around the model is Claude Code's own, so results from the
 * two are not comparable with each other.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { addUsage, emptyUsage, hasPrice, usageOf, type Usage } from "./cost.ts";
import { AgentFailedError, imagesOf, type AgentResult, type CreateMessage, type StopReason } from "./loop.ts";
import { plannerSystem, plannerTask, reporterSystem, reporterTask, testerSystem, testerTask } from "./prompts.ts";
import { browserServer, findingsServer, type RunConfig, type ServerCommand } from "./roles.ts";

/** How to start Claude Code; tests put a fake script here. */
export interface ClaudeCommand {
  bin: string;
  prefix?: string[];
}

export const claudeCommand = (): ClaudeCommand => ({ bin: process.env.CLAUDE_BIN ?? "claude" });

/**
 * With an API key in the environment Claude Code would bill the API instead of
 * the subscription, and variables of a surrounding Claude Code session would
 * leak into the agent. The long-lived subscription token is kept.
 */
export function claudeEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = Object.fromEntries(
    Object.entries(base).filter(
      ([name]) =>
        name === "CLAUDE_CODE_OAUTH_TOKEN" || !/^(ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|ANTHROPIC_BASE_URL|CLAUDECODE|CLAUDE_CODE_.*)$/.test(name),
    ),
  );
  // Without the tool search tool, MCP tools must be loaded up front.
  return { ...env, ENABLE_TOOL_SEARCH: "false" } as unknown as NodeJS.ProcessEnv;
}

/** Throws a readable error when Claude Code cannot be started; returns its version. */
export async function claudeVersion(command: ClaudeCommand = claudeCommand()): Promise<string> {
  const child = spawn(command.bin, [...(command.prefix ?? []), "--version"], { stdio: ["ignore", "pipe", "ignore"] });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  const code = await new Promise<number | null>((resolve) => {
    child.on("error", () => resolve(null));
    child.on("close", resolve);
  });
  if (code !== 0) throw new Error(`Claude Code was not found (${command.bin}). Install it or set CLAUDE_BIN to the claude executable.`);
  return out.trim();
}

/** Nothing of the user's own setup may reach the agent: no files, shell, web, settings or other MCP servers. */
const isolation = ["--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence", "--permission-prompts", "none"];

interface StreamUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

type StreamBlock =
  | { type: "text"; text: string }
  /** Empty text with today's models: Claude Code does not ask for thinking summaries. */
  | { type: "thinking"; thinking: string }
  | { type: "redacted_thinking" }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; is_error?: boolean; content?: string | { type: string; text?: string; source?: unknown }[] };

interface ResultLine {
  type: "result";
  subtype: string;
  is_error?: boolean;
  result?: string;
  structured_output?: unknown;
  num_turns?: number;
  total_cost_usd?: number;
  usage?: StreamUsage;
}

/** Claude Code's running estimate of the thinking tokens of the response being generated. */
interface ThinkingTokensLine {
  type: "system";
  subtype: "thinking_tokens";
  estimated_tokens_delta?: number;
}

type StreamLine =
  | ResultLine
  | ThinkingTokensLine
  | { type: "system"; subtype?: string }
  | { type: "assistant" | "user"; message: { id?: string; content: StreamBlock[] | string; usage?: StreamUsage } };

/** Runs `claude -p` once and hands every line of its stream to `onLine`; `kill` ends it early. */
async function runClaude(
  command: ClaudeCommand,
  args: string[],
  input: string,
  onLine: (line: StreamLine, kill: () => void) => void,
) {
  // An empty folder outside the repository: Claude Code reads CLAUDE.md files from its working folder upwards.
  const cwd = mkdtempSync(join(tmpdir(), "bughound-agent-"));
  try {
    const child = spawn(command.bin, [...(command.prefix ?? []), "-p", "--output-format", "stream-json", "--verbose", ...args], {
      cwd,
      env: claudeEnv(),
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
    const closed = new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    // A child that exits at once closes the pipe; the exit code tells the story.
    child.stdin.on("error", () => {});
    child.stdin.end(input);
    for await (const text of createInterface({ input: child.stdout })) {
      if (!text.startsWith("{")) continue;
      onLine(JSON.parse(text) as StreamLine, () => child.kill());
    }
    return { code: await closed, stderr: stderr.trim() };
  } finally {
    rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
  }
}

const usageFrom = (model: string, u: StreamUsage): Usage =>
  hasPrice(model) ? usageOf(model, u as unknown as Anthropic.Beta.BetaUsage) : emptyUsage();

export interface ClaudeAgentOptions {
  agent: string;
  system: string;
  task: string;
  servers: Record<string, ServerCommand>;
  command?: ClaudeCommand;
}

export async function runClaudeAgent(cfg: RunConfig, opts: ClaudeAgentOptions): Promise<AgentResult> {
  const { agent } = opts;
  const emit = cfg.onEvent ?? (() => {});
  const budget = cfg.budget;
  if (budget?.exceeded()) return { reason: "budget", turns: 0, finalText: "", usage: emptyUsage() };

  const dir = join(cfg.outputDir, agent);
  mkdirSync(dir, { recursive: true });
  const mcpConfig = join(dir, "mcp.json");
  writeFileSync(mcpConfig, JSON.stringify({ mcpServers: opts.servers }, null, 2));

  const args = [
    ...["--model", cfg.model, "--effort", cfg.effort, "--system-prompt", opts.system],
    ...["--mcp-config", mcpConfig, "--allowedTools", Object.keys(opts.servers).map((s) => `mcp__${s}`).join(",")],
    ...isolation,
    ...(budget ? ["--max-budget-usd", (budget.limitUsd - budget.spentUsd()).toFixed(4)] : []),
  ];

  // One response arrives as several lines with the same message id, each repeating its usage.
  const messages = new Map<string, Usage>();
  const toolNames = new Map<string, string>();
  let finalText = "";
  let stopped: StopReason | undefined;
  let result: ResultLine | undefined;
  let thinkingTokens = 0;
  const sum = () => [...messages.values()].reduce(addUsage, emptyUsage());
  const fail = (cause: string) => {
    const usage = result?.total_cost_usd === undefined ? sum() : { ...sum(), costUsd: result.total_cost_usd };
    budget?.add(usage.costUsd);
    return new AgentFailedError(agent, new Error(cause), messages.size, usage);
  };

  let ended: { code: number | null; stderr: string };
  try {
    ended = await runClaude(opts.command ?? claudeCommand(), args, opts.task, (line, kill) => {
      if (stopped) return;
      if (line.type === "result") {
        result = line;
        return;
      }
      if (line.type === "system" && "estimated_tokens_delta" in line) {
        thinkingTokens += line.estimated_tokens_delta ?? 0;
        return;
      }
      if (line.type !== "assistant" && line.type !== "user") return;
      const { id, content, usage } = line.message;
      if (line.type === "assistant" && id) {
        if (!messages.has(id) && messages.size === cfg.maxTurns) {
          stopped = "max_turns";
          kill();
          return;
        }
        const first = !messages.has(id);
        if (usage) messages.set(id, usageFrom(cfg.model, usage));
        // Like the API loop, a turn's usage comes before its blocks, so a reader can
        // put each tool call's cost on it. Later lines of the message may still raise
        // the output tokens: these are estimates, and `done` has the true total.
        if (first && usage) emit({ type: "usage", agent, turn: messages.size, usage: messages.get(id)!, total: sum() });
      }
      if (typeof content === "string") return;
      for (const block of content) {
        if ((block.type === "thinking" || block.type === "redacted_thinking") && line.type === "assistant") {
          const text = block.type === "thinking" ? block.thinking : "";
          emit({
            type: "thinking",
            agent,
            text,
            ...(block.type === "redacted_thinking" ? { redacted: true } : {}),
            ...(thinkingTokens ? { tokens: thinkingTokens } : {}),
          });
          thinkingTokens = 0;
        } else if (block.type === "text" && line.type === "assistant" && block.text.trim()) {
          finalText = block.text.trim();
          emit({ type: "text", agent, text: finalText });
        } else if (block.type === "tool_use") {
          const [, toolset = "?", ...tool] = block.name.split("__");
          toolNames.set(block.id, tool.join("__") || block.name);
          emit({ type: "tool_call", agent, id: block.id, toolset, tool: toolNames.get(block.id)!, input: block.input });
        } else if (block.type === "tool_result") {
          const parts = typeof block.content === "string" ? [{ type: "text", text: block.content }] : (block.content ?? []);
          emit({
            type: "tool_result",
            agent,
            id: block.tool_use_id,
            tool: toolNames.get(block.tool_use_id) ?? "?",
            isError: block.is_error === true,
            text: parts.flatMap((p) => (p.type === "text" && p.text ? [p.text] : [])).join("\n"),
            ...imagesOf(parts),
          });
        }
      }
    });
  } catch (err) {
    throw fail(err instanceof Error ? err.message : String(err));
  }

  if (!stopped) {
    if (result?.subtype === "success" && !result.is_error) stopped = "finished";
    else if (result?.subtype === "error_max_budget_usd") stopped = "budget";
    else if (result?.subtype === "error_max_turns") stopped = "max_turns";
    else throw fail(result?.result || ended.stderr || `Claude Code ended without a result (exit code ${ended.code}).`);
  }

  // Claude Code's own total includes its side requests; without a result line, add up the turns.
  const tokens = result?.usage ? usageFrom(cfg.model, result.usage) : sum();
  const total = { ...tokens, costUsd: result?.total_cost_usd ?? tokens.costUsd };
  budget?.add(total.costUsd);
  const turns = messages.size;
  emit({ type: "done", agent, reason: stopped, turns, total });
  return { reason: stopped, turns, finalText, usage: total };
}

export function claudeCodeAgents(command?: ClaudeCommand) {
  const run = (cfg: RunConfig, agent: string, system: string, task: string, role?: "reporter") =>
    runClaudeAgent(cfg, {
      agent,
      system,
      task,
      servers: {
        findings: findingsServer(cfg, agent, role),
        ...(role ? {} : { browser: browserServer(cfg, agent) }),
      },
      ...(command ? { command } : {}),
    });
  return {
    runPlanner: (cfg: RunConfig) => run(cfg, "planner", plannerSystem, plannerTask(cfg.url)),
    runTester: (cfg: RunConfig, agent: string, areaId: string) => run(cfg, agent, testerSystem, testerTask(cfg.url, areaId)),
    runReporter: (cfg: RunConfig) => run(cfg, "reporter", reporterSystem, reporterTask, "reporter"),
  };
}

/**
 * Single structured answers through Claude Code, in the shape of the API call:
 * enough for the eval judge (a system prompt, one user message, a JSON schema).
 */
export function claudeCodeCreateMessage(command: ClaudeCommand = claudeCommand()): CreateMessage {
  return async (params) => {
    const [message] = params.messages;
    if (typeof params.system !== "string" || typeof message?.content !== "string" || params.messages.length !== 1) {
      throw new Error("Only a text system prompt and one text message are supported.");
    }
    const schema = params.output_config?.format?.schema;
    let result: ResultLine | undefined;
    const args = ["--model", params.model, "--system-prompt", params.system, ...(schema ? ["--json-schema", JSON.stringify(schema)] : []), ...isolation];
    const ended = await runClaude(command, args, message.content, (line) => {
      if (line.type === "result") result = line;
    });
    if (result?.subtype !== "success" || result.is_error) {
      throw new Error(result?.result || ended.stderr || `Claude Code ended without a result (exit code ${ended.code}).`);
    }
    const text = result.structured_output === undefined ? (result.result ?? "") : JSON.stringify(result.structured_output);
    return {
      stop_reason: "end_turn",
      content: [{ type: "text", text }],
      usage: result.usage,
    } as unknown as Anthropic.Beta.BetaMessage;
  };
}
