import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { DESCRIPTIONS_VERSION, DESCRIPTIONS_VERSIONS, descriptions, type DescriptionsVersion } from "./descriptions.ts";
import { createFindingsServer } from "./server.ts";
import { openStore, type Store } from "./store.ts";

const bug = {
  title: "Total ignores quantity",
  severity: "high",
  url: "http://localhost:3000/ostoskori",
  steps: ["Add a mug to the cart", "Set quantity to 2"],
  expected: "Total 25,80 €",
  actual: "Total 12,90 €",
};

const plan = {
  summary: "Small web shop.",
  areas: [
    { id: "cart", title: "Cart", goal: "Totals and quantities.", startUrl: "/ostoskori" },
    { id: "checkout", title: "Checkout", goal: "Form validation.", startUrl: "/kassa" },
  ],
};

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
});

/** An MCP client connected in memory to a server for one agent. */
async function connect(store: Store, runId = "run-1", agentId = "tester-1", role?: "reporter", descriptionsVersion?: DescriptionsVersion) {
  const server = createFindingsServer({ store, runId, agentId, ...(role ? { role } : {}), ...(descriptionsVersion ? { descriptionsVersion } : {}) });
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  cleanups.push(() => client.close());
  return client;
}

function memoryStore() {
  const store = openStore(":memory:");
  cleanups.push(() => store.close());
  return store;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = (await client.callTool({ name, arguments: args })) as {
    content: { type: string; text: string }[];
    isError?: boolean;
  };
  const text = result.content[0]?.text ?? "";
  return { isError: result.isError ?? false, text, data: result.isError ? undefined : JSON.parse(text) };
}

describe("tool list", () => {
  test("offers the four tools with descriptions from descriptions.ts", async () => {
    const client = await connect(memoryStore());
    const { tools: listed } = await client.listTools();
    expect(listed.map((t) => t.name).sort()).toEqual(["create_finding", "get_test_plan", "list_findings", "save_test_plan"]);
    const { tools } = descriptions[DESCRIPTIONS_VERSION];
    for (const t of listed) {
      expect(t.description).toBe(tools[t.name as keyof typeof tools].description);
    }
  });

  test("serves the descriptions of the version it was started with", async () => {
    // Each version's texts reach the agent, so a changed wording in a new version shows up here.
    for (const version of DESCRIPTIONS_VERSIONS) {
      const { tools, serverInstructions } = descriptions[version];
      const client = await connect(memoryStore(), "run-1", "tester-1", undefined, version);
      expect(client.getServerVersion()?.version).toBe(version);
      expect(client.getInstructions()).toBe(serverInstructions);
      const { tools: listed } = await client.listTools();
      for (const t of listed) expect(t.description).toBe(tools[t.name as keyof typeof tools].description);
      const reporter = await connect(memoryStore(), "run-1", "reporter", "reporter", version);
      const { tools: reporterTools } = await reporter.listTools();
      expect(reporterTools.find((t) => t.name === "save_report")?.description).toBe(tools.save_report.description);
    }
  });

  test("agents cannot set run or agent id", async () => {
    const client = await connect(memoryStore());
    const { tools: listed } = await client.listTools();
    for (const t of listed) {
      const props = Object.keys(t.inputSchema.properties ?? {});
      expect(props).not.toContain("runId");
      expect(props).not.toContain("agentId");
    }
  });
});

