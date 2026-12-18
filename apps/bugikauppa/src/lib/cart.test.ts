import { describe, expect, test } from "vitest";
import { addItem, itemCount, parseCart, pricedLines, removeItem, setQuantity, type Cart } from "./cart.ts";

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

describe("pricedLines", () => {
  test("adds product data and line totals, skipping unknown products", () => {
    const lines = pricedLines([
      { productId: "kahvimuki", quantity: 2 },
      { productId: "ei-ole", quantity: 1 },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ quantity: 2, lineTotalCents: 2580 });
    expect(lines[0]?.product.id).toBe("kahvimuki");
  });
});
