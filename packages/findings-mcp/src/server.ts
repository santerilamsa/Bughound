import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { DESCRIPTIONS_VERSION, descriptions, type DescriptionsVersion } from "./descriptions.ts";
import { severities, type Finding, type TestPlan } from "./schema.ts";
import type { Store } from "./store.ts";

export interface ServerOptions {
  store: Store;
  runId: string;
  agentId: string;
  /** The reporter reads findings and writes the report; everyone else tests. */
  role?: "tester" | "reporter";
  /** Which tool descriptions the agent sees; stored with everything it saves. */
  descriptionsVersion?: DescriptionsVersion;
}

/**
 * The findings MCP server for one agent in one run. The run and agent come from
 * the orchestrator at start-up, so the agent never passes (or fakes) them.
 */
export function createFindingsServer({ store, runId, agentId, role = "tester", descriptionsVersion = DESCRIPTIONS_VERSION }: ServerOptions) {
  const { serverInstructions, tools } = descriptions[descriptionsVersion];
  const ctx = { runId, agentId, descriptionsVersion };
  const server = new McpServer(
    { name: "bughound-findings", version: descriptionsVersion },
    { instructions: serverInstructions },
  );

  const lf = tools.list_findings;
  server.registerTool(
    "list_findings",
    {
      title: lf.title,
      description: lf.description,
      inputSchema: { url: z.string().trim().min(1).optional().describe(lf.fields.url) },
      annotations: { readOnlyHint: true },
    },
    ({ url }) => {
      const list = store.listFindings(runId, { url });
      return json({ count: list.length, findings: list.map(publicFinding) });
    },
  );

  if (role === "reporter") {
    const sr = tools.save_report;
    server.registerTool(
      "save_report",
      {
        title: sr.title,
        description: sr.description,
        inputSchema: {
          summary: z.string().trim().min(1).describe(sr.fields.summary),
          bugs: z
            .array(
              z.object({
                title: z.string().trim().min(1).max(200).describe(sr.fields.bugTitle),
                severity: z.enum(severities).describe(sr.fields.bugSeverity),
                findingIds: z.array(z.number().int()).min(1).describe(sr.fields.bugFindingIds),
              }),
            )
            .describe(sr.fields.bugs),
        },
      },
      (report) => {
        // Checked here so the report can neither lose a finding nor invent one.
        const known = store.listFindings(runId).map((f) => f.id);
        const used = report.bugs.flatMap((b) => b.findingIds);
        const missing = known.filter((id) => !used.includes(id));
        const unknown = used.filter((id) => !known.includes(id));
        const repeated = [...new Set(used.filter((id, i) => used.indexOf(id) !== i))];
        const problems = [
          ...(missing.length ? [`Findings in no group: ${missing.join(", ")}.`] : []),
          ...(unknown.length ? [`No such findings: ${unknown.join(", ")}.`] : []),
          ...(repeated.length ? [`Findings in more than one place: ${repeated.join(", ")}.`] : []),
        ];
        if (problems.length) return error(`Not saved. ${problems.join(" ")}`);
        store.saveReport(ctx, report);
        return json({ saved: true, bugs: report.bugs.length });
      },
    );
    return server;
  }

  const cf = tools.create_finding;
  server.registerTool(
    "create_finding",
    {
      title: cf.title,
      description: cf.description,
      inputSchema: {
        title: z.string().trim().min(1).max(200).describe(cf.fields.title),
        severity: z.enum(severities).describe(cf.fields.severity),
        url: z.string().trim().min(1).describe(cf.fields.url),
        steps: z.array(z.string().trim().min(1)).min(1).describe(cf.fields.steps),
        expected: z.string().trim().min(1).describe(cf.fields.expected),
        actual: z.string().trim().min(1).describe(cf.fields.actual),
        screenshot: z.string().trim().min(1).optional().describe(cf.fields.screenshot),
      },
    },
    (input) => {
      const finding = store.createFinding(ctx, input);
      return json({ saved: true, finding: publicFinding(finding) });
    },
  );

  const sp = tools.save_test_plan;
  server.registerTool(
    "save_test_plan",
    {
      title: sp.title,
      description: sp.description,
      inputSchema: {
        summary: z.string().trim().min(1).describe(sp.fields.summary),
        areas: z
          .array(
            z.object({
              id: z.string().trim().regex(/^[a-z0-9-]+$/, "Use lowercase letters, digits and dashes.").describe(sp.fields.areaId),
              title: z.string().trim().min(1).describe(sp.fields.areaTitle),
              goal: z.string().trim().min(1).describe(sp.fields.areaGoal),
              startUrl: z.string().trim().min(1).describe(sp.fields.areaStartUrl),
            }),
          )
          .min(1)
          .refine((areas) => new Set(areas.map((a) => a.id)).size === areas.length, "Area ids must be unique.")
          .describe(sp.fields.areas),
      },
    },
    (plan) => {
      const saved = store.saveTestPlan(ctx, plan);
      return json({ saved: true, plan: publicPlan(saved) });
    },
  );

  const gp = tools.get_test_plan;
  server.registerTool(
    "get_test_plan",
    {
      title: gp.title,
      description: gp.description,
      inputSchema: { areaId: z.string().trim().min(1).optional().describe(gp.fields.areaId) },
      annotations: { readOnlyHint: true },
    },
    ({ areaId }) => {
      const plan = store.getTestPlan(runId);
      if (!plan) return error("No test plan has been saved for this run yet.");
      if (!areaId) return json(publicPlan(plan));
      const area = plan.areas.find((a) => a.id === areaId);
      if (!area) {
        return error(`No area '${areaId}'. Areas in the plan: ${plan.areas.map((a) => a.id).join(", ")}.`);
      }
      return json({ summary: plan.summary, area });
    },
  );

  return server;
}

// Agents see only what helps them; run id and description version stay internal.
function publicFinding(f: Finding) {
  return {
    id: f.id,
    title: f.title,
    severity: f.severity,
    url: f.url,
    steps: f.steps,
    expected: f.expected,
    actual: f.actual,
    ...(f.screenshot ? { screenshot: f.screenshot } : {}),
    reportedBy: f.agentId,
  };
}

function publicPlan(p: TestPlan) {
  return { summary: p.summary, areas: p.areas };
}

function json(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function error(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}
