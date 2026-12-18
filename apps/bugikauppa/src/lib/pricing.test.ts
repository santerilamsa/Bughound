import { describe, expect, test } from "vitest";
import { addItem } from "./cart.ts";
import {
  applyCode,
  cartTotals,
  discountPercent,
  freeShippingRemainingCents,
  normalizeCode,
  priceCart,
  PROMO_CODE,
  SHIPPING_CENTS,
} from "./pricing.ts";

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

describe("applyCode", () => {
  test("returns the normalized code for a valid code and null otherwise", () => {
    expect(applyCode(" terve10 ", null)).toBe("TERVE10");
    expect(applyCode("ALE99", null)).toBeNull();
    expect(applyCode("", null)).toBeNull();
  });

  test("a new code replaces the one in use", () => {
    expect(applyCode("TERVE10", "TERVE10")).toBe("TERVE10");
  });
});

describe("priceCart", () => {
  test("prices the cart sent by the browser", () => {
    const priced = priceCart(JSON.stringify(addItem([], "kahvimuki")), " terve10");
    expect(priced.discountCode).toBe("TERVE10");
    expect(priced.discountPercent).toBe(10);
    expect(priced.totals.discountCents).toBe(129);
    expect(priced.freeShippingRemainingCents).toBe(5000 - 1161);
  });

  test("drops an invalid code and survives a broken cart", () => {
    const priced = priceCart("not json", "ALE99");
    expect(priced).toMatchObject({ discountCode: null, discountPercent: 0 });
    expect(priced.totals.totalCents).toBe(0);
  });
});

test("the advertised code is a valid code", () => {
  expect(discountPercent(PROMO_CODE)).toBe(10);
});
