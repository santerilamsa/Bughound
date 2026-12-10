import { expect, test } from "vitest";
import * as flags from "../../apps/bugikauppa/src/bugs.config.ts";
import { plantedBugs } from "./bugs.ts";

test("the answer key lists exactly the flags in bugs.config.ts", () => {
  expect(plantedBugs.map((b) => b.id).sort()).toEqual(Object.keys(flags).sort());
});

test("bug ids are unique", () => {
  const ids = plantedBugs.map((b) => b.id);
  expect(new Set(ids).size).toBe(ids.length);
});
