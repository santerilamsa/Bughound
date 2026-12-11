import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createFindingsServer } from "./server.ts";
import { openStore } from "./store.ts";

/**
 * Starts the server over stdio. The orchestrator launches one process per
 * agent and passes the run and agent ids in the environment:
 *
 *   BUGHOUND_DB=data/bughound.db BUGHOUND_RUN_ID=run-1 BUGHOUND_AGENT_ID=tester-1 node src/main.ts
 *
 * stdout carries the MCP protocol, so log only to stderr.
 */
function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing environment variable ${name}.`);
    process.exit(1);
  }
  return value;
}

const dbPath = process.env.BUGHOUND_DB ?? "bughound.db";
// SQLite creates the file but not its folder (e.g. data/ on a fresh clone).
mkdirSync(dirname(dbPath), { recursive: true });
const store = openStore(dbPath);
const server = createFindingsServer({
  store,
  runId: required("BUGHOUND_RUN_ID"),
  agentId: required("BUGHOUND_AGENT_ID"),
  role: process.env.BUGHOUND_ROLE === "reporter" ? "reporter" : "tester",
});

await server.connect(new StdioServerTransport());

const shutdown = async () => {
  await server.close();
  store.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
