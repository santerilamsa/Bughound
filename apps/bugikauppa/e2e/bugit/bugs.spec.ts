import { expect, test } from "@playwright/test";
import { addToCart, cartLink, fillValidForm, summaryValue } from "../helpers.ts";

// Runs against a build with every bug flag on (project "bugit" in
// playwright.config.ts). Each test shows its bug the way a user would see it,
// so we know the agents have something real to find.

async function applyCode(page: import("@playwright/test").Page) {
  const field = page.getByRole("textbox", { name: "Alennuskoodi" });
  await field.fill("TERVE10");
  await page.getByRole("button", { name: "Käytä" }).click();
  // The server checks the code; once accepted the field is cleared.
  await expect(field).toHaveValue("");
}

test("BUG_FREE_SHIPPING_BEFORE_DISCOUNT: shipping is free although the total is below 50 €", async ({ page }) => {
  await addToCart(page, "teepannu");
  await addToCart(page, "kahvimuki");
  await addToCart(page, "kuulakarkikyna");
  await page.goto("/ostoskori");
  await applyCode(page);
  await expect(summaryValue(page, "Yhteensä")).toHaveText("47,07 €");
  await expect(summaryValue(page, "Toimitus")).toHaveText("Ilmainen");
});

test("BUG_DISCOUNT_STACKS: applying the code twice gives 20 %", async ({ page }) => {
  await addToCart(page, "teepannu");
  await page.goto("/ostoskori");
  await applyCode(page);
  await applyCode(page);
  await expect(summaryValue(page, "Alennus")).toHaveText("-6,98 €");
});

test("BUG_NEGATIVE_QUANTITY: a negative quantity lowers the subtotal", async ({ page }) => {
  await addToCart(page, "teepannu");
  await addToCart(page, "kahvimuki");
  await page.goto("/ostoskori");
  await page.getByRole("spinbutton", { name: "Määrä: Kahvimuki" }).fill("-1");
  await expect(summaryValue(page, "Välisumma")).toHaveText("22,00 €");
});

test("BUG_STOCK_NOT_ENFORCED: more lamps than in stock go into the cart", async ({ page }) => {
  await addToCart(page, "poytalamppu", 10);
  await page.goto("/ostoskori");
  await expect(page.getByRole("spinbutton", { name: "Määrä: Pöytälamppu" })).toHaveValue("10");
});

test("BUG_CART_COUNT_LINES: the header counts products, not items", async ({ page }) => {
  await addToCart(page, "kahvimuki", 3);
  await expect(cartLink(page)).toHaveAccessibleName("Ostoskori, 1 tuote");
});

test("BUG_SEARCH_CASE_SENSITIVE: lower-case search finds nothing", async ({ page }) => {
  await page.goto("/tuotteet?haku=kahvimuki");
  await expect(page.getByText("Ei hakua vastaavia tuotteita.")).toBeVisible();
});

test("BUG_POSTAL_CODE_4_DIGITS: an order with a 4-digit postal code goes through", async ({ page }) => {
  await addToCart(page, "kahvimuki");
  await page.goto("/kassa");
  await fillValidForm(page, "0010");
  await page.getByRole("button", { name: "Vahvista tilaus" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kiitos tilauksestasi!");
});

test("BUG_ORDER_LOSES_DISCOUNT: the confirmation total is higher than at checkout", async ({ page }) => {
  await addToCart(page, "teepannu");
  await page.goto("/ostoskori");
  await applyCode(page);
  await page.getByRole("link", { name: "Siirry kassalle" }).click();
  await expect(page.getByRole("complementary", { name: "Tilauksesi" })).toContainText("37,31 €");
  await fillValidForm(page);
  await page.getByRole("button", { name: "Vahvista tilaus" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kiitos tilauksestasi!");
  await expect(summaryValue(page, "Yhteensä")).toHaveText("40,80 €");
});
