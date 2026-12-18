import { expect, type Page } from "@playwright/test";

/** Opens a product page and adds `quantity` of it to the cart. */
export async function addToCart(page: Page, productId: string, quantity = 1) {
  await page.goto(`/tuotteet/${productId}`);
  const field = page.getByRole("spinbutton", { name: "Määrä" });
  await field.fill(String(quantity));
  await page.getByRole("button", { name: "Lisää koriin" }).click();
  // When the last items in stock were added the message says so instead.
  await expect(page.getByRole("status")).toHaveText(/Lisätty koriin|Kaikki varastossa olevat ovat jo korissasi/);
}

export const cartLink = (page: Page) => page.getByRole("link", { name: /^Ostoskori/ });

/** The value shown next to a label in an order summary, e.g. "Yhteensä". */
export function summaryValue(page: Page, label: string | RegExp) {
  return page.locator("dt", { hasText: label }).locator("xpath=following-sibling::dd[1]");
}

/** Fills the checkout form with valid details; `postalCode` can be overridden. */
export async function fillValidForm(page: Page, postalCode = "00100") {
  await page.getByRole("textbox", { name: "Nimi" }).fill("Maija Meikäläinen");
  await page.getByRole("textbox", { name: "Sähköposti" }).fill("maija@esimerkki.fi");
  await page.getByRole("textbox", { name: "Katuosoite" }).fill("Testikatu 1");
  await page.getByRole("textbox", { name: "Postinumero" }).fill(postalCode);
  await page.getByRole("textbox", { name: "Postitoimipaikka" }).fill("Helsinki");
  await page.getByRole("checkbox", { name: "Hyväksyn toimitusehdot" }).check();
}

/**
 * Loads the shop's pages and returns every JavaScript file the browser gets.
 * Pricing runs on the server, so discount codes and shipping rules must never
 * appear in these files: agents would read the rules from the bundle instead
 * of testing the shop.
 */
export async function browserScripts(page: Page, origin = ""): Promise<Map<string, string>> {
  const scripts = new Map<string, string>();
  for (const path of ["/", "/tuotteet", "/tuotteet/teepannu", "/ostoskori", "/kassa"]) {
    await page.goto(origin + path);
    const srcs = await page.locator("script[src]").evaluateAll((els) => els.map((e) => (e as HTMLScriptElement).src));
    for (const src of srcs) {
      if (scripts.has(src)) continue;
      const response = await page.request.get(src);
      expect(response.ok(), src).toBe(true);
      scripts.set(src, await response.text());
    }
  }
  return scripts;
}

/** Strings that would give away the pricing rules if found in the browser's JavaScript. */
export const pricingSecrets: { name: string; pattern: RegExp }[] = [
  { name: "discount code", pattern: /TERVE10/i },
  { name: "shipping fee 590", pattern: /(?<![\w.])590(?![\w.])/ },
];

/**
 * Marks of the planted bugs. The flags are read only on the server, so none of
 * these may appear in the browser's JavaScript, in either build.
 */
export const bugMarkers: { name: string; pattern: RegExp }[] = [
  { name: "bug flag name", pattern: /BUG_[A-Z]/ },
  { name: "bug flags file", pattern: /bugs\.config/ },
];

/**
 * A script with what differs between any two builds of the same code taken
 * out: server action ids (a hash salted per build) and the bundler's ids of
 * the modules that contain them. Everything else, values included, must match.
 */
export const comparable = (script: string) =>
  script
    .replace(/"[0-9a-f]{40,}"/g, '"ID"') // server action id
    .replace(/\.([ir])\(\d+\)/g, ".$1(#)") // a module imported by id
    .replace(/\],\d+\)/g, "],#)") // a module's exports
    .replace(/\b\d+(?=(?:,\d+)*,[\w$]+=>)/g, "#"); // a module's ids where it is defined
