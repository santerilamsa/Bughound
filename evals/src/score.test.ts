import { expect, test } from "vitest";
import { plantedBugs, type PlantedBug } from "./bugs.ts";
import { score } from "./score.ts";

// Free shipping (hard), stacking discount (medium), negative quantity (medium).
const enabled = plantedBugs.slice(0, 3);
const [shipping, stacks, negative] = enabled as [PlantedBug, PlantedBug, PlantedBug];

test("recall counts bugs found, precision counts findings that are right", () => {
  const verdicts = new Map([
    [1, stacks.id],
    [2, stacks.id],
    [3, null],
    [4, negative.id],
  ]);
  const result = score([1, 2, 3, 4], verdicts, enabled);

  expect(result.findings).toMatchObject({ total: 4, correct: 3, duplicates: 1, precision: 0.75, recall: 2 / 3 });
  expect(result.findings.missed).toEqual([shipping.id]);
  expect(result.recallByDifficulty).toEqual({
    easy: { found: 0, total: 0 },
    medium: { found: 2, total: 2 },
    hard: { found: 0, total: 1 },
  });
  expect(result.report).toBeUndefined();
});

test("a report that merges two different bugs loses one of them", () => {
  const verdicts = new Map([
    [1, stacks.id],
    [2, negative.id],
    [3, null],
  ]);
  const report = {
    bugs: [
      { title: "a", severity: "high" as const, findingIds: [1, 2] },
      { title: "b", severity: "low" as const, findingIds: [3] },
    ],
  };
  const result = score([1, 2, 3], verdicts, enabled, report);

  expect(result.report).toMatchObject({ total: 2, correct: 1, mixed: 1, precision: 0.5, recall: 1 / 3 });
  expect(result.findings.recall).toBe(2 / 3);
});

test("a clean shop has no recall, and every finding is a false alarm", () => {
  expect(score([1], new Map([[1, null]]), []).findings).toMatchObject({ recall: null, precision: 0 });
  expect(score([], new Map(), enabled).findings).toMatchObject({ recall: 0, precision: null });
});

test("a finding without a verdict, or about a bug that was off, is an error", () => {
  expect(() => score([1], new Map(), enabled)).toThrow(/no verdict/);
  expect(() => score([1], new Map([[1, "BUG_CART_COUNT_LINES"]]), enabled)).toThrow(/not on/);
});
