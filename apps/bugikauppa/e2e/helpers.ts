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
