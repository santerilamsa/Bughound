/**
 * Every text the agents see about the findings tools lives in this file.
 *
 * These descriptions are part of the research: how they are worded can change
 * how well the agents find and report bugs. So:
 * - change them only here,
 * - bump DESCRIPTIONS_VERSION on every change and note it in the changelog
 *   below (each finding stores the version it was made with),
 * - never mention the planted bugs or their flags (it would spoil the evals).
 *
 * Changelog
 * - v1: first version.
 * - v2: added save_report for the reporter. Texts the planner and testers see are unchanged.
 */
export const DESCRIPTIONS_VERSION = "v2";

export const serverInstructions =
  "Stores the test plan and the bugs found during one test run. " +
  "Use list_findings before create_finding so the same bug is not reported twice.";

export const tools = {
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
  save_report: {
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
