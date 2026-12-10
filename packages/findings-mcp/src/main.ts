import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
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

const store = openStore(process.env.BUGHOUND_DB ?? "bughound.db");
const server = createFindingsServer({
  store,
  runId: required("BUGHOUND_RUN_ID"),
  agentId: required("BUGHOUND_AGENT_ID"),
});

await server.connect(new StdioServerTransport());

const shutdown = async () => {
  await server.close();
  store.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