describe("findings", () => {
  test("a saved finding is listed with who reported it", async () => {
    const client = await connect(memoryStore());
    const created = await call(client, "create_finding", bug);
    expect(created.data).toMatchObject({ saved: true, finding: { id: 1, title: bug.title, reportedBy: "tester-1" } });

    const listed = await call(client, "list_findings");
    expect(listed.data.count).toBe(1);
    expect(listed.data.findings[0]).toMatchObject({ ...bug, reportedBy: "tester-1" });
  });

  test("testers in the same run see each other's findings; other runs do not", async () => {
    const store = memoryStore();
    const tester1 = await connect(store, "run-1", "tester-1");
    const tester2 = await connect(store, "run-1", "tester-2");
    const otherRun = await connect(store, "run-2", "tester-1");

    await call(tester1, "create_finding", bug);
    expect((await call(tester2, "list_findings")).data.count).toBe(1);
    expect((await call(otherRun, "list_findings")).data.count).toBe(0);
  });

  test("the latest run is the one that reported last", () => {
    const store = memoryStore();
    expect(store.latestRunId()).toBeUndefined();
    const ctx = { agentId: "tester-1", descriptionsVersion: DESCRIPTIONS_VERSION };
    store.createFinding({ ...ctx, runId: "run-1" }, { ...bug, severity: "high" as const });
    store.createFinding({ ...ctx, runId: "run-2" }, { ...bug, severity: "high" as const });
    expect(store.latestRunId()).toBe("run-2");
  });

  test("list can be filtered by address", async () => {
    const client = await connect(memoryStore());
    await call(client, "create_finding", bug);
    await call(client, "create_finding", { ...bug, title: "Other", url: "http://localhost:3000/kassa" });

    const result = await call(client, "list_findings", { url: "/kassa" });
    expect(result.data.findings.map((f: { title: string }) => f.title)).toEqual(["Other"]);
    // Wildcards in the search text are not treated as "match anything".
    expect((await call(client, "list_findings", { url: "%" })).data.count).toBe(2);
    expect((await call(client, "list_findings", { url: "/x%" })).data.count).toBe(0);
  });

  test("stores the description version and run, but does not show them to agents", async () => {
    const store = memoryStore();
    const client = await connect(store);
    const created = await call(client, "create_finding", bug);
    expect(created.data.finding).not.toHaveProperty("runId");
    expect(created.data.finding).not.toHaveProperty("descriptionsVersion");

    const [row] = store.listFindings("run-1");
    expect(row).toMatchObject({ runId: "run-1", agentId: "tester-1", descriptionsVersion: DESCRIPTIONS_VERSION });
  });

  test("findings and the report store the version the server was started with", async () => {
    const store = memoryStore();
    const tester = await connect(store, "run-1", "tester-1", undefined, "v1");
    await call(tester, "create_finding", bug);
    const reporter = await connect(store, "run-1", "reporter", "reporter", "v1");
    const saved = await call(reporter, "save_report", { summary: "One bug.", bugs: [{ title: bug.title, severity: "high", findingIds: [1] }] });
    expect(saved.isError).toBe(false);

    expect(store.listFindings("run-1")[0]?.descriptionsVersion).toBe("v1");
    expect(store.getReport("run-1")?.descriptionsVersion).toBe("v1");
  });

  test("invalid input is rejected and nothing is saved", async () => {
    const store = memoryStore();
    const client = await connect(store);
    for (const args of [
      { ...bug, severity: "blocker" },
      { ...bug, steps: [] },
      { ...bug, title: "   " },
      { title: "Only a title" },
    ]) {
      expect((await call(client, "create_finding", args)).isError).toBe(true);
    }
    expect(store.listFindings("run-1")).toHaveLength(0);
  });
});

describe("test plan", () => {
  test("before saving, getting the plan is an error that says so", async () => {
    const client = await connect(memoryStore());
    const result = await call(client, "get_test_plan");
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/No test plan/);
  });

  test("planner saves, tester gets the whole plan or one area", async () => {
    const store = memoryStore();
    const planner = await connect(store, "run-1", "planner");
    const tester = await connect(store, "run-1", "tester-1");

    expect((await call(planner, "save_test_plan", plan)).data.saved).toBe(true);
    expect((await call(tester, "get_test_plan")).data).toEqual(plan);
    expect((await call(tester, "get_test_plan", { areaId: "checkout" })).data).toEqual({
      summary: plan.summary,
      area: plan.areas[1],
    });

    const missing = await call(tester, "get_test_plan", { areaId: "search" });
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain("cart, checkout");
  });

  test("saving again replaces the plan", async () => {
    const client = await connect(memoryStore());
    await call(client, "save_test_plan", plan);
    await call(client, "save_test_plan", { summary: "New", areas: [plan.areas[0]] });
    expect((await call(client, "get_test_plan")).data).toEqual({ summary: "New", areas: [plan.areas[0]] });
  });

  test("duplicate or badly formed area ids are rejected", async () => {
    const client = await connect(memoryStore());
    const dup = { ...plan, areas: [plan.areas[0], plan.areas[0]] };
    expect((await call(client, "save_test_plan", dup)).isError).toBe(true);
    const bad = { ...plan, areas: [{ ...plan.areas[0], id: "Ostos Kori" }] };
    expect((await call(client, "save_test_plan", bad)).isError).toBe(true);
  });
});

