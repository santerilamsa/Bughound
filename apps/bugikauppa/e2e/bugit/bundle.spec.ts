import { expect, test } from "@playwright/test";
import { browserScripts, pricingSecrets } from "../helpers.ts";

// Not a planted bug: the bug build is what the agents test, so it must not
// give the pricing rules away either.

test("pricing rules are not in the browser's JavaScript (bug build)", async ({ page }) => {
  const scripts = await browserScripts(page);
  expect(scripts.size).toBeGreaterThan(0);
  for (const [src, body] of scripts) {
    for (const { name, pattern } of pricingSecrets) expect(body, `${name} in ${src}`).not.toMatch(pattern);
  }
});
