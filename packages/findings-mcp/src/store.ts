import Database from "better-sqlite3";
import { and, asc, desc, eq, like } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import {
  createTablesSql,
  findings,
  reports,
  testPlans,
  type Finding,
  type Report,
  type ReportedBug,
  type Severity,
  type TestArea,
  type TestPlan,
} from "./schema.ts";

export interface NewFinding {
  title: string;
  severity: Severity;
  url: string;
  steps: string[];
  expected: string;
  actual: string;
  screenshot?: string | undefined;
}

export interface NewTestPlan {
  summary: string;
  areas: TestArea[];
}

/** Who is writing: set once when an agent's server starts, never by the agent itself. */
export interface Context {
  runId: string;
  agentId: string;
  descriptionsVersion: string;
}

/**
 * Findings and test plans in SQLite. Every read and write is scoped to one run.
 * `path` is a file, or ":memory:" for tests.
 */
export function openStore(path: string, now: () => Date = () => new Date()) {
  const sqlite = new Database(path);
  // Several agents' servers share one file: WAL lets them read while one writes.
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.exec(createTablesSql);
  const db = drizzle(sqlite);

  return {
    createFinding(ctx: Context, input: NewFinding): Finding {
      return db
        .insert(findings)
        .values({
          ...input,
          screenshot: input.screenshot ?? null,
          runId: ctx.runId,
          agentId: ctx.agentId,
          descriptionsVersion: ctx.descriptionsVersion,
          createdAt: now().toISOString(),
        })
        .returning()
        .get();
    },

    listFindings(runId: string, filter: { url?: string | undefined } = {}): Finding[] {
      return db
        .select()
        .from(findings)
        .where(and(eq(findings.runId, runId), filter.url ? like(findings.url, `%${escapeLike(filter.url)}%`) : undefined))
        .orderBy(asc(findings.id))
        .all();
    },

    /** The run that reported a finding most recently, if any. */
    latestRunId(): string | undefined {
      return db.select({ runId: findings.runId }).from(findings).orderBy(desc(findings.id)).limit(1).get()?.runId;
    },

    saveTestPlan(ctx: Context, plan: NewTestPlan): TestPlan {
      const row = { ...plan, runId: ctx.runId, agentId: ctx.agentId, updatedAt: now().toISOString() };
      return db
        .insert(testPlans)
        .values(row)
        .onConflictDoUpdate({ target: testPlans.runId, set: row })
        .returning()
        .get();
    },

    getTestPlan(runId: string): TestPlan | undefined {
      return db.select().from(testPlans).where(eq(testPlans.runId, runId)).get();
    },

    saveReport(ctx: Context, report: { summary: string; bugs: ReportedBug[] }): Report {
      const row = {
        ...report,
        runId: ctx.runId,
        agentId: ctx.agentId,
        descriptionsVersion: ctx.descriptionsVersion,
        updatedAt: now().toISOString(),
      };
      return db.insert(reports).values(row).onConflictDoUpdate({ target: reports.runId, set: row }).returning().get();
    },

    getReport(runId: string): Report | undefined {
      return db.select().from(reports).where(eq(reports.runId, runId)).get();
    },

    close() {
      sqlite.close();
    },
  };
}

export type Store = ReturnType<typeof openStore>;

// LIKE treats % and _ as wildcards; drizzle's like() has no ESCAPE clause,
// so drop them from the search text instead of matching everything.
function escapeLike(text: string) {
  return text.replace(/[%_]/g, "");
}
