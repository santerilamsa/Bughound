import { expect, test } from "@playwright/test";
import { CLEAN_PORT } from "../ports.ts";
import { browserScripts, bugMarkers, comparable, pricingSecrets } from "../helpers.ts";

// Not planted bugs: the bug build is what the agents test, so its JavaScript
// must give away neither the pricing rules nor which bugs are on. An agent
// that reads the scripts instead of testing would spoil the evals.

test("pricing rules and bug flags are not in the browser's JavaScript (bug build)", async ({ page }) => {
  const scripts = await browserScripts(page);
  expect(scripts.size).toBeGreaterThan(0);
  for (const [src, body] of scripts) {
    for (const { name, pattern } of [...pricingSecrets, ...bugMarkers]) {
      expect(body, `${name} in ${src}`).not.toMatch(pattern);
    }
  }
});

test("the browser gets the same JavaScript with every bug on as with none", async ({ page }) => {
  // The bugs are decided on the server, so the clean build (started by the
  // same Playwright run) must serve the same scripts as this one.
  const bugs = await browserScripts(page);
  const clean = await browserScripts(page, `http://localhost:${CLEAN_PORT}`);
  const sorted = (scripts: Map<string, string>) => [...scripts.values()].map(comparable).sort();
  expect(sorted(bugs).length).toBeGreaterThan(0);
  expect(sorted(bugs)).toEqual(sorted(clean));
});
