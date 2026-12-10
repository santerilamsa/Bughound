import { expect, test, type Page } from "@playwright/test";
import { addToCart, cartLink, summaryValue } from "./helpers.ts";

async function fillValidForm(page: Page) {
  await page.getByRole("textbox", { name: "Nimi" }).fill("Maija Meikäläinen");
  await page.getByRole("textbox", { name: "Sähköposti" }).fill("maija@esimerkki.fi");
  await page.getByRole("textbox", { name: "Katuosoite" }).fill("Testikatu 1");
  await page.getByRole("textbox", { name: "Postinumero" }).fill("00100");
  await page.getByRole("textbox", { name: "Postitoimipaikka" }).fill("Helsinki");
  await page.getByRole("checkbox", { name: "Hyväksyn toimitusehdot" }).check();
}

test("checkout with an empty cart", async ({ page }) => {
  await page.goto("/kassa");
  await expect(page.getByText("Ostoskorisi on tyhjä, joten tilattavaa ei ole.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Vahvista tilaus" })).toHaveCount(0);
});

test("empty form shows an error for every required field", async ({ page }) => {
  await addToCart(page, "kahvimuki");
  await page.goto("/kassa");
  await page.getByRole("button", { name: "Vahvista tilaus" }).click();

  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Tarkista lomakkeen tiedot.");
  for (const text of [
    "Nimi on pakollinen.",
    "Sähköposti on pakollinen.",
    "Katuosoite on pakollinen.",
    "Postinumero on pakollinen.",
    "Postitoimipaikka on pakollinen.",
    "Hyväksy toimitusehdot jatkaaksesi.",
  ]) {
    await expect(page.getByText(text)).toBeVisible();
  }
  await expect(page.getByRole("textbox", { name: "Nimi" })).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Nimi" })).toHaveAttribute("aria-invalid", "true");
});

test("invalid email, postal code and phone are rejected", async ({ page }) => {
  await addToCart(page, "kahvimuki");
  await page.goto("/kassa");
  await fillValidForm(page);
  await page.getByRole("textbox", { name: "Sähköposti" }).fill("maija@");
  await page.getByRole("textbox", { name: "Postinumero" }).fill("001");
  await page.getByRole("textbox", { name: "Puhelin (vapaaehtoinen)" }).fill("abc");
  await page.getByRole("button", { name: "Vahvista tilaus" }).click();

  await expect(page.getByText("Anna sähköposti muodossa nimi@esimerkki.fi.")).toBeVisible();
  await expect(page.getByText("Postinumerossa on 5 numeroa.")).toBeVisible();
  await expect(page.getByText("Tarkista puhelinnumero.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Sähköposti" })).toBeFocused();
  await expect(page).toHaveURL(/\/kassa$/);
});

test("full purchase: product → cart → checkout → confirmation", async ({ page }) => {
  await addToCart(page, "teepannu");
  await addToCart(page, "muistikirja", 2);

  await page.goto("/ostoskori");
  await page.getByRole("textbox", { name: "Alennuskoodi" }).fill("TERVE10");
  await page.getByRole("button", { name: "Käytä" }).click();
  // 34,90 + 17,80 = 52,70 €, minus 5,27 € = 47,43 € < 50 € -> shipping 5,90 €
  await expect(summaryValue(page, "Yhteensä")).toHaveText("53,33 €");
  await page.getByRole("link", { name: "Siirry kassalle" }).click();

  await expect(page).toHaveURL(/\/kassa$/);
  await expect(page.getByRole("complementary", { name: "Tilauksesi" })).toContainText("53,33 €");

  await fillValidForm(page);
  await page.getByRole("textbox", { name: "Puhelin (vapaaehtoinen)" }).fill("+358 40 123 4567");
  await page.getByRole("button", { name: "Vahvista tilaus" }).click();

  await expect(page).toHaveURL(/\/kassa\/valmis\?tilaus=BK-[0-9A-F]{8}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kiitos tilauksestasi!");
  const orderId = new URL(page.url()).searchParams.get("tilaus");
  await expect(page.getByText(`Tilausnumero: ${orderId}`)).toBeVisible();
  await expect(page.getByText("maija@esimerkki.fi")).toBeVisible();
  await expect(page.getByText("00100 Helsinki")).toBeVisible();
  await expect(page.getByText("Teepannu × 1")).toBeVisible();
  await expect(page.getByText("Muistikirja × 2")).toBeVisible();
  await expect(summaryValue(page, "Alennus")).toHaveText("-5,27 €");
  await expect(summaryValue(page, "Yhteensä")).toHaveText("53,33 €");

  // The cart and the discount code are emptied after the order.
  await expect(cartLink(page)).toHaveAccessibleName("Ostoskori, 0 tuotetta");
  await page.goto("/ostoskori");
  await expect(page.getByText("Ostoskorisi on tyhjä.")).toBeVisible();

  // The confirmation can be opened again with the order id.
  await page.goto(`/kassa/valmis?tilaus=${orderId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kiitos tilauksestasi!");
});

test("unknown order id", async ({ page }) => {
  await page.goto("/kassa/valmis?tilaus=BK-EIOLE");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tilausta ei löytynyt");
  await expect(page).toHaveTitle("Tilausta ei löytynyt – Bugikauppa");
});
