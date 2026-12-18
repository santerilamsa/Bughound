import { afterEach, describe, expect, test, vi } from "vitest";
import * as flags from "./bugs.config.ts";

// The flags are read when bugs.config.ts is imported, so each test sets the
// variable and imports fresh copies of the modules.
async function withBug(name: keyof typeof flags) {
  vi.stubEnv(`NEXT_PUBLIC_${name}`, "1");
  vi.resetModules();
  return {
    cart: await import("./lib/cart.ts"),
    checkout: await import("./lib/checkout.ts"),
    orders: await import("./lib/orders.ts"),
    pricing: await import("./lib/pricing.ts"),
    search: await import("./lib/search.ts"),
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const validForm = {
  name: "Maija",
  email: "maija@esimerkki.fi",
  phone: "",
  address: "Testikatu 1",
  postalCode: "00100",
  city: "Helsinki",
  acceptTerms: true,
};

test("every flag is off by default", () => {
  for (const [name, on] of Object.entries(flags)) expect(on, name).toBe(false);
});

describe("each bug shows up when its flag is on", () => {
  test("BUG_FREE_SHIPPING_BEFORE_DISCOUNT", async () => {
    const { cart, pricing } = await withBug("BUG_FREE_SHIPPING_BEFORE_DISCOUNT");
    // 52,30 € - 10 % = 47,07 €: below 50 €, yet shipping is free.
    let c = cart.addItem([], "teepannu");
    c = cart.addItem(c, "kahvimuki");
    c = cart.addItem(c, "kuulakarkikyna");
    const t = pricing.cartTotals(c, "TERVE10");
    expect(t.subtotalCents - t.discountCents).toBe(4707);
    expect(t.shippingCents).toBe(0);
  });

  test("BUG_DISCOUNT_STACKS", async () => {
    const { cart, pricing } = await withBug("BUG_DISCOUNT_STACKS");
    expect(pricing.applyCode("TERVE10", "TERVE10")).toBe("TERVE10 TERVE10");
    expect(pricing.discountPercent("TERVE10 TERVE10")).toBe(20);
    expect(pricing.cartTotals(cart.addItem([], "teepannu"), "TERVE10 TERVE10").discountCents).toBe(698);
  });

  test("BUG_NEGATIVE_QUANTITY", async () => {
    const { cart, pricing } = await withBug("BUG_NEGATIVE_QUANTITY");
    let c = cart.addItem([], "teepannu");
    c = cart.addItem(c, "kahvimuki");
    c = cart.setQuantity(c, "kahvimuki", -1);
    // The quantity field in the cart sends -1 to the server, which accepts it.
    expect(cart.changeCart(JSON.stringify(c), { op: "set", productId: "teepannu", quantity: -2 }).cart).toContainEqual({
      productId: "teepannu",
      quantity: -2,
    });
    expect(pricing.cartTotals(c).subtotalCents).toBe(3490 - 1290);
    // The negative line also survives saving and reloading the cart.
    expect(pricing.cartTotals(cart.parseCart(JSON.stringify(c))).subtotalCents).toBe(3490 - 1290);
  });

  test("BUG_STOCK_NOT_ENFORCED", async () => {
    const { cart } = await withBug("BUG_STOCK_NOT_ENFORCED");
    expect(cart.addItem([], "poytalamppu", 10)).toEqual([{ productId: "poytalamppu", quantity: 10 }]);
    const state = cart.changeCart("[]", { op: "add", productId: "poytalamppu", quantity: "10" });
    expect(state).toMatchObject({ cart: [{ productId: "poytalamppu", quantity: 10 }], atLimit: [] });
  });

  test("BUG_CART_COUNT_LINES", async () => {
    const { cart } = await withBug("BUG_CART_COUNT_LINES");
    expect(cart.itemCount([{ productId: "kahvimuki", quantity: 3 }])).toBe(1);
    expect(cart.changeCart("[]", { op: "add", productId: "kahvimuki", quantity: "3" }).count).toBe(1);
  });

  test("BUG_SEARCH_CASE_SENSITIVE", async () => {
    const { search } = await withBug("BUG_SEARCH_CASE_SENSITIVE");
    expect(search.findProducts({ search: "kahvimuki" })).toHaveLength(0);
    expect(search.findProducts({ search: "Kahvimuki" })).toHaveLength(1);
  });

  test("BUG_POSTAL_CODE_4_DIGITS", async () => {
    const { checkout } = await withBug("BUG_POSTAL_CODE_4_DIGITS");
    expect(checkout.validateCheckout({ ...validForm, postalCode: "0010" })).toEqual({});
  });

  test("BUG_ORDER_LOSES_DISCOUNT", async () => {
    const { orders, cart } = await withBug("BUG_ORDER_LOSES_DISCOUNT");
    const result = orders.placeOrder(
      { form: validForm, cartJson: JSON.stringify(cart.addItem([], "teepannu")), discountCode: "TERVE10" },
      orders.memoryOrderStore(),
    );
    expect(result.ok && result.order.totals.discountCents).toBe(0);
  });
});
