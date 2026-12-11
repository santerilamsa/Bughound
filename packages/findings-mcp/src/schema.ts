import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const severities = ["critical", "high", "medium", "low"] as const;
export type Severity = (typeof severities)[number];

export const findings = sqliteTable("findings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  runId: text("run_id").notNull(),
  agentId: text("agent_id").notNull(),
  title: text("title").notNull(),
  severity: text("severity", { enum: severities }).notNull(),
  url: text("url").notNull(),
  steps: text("steps", { mode: "json" }).$type<string[]>().notNull(),
  expected: text("expected").notNull(),
  actual: text("actual").notNull(),
  screenshot: text("screenshot"),
  /** Which version of the tool descriptions the agent saw (see descriptions.ts). */
  descriptionsVersion: text("descriptions_version").notNull(),
  createdAt: text("created_at").notNull(),
});

export interface TestArea {
  id: string;
  title: string;
  goal: string;
  startUrl: string;
}

/** One plan per run; saving again replaces it. */
export const testPlans = sqliteTable("test_plans", {
  runId: text("run_id").primaryKey(),
  summary: text("summary").notNull(),
  areas: text("areas", { mode: "json" }).$type<TestArea[]>().notNull(),
  agentId: text("agent_id").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export interface ReportedBug {
  title: string;
  severity: Severity;
  /** Findings that describe this bug, the clearest one first. */
  findingIds: number[];
}

/** The reporter's grouping of a run's findings; the findings themselves stay as they were. */
export const reports = sqliteTable("reports", {
  runId: text("run_id").primaryKey(),
  summary: text("summary").notNull(),
  bugs: text("bugs", { mode: "json" }).$type<ReportedBug[]>().notNull(),
  agentId: text("agent_id").notNull(),
  descriptionsVersion: text("descriptions_version").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export type Report = typeof reports.$inferSelect;
export type Finding = typeof findings.$inferSelect;
export type TestPlan = typeof testPlans.$inferSelect;

/**
 * Tables are created on start-up. Kept next to the schema so the two are easy
 * to keep in step; switch to drizzle-kit migrations once the schema settles.
 */
export const createTablesSql = `
CREATE TABLE IF NOT EXISTS findings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL,
  url TEXT NOT NULL,
  steps TEXT NOT NULL,
  expected TEXT NOT NULL,
  actual TEXT NOT NULL,
  screenshot TEXT,
  descriptions_version TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS findings_run_id ON findings (run_id);
CREATE TABLE IF NOT EXISTS test_plans (
  run_id TEXT PRIMARY KEY NOT NULL,
  summary TEXT NOT NULL,
  areas TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
  run_id TEXT PRIMARY KEY NOT NULL,
  summary TEXT NOT NULL,
  bugs TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  descriptions_version TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;
