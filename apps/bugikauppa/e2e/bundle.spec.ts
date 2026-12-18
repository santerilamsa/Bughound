import { expect, test } from "@playwright/test";
import { browserScripts, bugMarkers, pricingSecrets } from "./helpers.ts";

test("pricing rules and bug flags are not in the browser's JavaScript", async ({ page }) => {
  const scripts = await browserScripts(page);
  expect(scripts.size).toBeGreaterThan(0);
  for (const [src, body] of scripts) {
    for (const { name, pattern } of [...pricingSecrets, ...bugMarkers]) {
      expect(body, `${name} in ${src}`).not.toMatch(pattern);
    }
  }
});
