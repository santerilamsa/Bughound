import { expect, test } from "@playwright/test";
import { addToCart, cartLink, summaryValue } from "./helpers.ts";

test("adding to the cart updates the header count", async ({ page }) => {
  await page.goto("/");
  await expect(cartLink(page)).toHaveAccessibleName("Ostoskori, 0 tuotetta");
  await addToCart(page, "kahvimuki", 2);
  await expect(cartLink(page)).toHaveAccessibleName("Ostoskori, 2 tuotetta");
  await addToCart(page, "muistikirja");
  await expect(cartLink(page)).toHaveAccessibleName("Ostoskori, 3 tuotetta");
});

test("cart cannot hold more than is in stock", async ({ page }) => {
  await addToCart(page, "poytalamppu", 3); // stock 3
  await expect(page.getByRole("status")).toHaveText("Kaikki varastossa olevat ovat jo korissasi.");
  await expect(page.getByRole("button", { name: "Lisää koriin" })).toBeDisabled();

  await page.goto("/ostoskori");
  await page.getByRole("spinbutton", { name: "Määrä: Pöytälamppu" }).fill("10");
  await expect(page.getByText("Enintään 3 kpl")).toBeVisible();
  await expect(summaryValue(page, "Välisumma")).toHaveText("177,00 €");
});

test("empty cart", async ({ page }) => {
  await page.goto("/ostoskori");
  await expect(page.getByText("Ostoskorisi on tyhjä.")).toBeVisible();
});

test("changing quantity and removing products update the totals", async ({ page }) => {
  await addToCart(page, "kahvimuki");
  await addToCart(page, "muistikirja");
  await page.goto("/ostoskori");

  await expect(summaryValue(page, "Välisumma")).toHaveText("21,80 €");
  await expect(summaryValue(page, "Toimitus")).toHaveText("5,90 €");
  await expect(summaryValue(page, "Yhteensä")).toHaveText("27,70 €");
  await expect(page.getByText("Tilaa vielä 28,20 € edestä")).toBeVisible();

  await page.getByRole("spinbutton", { name: "Määrä: Kahvimuki" }).fill("3"); // 38,70 + 8,90
  await expect(summaryValue(page, "Välisumma")).toHaveText("47,60 €");

  await page.getByRole("spinbutton", { name: "Määrä: Muistikirja" }).fill("2"); // 38,70 + 17,80
  await expect(summaryValue(page, "Välisumma")).toHaveText("56,50 €");
  await expect(summaryValue(page, "Toimitus")).toHaveText("Ilmainen");
  await expect(summaryValue(page, "Yhteensä")).toHaveText("56,50 €");

  await page.getByRole("button", { name: "Poista Kahvimuki" }).click();
  await expect(page.getByRole("link", { name: "Kahvimuki" })).toHaveCount(0);
  await expect(summaryValue(page, "Välisumma")).toHaveText("17,80 €");

  await page.getByRole("button", { name: "Poista Muistikirja" }).click();
  await expect(page.getByText("Ostoskorisi on tyhjä.")).toBeVisible();
});

test("clearing the quantity field does not remove the product", async ({ page }) => {
  await addToCart(page, "kahvimuki", 2);
  await page.goto("/ostoskori");
  const field = page.getByRole("spinbutton", { name: "Määrä: Kahvimuki" });
  await field.fill("");
  await field.blur();
  await expect(field).toHaveValue("2");
  await expect(summaryValue(page, "Välisumma")).toHaveText("25,80 €");
});

test("discount code: invalid is rejected, valid gives 10 %", async ({ page }) => {
  await addToCart(page, "teepannu"); // 34,90
  await page.goto("/ostoskori");

  const code = page.getByRole("textbox", { name: "Alennuskoodi" });
  await code.fill("ALE99");
  await page.getByRole("button", { name: "Käytä" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Alennuskoodi ei kelpaa.");

  await code.fill(" terve10 ");
  await page.getByRole("button", { name: "Käytä" }).click();
  await expect(page.getByText("Alennuskoodi TERVE10 (-10 %)")).toBeVisible();
  await expect(summaryValue(page, "Alennus")).toHaveText("-3,49 €");
  await expect(summaryValue(page, "Yhteensä")).toHaveText("37,31 €");

  await page.getByRole("button", { name: "Poista koodi" }).click();
  await expect(summaryValue(page, "Yhteensä")).toHaveText("40,80 €");
});

test("cart and discount code survive a page reload", async ({ page }) => {
  await addToCart(page, "retkipullo");
  await page.goto("/ostoskori");
  await page.getByRole("textbox", { name: "Alennuskoodi" }).fill("TERVE10");
  await page.getByRole("button", { name: "Käytä" }).click();
  await page.reload();
  await expect(page.getByRole("link", { name: "Retkipullo" })).toBeVisible();
  await expect(summaryValue(page, "Alennus")).toHaveText("-2,99 €");
});

test("each browser has its own cart", async ({ page, browser }) => {
  await addToCart(page, "kahvimuki");
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto("/ostoskori");
  await expect(otherPage.getByText("Ostoskorisi on tyhjä.")).toBeVisible();
  await other.close();
});
