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

test("a quantity that is not allowed gives an error instead of being changed", async ({ page }) => {
  await page.goto("/tuotteet/poytalamppu"); // stock 3
  const field = page.getByRole("spinbutton", { name: "Määrä" });
  const add = page.getByRole("button", { name: "Lisää koriin" });
  const alert = page.getByRole("main").getByRole("alert");
  for (const [value, message] of [
    ["2.5", "Anna määräksi kokonaisluku, vähintään 1."],
    ["0", "Anna määräksi kokonaisluku, vähintään 1."],
    ["4", "Voit lisätä enintään 3 kpl."],
  ] as const) {
    await field.fill(value);
    await add.click();
    await expect(alert).toHaveText(message);
    await expect(field).toHaveValue(value);
  }
  await expect(cartLink(page)).toHaveAccessibleName("Ostoskori, 0 tuotetta");
});

test("the shop has an icon", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="icon"]').getAttribute("href");
  expect((await request.get(href!)).ok()).toBe(true);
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
  // The server checks the code first; wait until the shop shows it in use.
  await expect(page.getByText("Alennuskoodi TERVE10")).toBeVisible();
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

test("the shop advertises its discount code, and the code works", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("complementary", { name: "Tarjous" })).toHaveText(
    "Käytä koodia TERVE10 – saat 10 % alennuksen.",
  );

  await addToCart(page, "teepannu"); // 34,90
  await page.goto("/ostoskori");
  const offer = page.getByRole("complementary", { name: "Tarjous" });
  const code = await offer.locator("strong").textContent();
  expect(code).toBe("TERVE10");

  await page.getByRole("textbox", { name: "Alennuskoodi" }).fill(code!);
  await page.getByRole("button", { name: "Käytä" }).click();
  await expect(summaryValue(page, "Alennus")).toHaveText("-3,49 €");
});

test("a saved code the shop does not accept is dropped", async ({ page }) => {
  await addToCart(page, "teepannu");
  await page.evaluate(() => localStorage.setItem("bugikauppa:alennuskoodi", "ALE99"));
  await page.goto("/ostoskori");
  await expect(summaryValue(page, "Yhteensä")).toHaveText("40,80 €");
  await expect(page.getByRole("textbox", { name: "Alennuskoodi" })).toBeVisible();
  await expect(page.getByText("ALE99")).toHaveCount(0);
});
