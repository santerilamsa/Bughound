/**
 * Every text the agents see about the findings tools lives in this file.
 *
 * These descriptions are part of the research: how they are worded can change
 * how well the agents find and report bugs. So:
 * - change them only here,
 * - never edit a released version: add a new one to `descriptions`, add it to
 *   DESCRIPTIONS_VERSIONS and note it in the changelog below (each finding and
 *   trace stores the version it was made with, and old versions stay runnable
 *   with `pnpm eval run --descriptions <version>`),
 * - never mention the planted bugs or their flags (it would spoil the evals).
 *
 * Changelog
 * - v1: first version. It predates the reporter, so a v1 run's reporter gets the
 *   save_report text that v2 introduced; everything else is v1's own text.
 * - v2: added save_report for the reporter. Texts the planner and testers see are unchanged.
 * - v3: evidence before reporting, aimed at precision and duplicates. create_finding
 *   asks for a bug seen twice, checked against list_findings and with an expected
 *   result that rests on what the application shows or on a rule ordinary users
 *   rely on, not on taste or strict standards; the expected field asks why.
 *   list_findings compares causes, not wording. Other texts as in v2.
 */
const serverInstructions =
  "Stores the test plan and the bugs found during one test run. " +
  "Use list_findings before create_finding so the same bug is not reported twice.";

/** v1 tool texts, restored from git (b95f89c). */
const v1Tools = {
  create_finding: {
    title: "Report a bug",
    description:
      "Save one bug you found in the application under test. Report each bug once, " +
      "with steps that let someone else reproduce it. Only report behaviour you " +
      "actually observed, not guesses.",
    fields: {
      title: "Short summary of the bug, e.g. 'Cart total ignores quantity'.",
      severity:
        "How bad the bug is: critical (blocks buying or loses data), high (wrong " +
        "result in a main flow), medium (wrong but has a workaround), low (cosmetic).",
      url: "Address of the page where the bug appears.",
      steps: "Steps to reproduce, one action per item, starting from a fresh browser.",
      expected: "What should have happened.",
      actual: "What actually happened.",
      screenshot: "Optional path of a screenshot that shows the bug.",
    },
  },
  list_findings: {
    title: "List reported bugs",
    description:
      "List the bugs already reported in this test run, by you or other testers. " +
      "Check it before reporting so you do not report a duplicate.",
    fields: {
      url: "Optional: only bugs on addresses that contain this text.",
    },
  },
  save_test_plan: {
    title: "Save the test plan",
    description:
      "Save the test plan for this run. Split the application into areas that " +
      "testers can explore independently. Saving again replaces the previous plan.",
    fields: {
      summary: "What the application is and what the plan focuses on.",
      areas: "The areas to test; each becomes one tester's assignment.",
      areaId: "Short unique id, e.g. 'cart'.",
      areaTitle: "Name of the area, e.g. 'Shopping cart'.",
      areaGoal: "What to test in this area and what could go wrong.",
      areaStartUrl: "Address where testing of this area starts.",
    },
  },
  get_test_plan: {
    title: "Get the test plan",
    description:
      "Get the test plan of this run. Give an area id to get only your own assignment.",
    fields: {
      areaId: "Optional: id of one area.",
    },
  },
} as const;

/** Added in v2 for the reporter. */
const saveReport = {
  title: "Save the bug report",
  description:
    "Save the final report of this test run. Group the findings that describe " +
    "the same bug: every finding id goes into exactly one group. Saving again " +
    "replaces the previous report.",
  fields: {
    summary: "A few sentences on what was found and what matters most.",
    bugs: "The distinct bugs, most severe first.",
    bugTitle: "Short summary of the bug.",
    bugSeverity: "How bad the bug is: critical, high, medium or low.",
    bugFindingIds: "Ids of the findings that describe this bug, the clearest one first.",
  },
} as const;

/** v3: only these texts differ from v2. */
const v3Tools = {
  ...v1Tools,
  create_finding: {
    ...v1Tools.create_finding,
    description:
      "Save one bug you found in the application under test. Before you call this, make sure of three things: " +
      "you saw it happen twice, following your own steps from a fresh browser; list_findings has no finding " +
      "with the same cause; and your expected result rests on evidence, not on taste. Evidence is something " +
      "the application itself shows or says (its labels, messages, help texts, earlier steps, numbers you can " +
      "recalculate) or a rule that ordinary users of such an application rely on. Do not report personal " +
      "preferences, style choices or strict technical standards that ordinary users would not notice. " +
      "Report each bug once.",
    fields: {
      ...v1Tools.create_finding.fields,
      expected:
        "What should have happened, and why you expect it: what the application showed or said, " +
        "the earlier step it contradicts, or the calculation.",
    },
  },
  list_findings: {
    ...v1Tools.list_findings,
    description:
      "List the bugs already reported in this test run, by you or other testers. Check it before reporting. " +
      "Compare causes, not wording: if one fix would solve both your bug and a listed one, it is the same bug, " +
      "even when it shows on another page or with other values, so do not report it again.",
  },
};

/** The shape of the texts, with any wording: every version names the same tools and fields. */
type Texts<T> = { [K in keyof T]: T[K] extends string ? string : Texts<T[K]> };

export interface ToolDescriptions {
  serverInstructions: string;
  tools: Texts<typeof v1Tools & { save_report: typeof saveReport }>;
}

/** Every released version, oldest first. */
export const DESCRIPTIONS_VERSIONS = ["v1", "v2", "v3"] as const;
export type DescriptionsVersion = (typeof DESCRIPTIONS_VERSIONS)[number];

/** The version used when a run does not ask for one; stays v2 until v3 has been measured against it. */
export const DESCRIPTIONS_VERSION: DescriptionsVersion = "v2";

export const descriptions: Record<DescriptionsVersion, ToolDescriptions> = {
  v1: { serverInstructions, tools: { ...v1Tools, save_report: saveReport } },
  // v2 only added save_report, which v1 runs get too (see the changelog), so
  // the agents see the same words under both names.
  v2: { serverInstructions, tools: { ...v1Tools, save_report: saveReport } },
  v3: { serverInstructions, tools: { ...v3Tools, save_report: saveReport } },
};

/** Checks a version name from the command line or the environment; undefined gives the default. */
export function parseDescriptionsVersion(value: string | undefined): DescriptionsVersion {
  if (value === undefined || value === "") return DESCRIPTIONS_VERSION;
  const found = DESCRIPTIONS_VERSIONS.find((v) => v === value);
  if (!found) throw new Error(`Unknown tool descriptions version '${value}'. Known: ${DESCRIPTIONS_VERSIONS.join(", ")}.`);
  return found;
}
