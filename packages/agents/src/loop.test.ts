import type Anthropic from "@anthropic-ai/sdk";
import { createFindingsServer, openStore, type Store } from "@bughound/findings-mcp";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, test } from "vitest";
import { usageOf } from "./cost.ts";
import { AgentFailedError, runAgent, type AgentEvent, type CreateMessage } from "./loop.ts";
import { connectToolset, toClaudeContent, type McpToolset } from "./mcp.ts";

const MODEL = "claude-opus-5-5";

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
});

/** A real findings server, connected in memory. */
async function findings(store: Store, agentId = "tester-1") {
  const server = createFindingsServer({ store, runId: "run-1", agentId });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const set = await connectToolset("findings", b);
  cleanups.push(() => set.close());
  return set;
}

function memoryStore() {
  const store = openStore(":memory:");
  cleanups.push(() => store.close());
  return store;
}

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown };

/** A model that answers with the given turns in order and records every request. */
function scripted(turns: { content: Block[]; stop?: Anthropic.Beta.BetaStopReason }[]) {
  const requests: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const createMessage: CreateMessage = async (params) => {
    // Copy: the loop keeps appending to the same messages array.
    requests.push(structuredClone(params));
    const turn = turns[requests.length - 1];
    if (!turn) throw new Error("The model was called more times than scripted.");
    const hasTool = turn.content.some((b) => b.type === "tool_use");
    return {
      id: `msg_${requests.length}`,
      type: "message",
      role: "assistant",
      model: MODEL,
      content: turn.content,
      stop_reason: turn.stop ?? (hasTool ? "tool_use" : "end_turn"),
      usage: { input_tokens: 1000, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 2000 },
    } as unknown as Anthropic.Beta.BetaMessage;
  };
  return { createMessage, requests };
}

const bug = {
  title: "Total ignores quantity",
  severity: "high",
  url: "http://localhost:3000/ostoskori",
  steps: ["Add a mug", "Set quantity to 2"],
  expected: "25,80 €",
  actual: "12,90 €",
};

function options(toolsets: McpToolset[], createMessage: CreateMessage, events: AgentEvent[] = []) {
  return {
    agent: "tester-1",
    model: MODEL,
    effort: "high" as const,
    system: "You test.",
    task: "Test the cart.",
    toolsets,
    createMessage,
    maxTurns: 10,
    onEvent: (e: AgentEvent) => events.push(e),
  };
}

