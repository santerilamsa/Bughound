import { describe, expect, test } from "vitest";
import { plantedBugs } from "../../../evals/src/bugs.ts";
import { DESCRIPTIONS_VERSION, DESCRIPTIONS_VERSIONS, descriptions, parseDescriptionsVersion } from "./descriptions.ts";

describe("choosing a version", () => {
  test("every listed version has texts, and the default is one of them", () => {
    expect(Object.keys(descriptions)).toEqual([...DESCRIPTIONS_VERSIONS]);
    expect(DESCRIPTIONS_VERSIONS).toContain(DESCRIPTIONS_VERSION);
  });

  test("a known name is taken as it is; nothing given means the default", () => {
    expect(parseDescriptionsVersion("v1")).toBe("v1");
    expect(parseDescriptionsVersion("v2")).toBe("v2");
    expect(parseDescriptionsVersion(undefined)).toBe(DESCRIPTIONS_VERSION);
    expect(parseDescriptionsVersion("")).toBe(DESCRIPTIONS_VERSION);
  });

  test("an unknown name is an error that lists the known ones", () => {
    expect(parseDescriptionsVersion("v3")).toBe("v3");
    expect(() => parseDescriptionsVersion("v4")).toThrow("Known: v1, v2, v3.");
    expect(() => parseDescriptionsVersion("V1")).toThrow();
  });
});

describe("texts", () => {
  test("v1 is the text first released (b95f89c)", () => {
    // Released versions are frozen: a changed wording needs a new version.
    expect(descriptions.v1.tools.create_finding.description).toBe(
      "Save one bug you found in the application under test. Report each bug once, " +
        "with steps that let someone else reproduce it. Only report behaviour you " +
        "actually observed, not guesses.",
    );
    expect(descriptions.v1.serverInstructions).toBe(
      "Stores the test plan and the bugs found during one test run. " +
        "Use list_findings before create_finding so the same bug is not reported twice.",
    );
  });

  test("v3 changes only the create_finding and list_findings texts it names", () => {
    const flat = (v: "v2" | "v3") => {
      const out: Record<string, string> = {};
      const walk = (o: object, path: string) => {
        for (const [k, val] of Object.entries(o)) typeof val === "string" ? (out[path + k] = val) : walk(val, `${path}${k}.`);
      };
      walk(descriptions[v], "");
      return out;
    };
    const [v2, v3] = [flat("v2"), flat("v3")];
    expect(Object.keys(v3)).toEqual(Object.keys(v2));
    const changed = Object.keys(v2).filter((k) => v2[k] !== v3[k]);
    expect(changed).toEqual(["tools.create_finding.description", "tools.create_finding.fields.expected", "tools.list_findings.description"]);
  });

  test("no version mentions a planted bug", () => {
    for (const version of DESCRIPTIONS_VERSIONS) {
      const all = JSON.stringify(descriptions[version]);
      expect(all).not.toMatch(/BUG_/);
      for (const bug of plantedBugs) expect(all).not.toContain(bug.id);
    }
  });
});