describe("report", () => {
  async function twoFindings() {
    const store = memoryStore();
    const tester = await connect(store);
    await call(tester, "create_finding", bug);
    await call(tester, "create_finding", { ...bug, title: "Quantity is ignored" });
    const reporter = await connect(store, "run-1", "reporter", "reporter");
    return { store, tester, reporter };
  }
  const group = (findingIds: number[]) => ({ title: "Total ignores quantity", severity: "high", findingIds });

  test("only the reporter gets save_report, and it cannot report bugs", async () => {
    const { tester, reporter } = await twoFindings();
    const names = async (c: Client) => (await c.listTools()).tools.map((t) => t.name).sort();
    expect(await names(reporter)).toEqual(["list_findings", "save_report"]);
    expect(await names(tester)).not.toContain("save_report");
  });

  test("saves the grouping and keeps the findings as they were", async () => {
    const { store, reporter } = await twoFindings();
    const saved = await call(reporter, "save_report", { summary: "One bug.", bugs: [group([1, 2])] });

    expect(saved.data).toEqual({ saved: true, bugs: 1 });
    expect(store.getReport("run-1")).toMatchObject({ agentId: "reporter", bugs: [{ findingIds: [1, 2] }] });
    expect(store.listFindings("run-1")).toHaveLength(2);
  });

  test("rejects a report that loses, invents or repeats a finding", async () => {
    const { store, reporter } = await twoFindings();
    for (const [bugs, message] of [
      [[group([1])], /no group: 2/],
      [[group([1, 2, 7])], /No such findings: 7/],
      [[group([1, 2]), group([2])], /more than one place: 2/],
    ] as const) {
      const result = await call(reporter, "save_report", { summary: "x", bugs });
      expect(result.isError).toBe(true);
      expect(result.text).toMatch(message);
    }
    expect(store.getReport("run-1")).toBeUndefined();
  });
});

test("stdio: two server processes share one database file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "findings-mcp-"));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  const db = join(dir, "test.db");

  async function spawnClient(agentId: string) {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "main.ts")],
      env: { BUGHOUND_DB: db, BUGHOUND_RUN_ID: "run-1", BUGHOUND_AGENT_ID: agentId },
      stderr: "pipe",
    });
    const client = new Client({ name: "test", version: "0" });
    await client.connect(transport);
    cleanups.push(() => client.close());
    return client;
  }

  const [a, b] = await Promise.all([spawnClient("tester-1"), spawnClient("tester-2")]);
  await call(a, "create_finding", bug);
  const listed = await call(b, "list_findings");
  expect(listed.data.findings[0]).toMatchObject({ title: bug.title, reportedBy: "tester-1" });
}, 20_000);

describe("stdio: BUGHOUND_DESCRIPTIONS", () => {
  function spawnServer(db: string, env: Record<string, string> = {}) {
    return new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "main.ts")],
      env: { BUGHOUND_DB: db, BUGHOUND_RUN_ID: "run-1", BUGHOUND_AGENT_ID: "tester-1", ...env },
      stderr: "pipe",
    });
  }
  function tempDb() {
    const dir = mkdtempSync(join(tmpdir(), "findings-mcp-"));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
    return join(dir, "test.db");
  }

  test("picks the version for the whole process; the default when unset", async () => {
    const db = tempDb();
    for (const env of [{ BUGHOUND_DESCRIPTIONS: "v1" }, {}] as Record<string, string>[]) {
      const client = new Client({ name: "test", version: "0" });
      await client.connect(spawnServer(db, env));
      await call(client, "create_finding", bug);
      await client.close();
    }
    const store = openStore(db);
    cleanups.push(() => store.close());
    expect(store.listFindings("run-1").map((f) => f.descriptionsVersion)).toEqual(["v1", DESCRIPTIONS_VERSION]);
  }, 20_000);

  test("refuses an unknown version instead of falling back", async () => {
    const transport = spawnServer(tempDb(), { BUGHOUND_DESCRIPTIONS: "v99" });
    let stderr = "";
    transport.stderr?.on("data", (d) => (stderr += d));
    const client = new Client({ name: "test", version: "0" });
    await expect(client.connect(transport)).rejects.toThrow();
    expect(stderr).toMatch(/Unknown tool descriptions version 'v99'/);
  }, 20_000);
});