describe("runAgent", () => {
  test("runs the tools the model asks for through MCP and sends the results back", async () => {
    const store = memoryStore();
    const set = await findings(store);
    const model = scripted([
      { content: [{ type: "tool_use", id: "t1", name: "list_findings", input: {} }] },
      { content: [{ type: "text", text: "Reporting." }, { type: "tool_use", id: "t2", name: "create_finding", input: bug }] },
      { content: [{ type: "text", text: "Done: 1 bug." }] },
    ]);
    const events: AgentEvent[] = [];

    const result = await runAgent(options([set], model.createMessage, events));

    expect(result).toMatchObject({ reason: "finished", turns: 3, finalText: "Done: 1 bug." });
    expect(store.listFindings("run-1")).toMatchObject([{ title: bug.title, agentId: "tester-1" }]);

    // The second request carries the first tool result, paired by id.
    const second = model.requests[1]!.messages;
    expect(second.at(-1)).toMatchObject({ role: "user", content: [{ type: "tool_result", tool_use_id: "t1", is_error: false }] });
    expect(events.filter((e) => e.type === "tool_call").map((e) => e.type === "tool_call" && e.tool)).toEqual([
      "list_findings",
      "create_finding",
    ]);
  });

  test("offers the MCP tools with their schemas, caching and refusal fallbacks", async () => {
    const set = await findings(memoryStore());
    const model = scripted([{ content: [{ type: "text", text: "Nothing to do." }] }]);
    await runAgent(options([set], model.createMessage));

    const request = model.requests[0]!;
    expect(request.tools?.map((t) => ("name" in t ? t.name : "")).sort()).toEqual([
      "create_finding",
      "get_test_plan",
      "list_findings",
      "save_test_plan",
    ]);
    expect(request).toMatchObject({
      model: MODEL,
      cache_control: { type: "ephemeral" },
      fallbacks: "default",
      output_config: { effort: "high" },
    });
  });

  test("an invalid or unknown tool call goes back as an error and the run continues", async () => {
    const set = await findings(memoryStore());
    const model = scripted([
      {
        content: [
          { type: "tool_use", id: "t1", name: "create_finding", input: { title: "x" } },
          { type: "tool_use", id: "t2", name: "no_such_tool", input: {} },
        ],
      },
      { content: [{ type: "text", text: "Ok." }] },
    ]);
    const result = await runAgent(options([set], model.createMessage));

    expect(result.reason).toBe("finished");
    // Both results go back together in one user message.
    expect(model.requests[1]!.messages.at(-1)).toMatchObject({
      role: "user",
      content: [
        { tool_use_id: "t1", is_error: true },
        { tool_use_id: "t2", is_error: true },
      ],
    });
  });

  test("stops at the turn limit", async () => {
    const set = await findings(memoryStore());
    const loop = { content: [{ type: "tool_use" as const, id: "t", name: "list_findings", input: {} }] };
    const model = scripted([loop, loop, loop]);
    const result = await runAgent({ ...options([set], model.createMessage), maxTurns: 3 });
    expect(result).toMatchObject({ reason: "max_turns", turns: 3 });
  });

  test("does not run tools from a refused or truncated turn", async () => {
    for (const stop of ["refusal", "max_tokens"] as const) {
      const store = memoryStore();
      const set = await findings(store);
      const model = scripted([{ content: [{ type: "tool_use", id: "t", name: "create_finding", input: bug }], stop }]);
      const result = await runAgent(options([set], model.createMessage));
      expect(result.reason).toBe(stop);
      expect(store.listFindings("run-1")).toHaveLength(0);
    }
  });

  test("adds up usage and cost over the turns", async () => {
    const set = await findings(memoryStore());
    const model = scripted([
      { content: [{ type: "tool_use", id: "t", name: "list_findings", input: {} }] },
      { content: [{ type: "text", text: "Done." }] },
    ]);
    const result = await runAgent(options([set], model.createMessage));
    // Per turn: 1000 × $4 + 100 × $20 + 2000 × $0.20 per million = $0.0064
    expect(result.usage.costUsd).toBeCloseTo(0.0128, 6);
    expect(result.usage.cacheReadTokens).toBe(4000);
  });

  test("a crash mid-run still reports what the finished turns cost", async () => {
    const set = await findings(memoryStore());
    // One scripted turn: the second API call throws, like a dropped connection.
    const model = scripted([{ content: [{ type: "tool_use", id: "t", name: "list_findings", input: {} }] }]);
    const failure = await runAgent(options([set], model.createMessage)).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(AgentFailedError);
    const err = failure as AgentFailedError;
    expect(err.agent).toBe("tester-1");
    expect(err.turns).toBe(1);
    expect(err.usage.costUsd).toBeCloseTo(0.0064, 6);
    expect(err.message).toMatch(/more times than scripted/);
  });

  test("refuses two toolsets that offer the same tool name", async () => {
    const store = memoryStore();
    const [a, b] = await Promise.all([findings(store), findings(store)]);
    const model = scripted([]);
    await expect(runAgent(options([a, b], model.createMessage))).rejects.toThrow(/offered by both/);
  });
});

test("MCP images become Claude image blocks; unknown blocks become text", () => {
  expect(
    toClaudeContent([
      { type: "text", text: "hi" },
      { type: "image", data: "AAAA", mimeType: "image/png" },
      { type: "resource", resource: { uri: "file:///x" } },
    ]),
  ).toEqual([
    { type: "text", text: "hi" },
    { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } },
    { type: "text", text: JSON.stringify({ type: "resource", resource: { uri: "file:///x" } }) },
  ]);
  expect(toClaudeContent([])).toEqual([{ type: "text", text: "(no output)" }]);
});

test("unknown models have no price", () => {
  expect(() => usageOf("claude-unknown", { input_tokens: 1, output_tokens: 1 } as Anthropic.Beta.BetaUsage)).toThrow(/No price/);
});
