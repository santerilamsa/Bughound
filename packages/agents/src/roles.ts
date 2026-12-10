import Anthropic from "@anthropic-ai/sdk";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runAgent, type AgentEvent, type AgentResult, type CreateMessage } from "./loop.ts";
import { spawnToolset, type McpToolset } from "./mcp.ts";
import { plannerSystem, plannerTask, testerSystem, testerTask } from "./prompts.ts";

export interface RunConfig {
  /** Address of the application under test, e.g. http://localhost:3000 */
  url: string;
  runId: string;
  /** SQLite file shared by all agents of the run. */
  db: string;
  model: string;
  effort: "low" | "medium" | "high" | "xhigh" | "max";
  maxTurns: number;
  /** Folder for browser screenshots and other files of the run. */
  outputDir: string;
  headless: boolean;
  onEvent?: (event: AgentEvent) => void;
  /** Defaults to the real Claude API; tests pass a scripted model. */
  createMessage?: CreateMessage;
}

const require = createRequire(import.meta.url);

/** How to start an MCP server: also written into the Claude Code demo's .mcp.json. */
export interface ServerCommand {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

/** The findings server for one agent; run and agent ids are fixed here, not by the agent. */
export function findingsServer(cfg: Pick<RunConfig, "runId" | "db">, agentId: string): ServerCommand {
  const main = join(dirname(fileURLToPath(import.meta.resolve("@bughound/findings-mcp"))), "main.ts");
  return {
    command: process.execPath,
    args: [main],
    env: { BUGHOUND_DB: cfg.db, BUGHOUND_RUN_ID: cfg.runId, BUGHOUND_AGENT_ID: agentId },
  };
}

/** A fresh, isolated browser for one agent, so testers never share cookies or carts. */
export function browserServer(cfg: Pick<RunConfig, "outputDir" | "headless">, agentId: string): ServerCommand {
  const cli = join(dirname(require.resolve("@playwright/mcp/package.json")), "cli.js");
  return {
    command: process.execPath,
    args: [
      cli,
      "--isolated",
      "--browser=chromium",
      "--viewport-size=1280x800",
      `--output-dir=${join(cfg.outputDir, agentId)}`,
      ...(cfg.headless ? ["--headless"] : []),
    ],
  };
}

export function findingsToolset(cfg: Pick<RunConfig, "runId" | "db">, agentId: string) {
  return spawnToolset("findings", findingsServer(cfg, agentId));
}

export function browserToolset(cfg: Pick<RunConfig, "outputDir" | "headless">, agentId: string) {
  return spawnToolset("browser", browserServer(cfg, agentId));
}

export function claudeCreateMessage(): CreateMessage {
  const client = new Anthropic();
  return (params) => client.beta.messages.create(params);
}

async function withToolsets<T>(open: Promise<McpToolset>[], use: (sets: McpToolset[]) => Promise<T>): Promise<T> {
  const settled = await Promise.allSettled(open);
  const sets = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  try {
    const failed = settled.find((s) => s.status === "rejected");
    if (failed) throw (failed as PromiseRejectedResult).reason;
    return await use(sets);
  } finally {
    await Promise.allSettled(sets.map((s) => s.close()));
  }
}

function base(cfg: RunConfig, agent: string) {
  return {
    agent,
    model: cfg.model,
    effort: cfg.effort,
    maxTurns: cfg.maxTurns,
    createMessage: cfg.createMessage ?? claudeCreateMessage(),
    ...(cfg.onEvent ? { onEvent: cfg.onEvent } : {}),
  };
}

export function runPlanner(cfg: RunConfig): Promise<AgentResult> {
  const agent = "planner";
  return withToolsets([findingsToolset(cfg, agent), browserToolset(cfg, agent)], (toolsets) =>
    runAgent({ ...base(cfg, agent), system: plannerSystem, task: plannerTask(cfg.url), toolsets }),
  );
}

export function runTester(cfg: RunConfig, agent: string, areaId: string): Promise<AgentResult> {
  return withToolsets([findingsToolset(cfg, agent), browserToolset(cfg, agent)], (toolsets) =>
    runAgent({ ...base(cfg, agent), system: testerSystem, task: testerTask(cfg.url, areaId), toolsets }),
  );
}
