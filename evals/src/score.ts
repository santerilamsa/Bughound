/**
 * Pure scoring: given which planted bug (if any) each finding describes, how
 * much did the run find and how much of what it said was right?
 */
import type { Report } from "@bughound/findings-mcp";
import type { PlantedBug } from "./bugs.ts";

/** Finding id -> id of the planted bug it describes, or null for a false alarm. */
export type Verdicts = ReadonlyMap<number, string | null>;

export interface Quality {
  /** Items judged: findings, or bug groups of the report. */
  total: number;
  /** Items that describe a planted bug that was on. */
  correct: number;
  /** Correct items about a bug that an earlier item already covered. */
  duplicates: number;
  /** Planted bugs that were on and are covered, in answer key order. */
  found: string[];
  missed: string[];
  /** found / bugs that were on; null when no bug was on. */
  recall: number | null;
  /** correct / total; null when there is nothing to judge. */
  precision: number | null;
}

export interface Score {
  /** What the testers reported. */
  findings: Quality;
  recallByDifficulty: Record<PlantedBug["difficulty"], { found: number; total: number }>;
  /** What BugHound says in the end: the reporter's groups. */
  report?: Quality & {
    /** Groups that put findings about different planted bugs together. */
    mixed: number;
  };
}

export function score(
  findingIds: readonly number[],
  verdicts: Verdicts,
  enabled: readonly PlantedBug[],
  report?: Pick<Report, "bugs">,
): Score {
  const on = new Set(enabled.map((b) => b.id));
  const bugOf = (id: number) => {
    const bug = verdicts.get(id);
    if (bug === undefined) throw new Error(`Finding ${id} has no verdict.`);
    if (bug !== null && !on.has(bug)) throw new Error(`Finding ${id} is judged as ${bug}, which was not on in this run.`);
    return bug;
  };

  const findings = quality(findingIds.map(bugOf), enabled);
  const found = new Set(findings.found);
  const recallByDifficulty = { easy: { found: 0, total: 0 }, medium: { found: 0, total: 0 }, hard: { found: 0, total: 0 } };
  for (const bug of enabled) {
    recallByDifficulty[bug.difficulty].total++;
    if (found.has(bug.id)) recallByDifficulty[bug.difficulty].found++;
  }

  if (!report) return { findings, recallByDifficulty };

  let mixed = 0;
  // A group counts as one bug: the one its clearest (first) matching finding
  // describes. Merging two different bugs therefore loses one of them.
  const groups = report.bugs.map((group) => {
    const matched = group.findingIds.map(bugOf).filter((b) => b !== null);
    if (new Set(matched).size > 1) mixed++;
    return matched[0] ?? null;
  });
  return { findings, recallByDifficulty, report: { ...quality(groups, enabled), mixed } };
}

function quality(items: (string | null)[], enabled: readonly PlantedBug[]): Quality {
  const hits = items.filter((b) => b !== null);
  const covered = new Set(hits);
  const found = enabled.map((b) => b.id).filter((id) => covered.has(id));
  return {
    total: items.length,
    correct: hits.length,
    duplicates: hits.length - covered.size,
    found,
    missed: enabled.map((b) => b.id).filter((id) => !covered.has(id)),
    recall: enabled.length ? found.length / enabled.length : null,
    precision: items.length ? hits.length / items.length : null,
  };
}
