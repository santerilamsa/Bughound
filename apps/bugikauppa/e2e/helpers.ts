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
