import { readTrace } from "@bughound/orchestrator/trace-file";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildRunView } from "../live/state";
import { linkFindings, summarize, type JudgmentsFile, type RunFinding } from "./analyze";

// An invented run made for the page: planner, two testers (one crashes once), reporter.
const dir = join(import.meta.dirname, "fixtures", "esimerkkiajo");
const { lines } = readTrace(join(dir, "trace.jsonl"));
const json = <T>(name: string) => JSON.parse(readFileSync(join(dir, name), "utf8")) as T;
const run = json<{ findings: RunFinding[] }>("run.json");
const judgments = json<JudgmentsFile>("judgments.json");
const view = buildRunView(lines);

describe("trace → steps", () => {
  it("gives every tool call its time, result, screenshot and the agent's words before it", () => {
    const shot = view.calls.find((c) => c.tool === "browser_take_screenshot" && c.agent === "tester-cart")!;
    expect(shot.seq).toBeTypeOf("number");
    expect(shot.endAt! - shot.at).toBe(2800);
    expect(shot.result?.screenshots).toHaveLength(1);
    expect(existsSync(join(dir, shot.result!.screenshots![0]!))).toBe(true);

    const stacked = view.calls.find((c) => c.tool === "create_finding" && c.agent === "tester-cart")!;
    expect(stacked.lead.texts).toEqual(["Koodi kertautuu: 20 % + 20 % = 40 %. Raportoin tämän."]);
    expect(stacked.lead).toMatchObject({ thinking: 1, thinkingTokens: 2300 });
  });

  it("puts each turn's cost on its call and keeps the attempts apart", () => {
    const finding = view.calls.find((c) => c.tool === "create_finding" && c.agent === "tester-cart")!;
    expect(finding.costUsd).toBeCloseTo(0.013);

    const checkout = view.calls.filter((c) => c.agent === "tester-checkout");
    expect(checkout[0]).toMatchObject({ attempt: 1, turn: 1 });
    expect(checkout[1]).toMatchObject({ attempt: 1, interrupted: true });
    expect(checkout[2]).toMatchObject({ attempt: 2, turn: 1 });
  });

  it("logs thinking with Claude Code's token estimate", () => {
    const thinking = view.log.filter((i) => i.kind === "thinking" && i.agent === "planner");
    expect(thinking.map((i) => (i.kind === "thinking" ? i.tokens : 0))).toEqual([640, 310, 1880]);
  });
});

describe("summarize", () => {
  const summary = summarize(view);

  it("tells each agent's turns, cost, errors and how it stopped", () => {
    const byId = Object.fromEntries(summary.agents.map((a) => [a.id, a]));
    expect(byId["planner"]).toMatchObject({ turns: 3, calls: 3, errors: 0, status: { label: "Valmis" } });
    expect(byId["tester-cart"]).toMatchObject({ errors: 1, thinkingTokens: 7000 });
    expect(byId["tester-checkout"]).toMatchObject({ errors: 1, status: { label: "Kierrosraja täyttyi", tone: "warn" } });
    expect(byId["tester-cart"]!.costUsd).toBeCloseTo(0.074);
  });

  it("counts tools, most used first, and ranks the slowest and dearest steps", () => {
    expect(summary.tools[0]).toMatchObject({ tool: "browser_click", count: 7, errors: 1 });
    expect(summary.tools.find((t) => t.tool === "create_finding")).toMatchObject({ toolset: "findings", count: 4 });
    expect(summary.slowest[0]).toMatchObject({ tool: "browser_click", agent: "tester-cart", result: { isError: true } });
    expect(summary.priciest[0]).toMatchObject({ tool: "save_report", agent: "reporter" });
    expect(summary.slowest).toHaveLength(5);
  });
});

describe("linkFindings", () => {
  it("ties each finding to the create_finding call that saved it, and marks the verdict", () => {
    const linked = linkFindings(view, run.findings, judgments);
    const call = (key: string | undefined) => view.calls.find((c) => c.key === key);

    expect(linked.map((f) => f.verdict)).toEqual([
      { kind: "correct", bug: "BUG_DISCOUNT_STACKS" },
      { kind: "correct", bug: "BUG_POSTAL_CODE_4_DIGITS" },
      { kind: "duplicate", bug: "BUG_DISCOUNT_STACKS", of: 1 },
      { kind: "false_positive" },
    ]);
    for (const f of linked) {
      expect(call(f.stepKey)).toMatchObject({ tool: "create_finding", agent: f.agent, input: { title: f.title } });
    }
    expect(linked[3]!.reason).toMatch(/formatting/);
  });

  it("finds the step by agent and title when the result did not tell the id", () => {
    const cut = buildRunView(
      lines.map((l) =>
        l.source === "agent" && l.event.type === "tool_result" && l.event.tool === "create_finding" ? { ...l, event: { ...l.event, text: "Saved." } } : l,
      ),
    );
    const linked = linkFindings(cut, run.findings);
    expect(linked.every((f) => f.stepKey)).toBe(true);
    expect(linked[0]!.verdict).toBeUndefined();
  });

  it("without run.json, the trace's accepted findings are the list; without a verdict, unjudged", () => {
    expect(linkFindings(view).map((f) => f.id)).toEqual([1, 2, 3, 4]);
    const partial = { ...judgments, judgments: [{ findingId: 1, title: "", bug: "?" }] };
    expect(linkFindings(view, run.findings, partial).map((f) => f.verdict?.kind)).toEqual(["unjudged", "unjudged", "unjudged", "unjudged"]);
  });
});
