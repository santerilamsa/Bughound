import { join } from "node:path";
import { demoInstructions } from "./prompts.ts";
import { browserServer, findingsServer } from "./roles.ts";

export interface DemoOptions {
  /** Address of the application under test. */
  url: string;
  runId: string;
  /** SQLite file the findings go to (the same one `pnpm agents` uses). */
  db: string;
  /** Folder for the browser's screenshots. */
  outputDir: string;
}

/**
 * Files for a folder where Claude Code acts as the tester, on the user's own
 * subscription instead of the paid API. The folder must live outside this
 * repository: Claude Code reads every CLAUDE.md above its working folder, and
 * the repository's own files describe the planted bugs.
 */
export function demoFiles(opts: DemoOptions): Record<string, string> {
  const mcp = {
    mcpServers: {
      findings: findingsServer(opts, "claude-code"),
      // Visible browser, so you can watch the tester work.
      browser: browserServer({ outputDir: opts.outputDir, headless: false }, "claude-code"),
    },
  };
  const settings = {
    enableAllProjectMcpServers: true,
    permissions: {
      // Testing tools run without asking.
      allow: ["mcp__findings", "mcp__browser"],
      // No access to files, the shell or the web: the tester sees the shop
      // only through the browser, like the agents in a real run.
      deny: ["Read", "Edit", "Write", "Glob", "Grep", "Bash", "WebFetch", "WebSearch", "NotebookEdit"],
    },
  };
  return {
    ".mcp.json": json(mcp),
    [join(".claude", "settings.json")]: json(settings),
    "CLAUDE.md": demoInstructions(opts.url),
  };
}

function json(value: unknown) {
  return `${JSON.stringify(value, null, 2)}\n`;
}
