import { describe, expect, test } from "vitest";
import {
  addItem,
  cartTotals,
  discountPercent,
  freeShippingRemainingCents,
  normalizeCode,
  itemCount,
  parseCart,
  removeItem,
  setQuantity,
  SHIPPING_CENTS,
  type Cart,
} from "./cart.ts";

describe("cart operations", () => {
  test("addItem adds a new line and increments an existing one", () => {
    let cart: Cart = [];
    cart = addItem(cart, "kahvimuki");
    cart = addItem(cart, "kahvimuki", 2);
    cart = addItem(cart, "muistikirja");
    expect(cart).toEqual([
      { productId: "kahvimuki", quantity: 3 },
      { productId: "muistikirja", quantity: 1 },
    ]);
    expect(itemCount(cart)).toBe(4);
  });

  test("addItem ignores unknown products, sold out products and non-positive quantities", () => {
    expect(addItem([], "ei-ole")).toEqual([]);
    expect(addItem([], "istuinalusta")).toEqual([]);
    expect(addItem([], "kahvimuki", 0)).toEqual([]);
  });

  test("quantity never exceeds stock", () => {
    const cart = addItem([], "poytalamppu", 10); // stock 3
    expect(cart).toEqual([{ productId: "poytalamppu", quantity: 3 }]);
    expect(setQuantity(cart, "poytalamppu", 99)[0]?.quantity).toBe(3);
  });

  test("setQuantity to zero or below removes the line", () => {
    const cart = addItem([], "kahvimuki", 2);
    expect(setQuantity(cart, "kahvimuki", 0)).toEqual([]);
    expect(setQuantity(cart, "kahvimuki", -1)).toEqual([]);
  });

  test("setQuantity rounds fractional quantities down", () => {
    expect(setQuantity([], "kahvimuki", 2.7)).toEqual([{ productId: "kahvimuki", quantity: 2 }]);
  });

  test("removeItem removes only that product", () => {
    const cart = addItem(addItem([], "kahvimuki"), "muistikirja");
    expect(removeItem(cart, "kahvimuki")).toEqual([{ productId: "muistikirja", quantity: 1 }]);
  });

  test("operations do not mutate the original cart", () => {
    const cart: Cart = Object.freeze([Object.freeze({ productId: "kahvimuki", quantity: 1 })]);
    expect(() => addItem(cart, "kahvimuki")).not.toThrow();
    expect(cart[0]?.quantity).toBe(1);
  });
});

describe("cartTotals", () => {
  test("empty cart costs nothing, not even shipping", () => {
    expect(cartTotals([])).toMatchObject({ subtotalCents: 0, shippingCents: 0, totalCents: 0 });
  });

  test("adds shipping below the free shipping limit", () => {
    const totals = cartTotals(addItem([], "kahvimuki", 2)); // 25,80 €
    expect(totals.subtotalCents).toBe(2580);
    expect(totals.lines[0]?.lineTotalCents).toBe(2580);
    expect(totals.shippingCents).toBe(SHIPPING_CENTS);
    expect(totals.totalCents).toBe(2580 + SHIPPING_CENTS);
  });

  test("free shipping from 50 € after discount", () => {
    expect(cartTotals(addItem([], "poytalamppu")).shippingCents).toBe(0); // 59,00 €
    // 34,90 + 2 × 8,90 = 52,70 € is free; minus 10 % it is 47,43 € and shipping is charged
    const cart = addItem(addItem([], "teepannu"), "muistikirja", 2);
    expect(cartTotals(cart).shippingCents).toBe(0);
    expect(cartTotals(cart, "TERVE10").shippingCents).toBe(SHIPPING_CENTS);
  });

  test("discount code gives 10 %, rounded to the nearest cent", () => {
    const totals = cartTotals(addItem([], "kuulakarkikyna", 3), "terve10"); // 13,50 €
    expect(totals.discountCents).toBe(135);
    expect(totals.totalCents).toBe(1350 - 135 + SHIPPING_CENTS);
  });

  test("unknown discount code gives nothing", () => {
    expect(discountPercent("ALE99")).toBeUndefined();
    expect(cartTotals(addItem([], "kahvimuki"), "ALE99").discountCents).toBe(0);
  });

  test("skips lines for unknown products", () => {
    expect(cartTotals([{ productId: "ei-ole", quantity: 2 }]).lines).toEqual([]);
  });
});

describe("parseCart", () => {
  test("reads a saved cart", () => {
    const cart = addItem(addItem([], "kahvimuki", 2), "muistikirja");
    expect(parseCart(JSON.stringify(cart))).toEqual(cart);
  });

  test.each([null, "", "not json", "{}", "42", "null"])("returns an empty cart for %j", (raw) => {
    expect(parseCart(raw)).toEqual([]);
  });

  test("drops invalid lines and unknown products, clamps to stock", () => {
    const raw = JSON.stringify([
      { productId: "kahvimuki", quantity: 1 },
      { productId: "ei-ole", quantity: 1 },
      { productId: "muistikirja", quantity: "2" },
      { productId: "teepannu", quantity: -3 },
      null,
      { productId: "poytalamppu", quantity: 50 },
    ]);
    expect(parseCart(raw)).toEqual([
      { productId: "kahvimuki", quantity: 1 },
      { productId: "poytalamppu", quantity: 3 },
    ]);
  });

  test("merges duplicate lines", () => {
    const raw = JSON.stringify([
      { productId: "kahvimuki", quantity: 1 },
      { productId: "kahvimuki", quantity: 2 },
    ]);
    expect(parseCart(raw)).toEqual([{ productId: "kahvimuki", quantity: 3 }]);
  });
});

describe("normalizeCode", () => {
  test("trims and upper-cases", () => {
    expect(normalizeCode("  terve10 ")).toBe("TERVE10");
  });
});

describe("freeShippingRemainingCents", () => {
  test("tells how much is missing from free shipping", () => {
    expect(freeShippingRemainingCents(cartTotals(addItem([], "kahvimuki")))).toBe(5000 - 1290);
  });

  test("counts the discount", () => {
    const totals = cartTotals(addItem([], "kahvimuki"), "TERVE10"); // 12,90 - 1,29
    expect(freeShippingRemainingCents(totals)).toBe(5000 - 1161);
  });

  test("is 0 when shipping is free or the cart is empty", () => {
    expect(freeShippingRemainingCents(cartTotals(addItem([], "poytalamppu")))).toBe(0);
    expect(freeShippingRemainingCents(cartTotals([]))).toBe(0);
  });
});
