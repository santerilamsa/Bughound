import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { claudeCodeAgents, claudeCodeCreateMessage, claudeEnv, runClaudeAgent, type ClaudeCommand } from "./claude-code.ts";
import { createBudget } from "./cost.ts";
import { AgentFailedError, type AgentEvent } from "./loop.ts";
import type { RunConfig } from "./roles.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bughound-claude-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));

/** A stand-in for the claude executable that prints the given stream lines. */
function fakeClaude(lines: unknown[]): ClaudeCommand {
  const script = join(dir, "fake.mjs");
  writeFileSync(script, `for (const line of ${JSON.stringify(lines)}) console.log(JSON.stringify(line));`);
  return { bin: process.execPath, prefix: [script] };
}

const usage = { input_tokens: 1000, output_tokens: 100 };
const assistant = (id: string, ...content: unknown[]) => ({ type: "assistant", message: { id, content, usage } });
const call = { type: "tool_use", id: "t1", name: "mcp__browser__browser_click", input: { ref: "e1" } };
const toolResult = { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: "ok" }] }] } };

function config(overrides: Partial<RunConfig> = {}): RunConfig {
  return {
    url: "http://localhost:4200",
    runId: "run-1",
    db: join(dir, "db.sqlite"),
    model: "claude-haiku-5-5",
    effort: "low",
    maxTurns: 10,
    outputDir: dir,
    headless: true,
    ...overrides,
  };
}

const agent = (command: ClaudeCommand) => ({ agent: "tester-1", system: "You test.", task: "Test.", servers: {}, command });

test("the stream becomes agent events, and the result gives cost and turns", async () => {
  const events: AgentEvent[] = [];
  const budget = createBudget(1);
  const command = fakeClaude([
    { type: "system", subtype: "init" },
    assistant("m1", call),
    toolResult,
    assistant("m2", { type: "text", text: "Done." }),
    { type: "result", subtype: "success", total_cost_usd: 0.25, usage },
  ]);
  const result = await runClaudeAgent(config({ budget, onEvent: (e) => events.push(e) }), agent(command));

  expect(result).toMatchObject({ reason: "finished", turns: 2, finalText: "Done.", usage: { costUsd: 0.25 } });
  expect(budget.spentUsd()).toBe(0.25);
  expect(events.map((e) => e.type)).toEqual(["usage", "tool_call", "tool_result", "usage", "text", "done"]);
  expect(events[0]).toMatchObject({ type: "usage", turn: 1 });
  expect(events[3]).toMatchObject({ type: "usage", turn: 2, total: { inputTokens: 2000 } });
  expect(events[1]).toMatchObject({ toolset: "browser", tool: "browser_click" });
  expect(events[2]).toMatchObject({ tool: "browser_click", isError: false, text: "ok" });
});

test("thinking blocks become events with Claude Code's token estimate; images and whole text come with tool results", async () => {
  const events: AgentEvent[] = [];
  const long = "z".repeat(3000);
  // Line shapes as Claude Code 2.1.345 prints them for claude-haiku-5-5: the thinking text is empty.
  const command = fakeClaude([
    { type: "system", subtype: "thinking_tokens", estimated_tokens: 50, estimated_tokens_delta: 50 },
    { type: "system", subtype: "thinking_tokens", estimated_tokens: 270, estimated_tokens_delta: 220 },
    assistant("m1", { type: "thinking", thinking: "", signature: "sig" }),
    assistant("m1", call),
    {
      type: "user",
      message: {
        content: [
          {
            type: "tool_result",
            tool_use_id: "t1",
            content: [
              { type: "text", text: long },
              { type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORw0K" } },
            ],
          },
        ],
      },
    },
    assistant("m2", { type: "thinking", thinking: "" }),
    assistant("m2", { type: "text", text: "Done." }),
    { type: "result", subtype: "success", total_cost_usd: 0.01, usage },
  ]);
  await runClaudeAgent(config({ onEvent: (e) => events.push(e) }), agent(command));

  expect(events.map((e) => e.type)).toEqual(["usage", "thinking", "tool_call", "tool_result", "usage", "thinking", "text", "done"]);
  expect(events[1]).toEqual({ type: "thinking", agent: "tester-1", text: "", tokens: 270 });
  // No estimate came before the second block.
  expect(events[5]).toEqual({ type: "thinking", agent: "tester-1", text: "" });
  expect(events[3]).toMatchObject({ text: long, images: 1, imageData: [{ mediaType: "image/png", data: "iVBORw0K" }] });
});

test("an agent that goes past the turn limit is stopped", async () => {
  const command = fakeClaude([assistant("m1", call), assistant("m2", call), assistant("m3", call)]);
  const result = await runClaudeAgent(config({ maxTurns: 2 }), agent(command));

  expect(result).toMatchObject({ reason: "max_turns", turns: 2 });
  expect(result.usage.costUsd).toBeGreaterThan(0);
});

test("a failed run is an error that keeps what it cost", async () => {
  const command = fakeClaude([
    assistant("m1", call),
    { type: "result", subtype: "error_during_execution", is_error: true, result: "usage limit reached", total_cost_usd: 0.1 },
  ]);
  const error = await runClaudeAgent(config(), agent(command)).catch((e: unknown) => e);

  expect(error).toBeInstanceOf(AgentFailedError);
  expect(error).toMatchObject({ message: "usage limit reached", usage: { costUsd: 0.1 } });
});

test("a structured answer comes back like an API response", async () => {
  const command = fakeClaude([{ type: "result", subtype: "success", structured_output: { ok: true }, usage }]);
  const response = await claudeCodeCreateMessage(command)({
    model: "claude-haiku-5-5",
    max_tokens: 100,
    system: "Judge.",
    messages: [{ role: "user", content: "{}" }],
  });

  expect(response.content).toEqual([{ type: "text", text: '{"ok":true}' }]);
});

test("API credentials never reach Claude Code, the subscription token does", () => {
  const env = claudeEnv({ ANTHROPIC_API_KEY: "a", CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "x", CLAUDE_CODE_OAUTH_TOKEN: "t", PATH: "p" });
  expect(env).toEqual({ CLAUDE_CODE_OAUTH_TOKEN: "t", PATH: "p", ENABLE_TOOL_SEARCH: "false" });
});

test("the chosen tool descriptions version reaches every agent's findings server", async () => {
  const command = fakeClaude([{ type: "result", subtype: "success", total_cost_usd: 0, usage }]);
  const agents = claudeCodeAgents(command);
  const cfg = config({ descriptionsVersion: "v1" });
  await agents.runTester(cfg, "tester-1", "cart");
  await agents.runReporter(cfg);
  for (const name of ["tester-1", "reporter"]) {
    const { mcpServers } = JSON.parse(readFileSync(join(dir, name, "mcp.json"), "utf8"));
    expect(mcpServers.findings.env).toMatchObject({ BUGHOUND_DESCRIPTIONS: "v1", BUGHOUND_AGENT_ID: name });
  }
});
