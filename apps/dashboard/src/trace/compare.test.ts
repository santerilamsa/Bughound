import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { linkFindings } from "./analyze";
import { compareRuns, runMetrics, timelineView, type ComparedRun } from "./compare";
import { readRun } from "./load";

// Two invented runs: the same three bugs on, tool descriptions v1 vs v2.
// v2 has a third tester (search) and no screenshots; it misses the postal code bug
// but finds the lost discount.
const fixtures = join(import.meta.dirname, "fixtures");
const a = readRun(join(fixtures, "esimerkkiajo"), "esimerkkiajo", "example");
const b = readRun(join(fixtures, "esimerkkiajo-v2"), "esimerkkiajo-v2", "example");

/** B as a `pnpm agents` run would be: no run.json, score or judgments. */
function withoutScore(run: ComparedRun): ComparedRun {
  const { score: _score, settings: _settings, ...rest } = run;
  return { ...rest, judged: false, symptoms: {}, findings: linkFindings(run.view) };
}

describe("compareRuns", () => {
  const c = compareRuns(a, b);

  it("marks the settings that differ: the experiment's variable", () => {
    const differs = c.settings.filter((s) => s.differs).map((s) => s.key);
    expect(differs).toEqual(["descriptionsVersion", "testers"]);
    expect(c.settings.find((s) => s.key === "descriptionsVersion")).toMatchObject({ a: "v1", b: "v2" });
    expect(c.settings.find((s) => s.key === "maxTurns")).toMatchObject({ a: "10", b: "10", differs: false });
    expect(c.bugSet).toEqual({ onlyA: [], onlyB: [], known: true });
  });

  it("gives each metric both values, B − A and whether that is better", () => {
    const m = Object.fromEntries(c.metrics.map((r) => [r.key, r]));
    expect(m["recall"]).toMatchObject({ a: 2 / 3, b: 2 / 3, change: "same" });
    expect(m["precision"]!.change).toBe("worse");
    expect(m["duplicates"]).toMatchObject({ a: 1, b: 0, delta: -1, change: "better" });
    expect(m["falsePositives"]).toMatchObject({ a: 1, b: 1, change: "same" });
    expect(m["costUsd"]!.change).toBe("better");
    expect(m["toolCalls"]!.change).toBeUndefined();
    expect(m["findings"]).toMatchObject({ a: 4, b: 3, delta: -1 });
  });

  it("tells which run found which planted bug, with the step that saved it", () => {
    const byBug = Object.fromEntries(c.bugs.map((r) => [r.bug, r]));
    expect(byBug["BUG_POSTAL_CODE_4_DIGITS"]).toMatchObject({ a: { state: "found" }, b: { state: "missed" } });
    expect(byBug["BUG_ORDER_LOSES_DISCOUNT"]).toMatchObject({ a: { state: "missed" }, b: { state: "found" } });

    const stacks = byBug["BUG_DISCOUNT_STACKS"]!;
    expect(stacks.symptom).toMatch(/more than once/);
    if (stacks.a.state !== "found") throw new Error("A found the stacking discount");
    expect(stacks.a.findings.map((f) => [f.id, f.duplicate])).toEqual([
      [1, false],
      [3, true],
    ]);
    const first = stacks.a.findings[0]!;
    const step = a.view.calls.find((x) => x.key === first.stepKey)!;
    expect(first.seq).toBe(step.seq);
    expect(step.tool).toBe("create_finding");
  });

  it("counts each tool in both runs, including those only one used", () => {
    const tools = Object.fromEntries(c.tools.map((t) => [t.tool, t]));
    expect(tools["browser_click"]).toMatchObject({ a: 7, aErrors: 1 });
    expect(tools["browser_fill_form"]).toMatchObject({ a: 0, b: 3, delta: 3 });
    expect(tools["get_test_plan"]).toMatchObject({ a: 0, b: 1, toolset: "findings" });
    expect(tools["browser_take_screenshot"]).toMatchObject({ a: 2, b: 0 });
    expect(c.tools[0]!.tool).toBe("browser_click");
  });

  it("lists agents of both runs, leaving out the side an agent was not in", () => {
    expect(c.agents.map((r) => r.id)).toEqual(["planner", "tester-cart", "tester-checkout", "reporter", "tester-search"]);
    const search = c.agents.find((r) => r.id === "tester-search")!;
    expect(search.a).toBeUndefined();
    expect(search.b).toMatchObject({ turns: 3, calls: 3 });
  });

  it("puts both timelines on the longer run's scale", () => {
    expect(c.spanMs).toBe(Math.max(a.view.elapsedMs, b.view.elapsedMs));
    expect(c.spanMs).toBe(86_100);
  });
});

describe("runs without score files", () => {
  const bare = withoutScore(b);

  it("still compare on behaviour; the eval's numbers are unknown", () => {
    const m = runMetrics(bare);
    expect(m.recall).toBeUndefined();
    expect(m.correct).toBeUndefined();
    expect(m).toMatchObject({ findings: 3, toolCalls: b.view.calls.length });

    const row = compareRuns(a, bare).metrics.find((r) => r.key === "recall")!;
    expect(row).toMatchObject({ a: 2 / 3 });
    expect(row.b).toBeUndefined();
    expect(row.delta).toBeUndefined();
  });

  it("leave the bugs it may have found unknown, not missed", () => {
    const rows = compareRuns(a, bare).bugs;
    expect(rows.map((r) => r.b.state)).toEqual(["unknown", "unknown", "unknown"]);
    expect(compareRuns(a, bare).settings.find((s) => s.key === "maxTurns")).toMatchObject({ b: "–", differs: true });
  });

  it("take recall from the judgments when score.json is missing", () => {
    const { score: _score, ...noScore } = b;
    expect(runMetrics(noScore)).toMatchObject({ recall: 2 / 3, precision: 2 / 3, correct: 2, falsePositives: 1 });
  });

  it("mark a bug that was off in one run as off", () => {
    const fewer = { ...b, header: { ...b.header, bugs: ["BUG_DISCOUNT_STACKS"] } };
    const c = compareRuns(a, fewer);
    expect(c.bugSet.onlyA).toEqual(["BUG_POSTAL_CODE_4_DIGITS", "BUG_ORDER_LOSES_DISCOUNT"]);
    expect(c.bugs.find((r) => r.bug === "BUG_POSTAL_CODE_4_DIGITS")!.b.state).toBe("off");
    expect(c.settings.find((s) => s.key === "bugs")).toMatchObject({ a: "3", b: "1", differs: true });
  });
});

describe("timelineView", () => {
  it("keeps what the lanes draw and drops the texts", () => {
    const slim = timelineView(a.view);
    expect(slim.calls).toHaveLength(a.view.calls.length);
    expect(slim.log).toEqual([]);
    expect(slim.calls.every((x) => !x.result?.text && x.lead.texts.length === 0)).toBe(true);
    expect(slim.calls.find((x) => x.result?.isError)).toBeDefined();
    expect(JSON.stringify(slim).length).toBeLessThan(JSON.stringify(a.view).length / 2);
  });
});
