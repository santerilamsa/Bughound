import { join } from "node:path";
import { expect, test } from "vitest";
import { plantedBugs } from "../../../evals/src/bugs.ts";
import { demoFiles } from "./demo.ts";

const files = demoFiles({ url: "http://localhost:3000", runId: "demo-1", db: "x.db", outputDir: "out" });

test("Claude Code gets the findings server and a visible browser", () => {
  const { mcpServers } = JSON.parse(files[".mcp.json"]!);
  expect(Object.keys(mcpServers)).toEqual(["findings", "browser"]);
  expect(mcpServers.findings.env).toEqual({ BUGHOUND_DB: "x.db", BUGHOUND_RUN_ID: "demo-1", BUGHOUND_AGENT_ID: "claude-code" });
  expect(mcpServers.browser.args).not.toContain("--headless");
});

test("the tester may use only the testing tools, not files or the shell", () => {
  const { permissions } = JSON.parse(files[join(".claude", "settings.json")]!);
  expect(permissions.allow).toEqual(["mcp__findings", "mcp__browser"]);
  expect(permissions.deny).toEqual(expect.arrayContaining(["Read", "Grep", "Bash"]));
});

test("the instructions name the address but never the planted bugs", () => {
  const md = files["CLAUDE.md"]!;
  expect(md).toContain("http://localhost:3000");
  expect(md).not.toMatch(/BUG_/);
  for (const bug of plantedBugs) expect(md).not.toContain(bug.id);
});

test("the findings server gets the chosen descriptions version only when one is chosen", async () => {
  const { findingsServer } = await import("./roles.ts");
  const cfg = { runId: "run-1", db: "x.db" };
  expect(findingsServer(cfg, "tester-1").env).not.toHaveProperty("BUGHOUND_DESCRIPTIONS");
  expect(findingsServer({ ...cfg, descriptionsVersion: "v1" }, "tester-1").env).toMatchObject({ BUGHOUND_DESCRIPTIONS: "v1" });
  expect(findingsServer({ ...cfg, descriptionsVersion: "v1" }, "reporter", "reporter").env).toMatchObject({
    BUGHOUND_DESCRIPTIONS: "v1",
    BUGHOUND_ROLE: "reporter",
  });
});
