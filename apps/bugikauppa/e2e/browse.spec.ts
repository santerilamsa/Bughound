import { expect, test } from "@playwright/test";

test("home page shows featured products and links to all products", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tervetuloa Bugikauppaan");
  const featured = page.getByRole("region", { name: "Suosittuja tuotteita" });
  await expect(featured.getByRole("listitem")).toHaveCount(3);

  await page.getByRole("link", { name: "Selaa kaikkia tuotteita" }).click();
  await expect(page).toHaveURL(/\/tuotteet$/);
  await expect(page.getByText("8 tuotetta")).toBeVisible();
});

test("search finds products by name, case-insensitively", async ({ page }) => {
  await page.goto("/tuotteet");
  await page.getByRole("searchbox", { name: "Hae tuotteita" }).fill("MUKI");
  await page.getByRole("button", { name: "Hae" }).click();
  await expect(page).toHaveURL(/haku=MUKI/);
  await expect(page.getByText("1 tuote", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kahvimuki" })).toBeVisible();
});

test("category filter and empty result", async ({ page }) => {
  await page.goto("/tuotteet");
  await page.getByRole("combobox", { name: "Kategoria" }).selectOption({ label: "Vapaa-aika" });
  await page.getByRole("button", { name: "Hae" }).click();
  await expect(page.getByText("2 tuotetta")).toBeVisible();

  await page.goto("/tuotteet?haku=kynä&kategoria=keittiö");
  await expect(page.getByText("Ei hakua vastaavia tuotteita.")).toBeVisible();
});

test("product page shows details and stock", async ({ page }) => {
  await page.goto("/tuotteet");
  await page.getByRole("link", { name: "Teepannu" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Teepannu");
  await expect(page.getByText("34,90 €")).toBeVisible();
  await expect(page.getByText("Varastossa 8 kpl")).toBeVisible();
  await expect(page).toHaveTitle("Teepannu – Bugikauppa");
});

test("sold out product cannot be added to the cart", async ({ page }) => {
  await page.goto("/tuotteet/istuinalusta");
  await expect(page.getByRole("main").getByText("Loppu varastosta")).toBeVisible();
  await expect(page.getByRole("button", { name: "Lisää koriin" })).toHaveCount(0);
});

test("unknown product gives a 404 page", async ({ page }) => {
  const response = await page.goto("/tuotteet/ei-ole");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tuotetta ei löytynyt");
  await expect(page).toHaveTitle("Tuotetta ei löytynyt – Bugikauppa");
});
