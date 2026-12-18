import { describe, expect, test } from "vitest";
import { addItem } from "./cart.ts";
import { SHIPPING_CENTS } from "./pricing.ts";
import type { CheckoutForm } from "./checkout.ts";
import { memoryOrderStore, newOrderId, placeOrder } from "./orders.ts";

const form: CheckoutForm = {
  name: "Maija Meikäläinen",
  email: "maija@esimerkki.fi",
  phone: "",
  address: "Testikatu 1",
  postalCode: "00100",
  city: "Helsinki",
  acceptTerms: true,
};

const cartJson = JSON.stringify(addItem([], "kahvimuki", 2)); // 25,80 €
const now = new Date("2026-12-10T12:00:00Z");
const fixedId = () => "BK-TEST0001";

describe("placeOrder", () => {
  test("saves a valid order with server-side prices", () => {
    const store = memoryOrderStore();
    const result = placeOrder({ form, cartJson, discountCode: null }, store, now, fixedId);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.order).toMatchObject({ id: "BK-TEST0001", createdAt: now, discountCode: null });
    expect(result.order.totals.totalCents).toBe(2580 + SHIPPING_CENTS);
    expect(store.get("BK-TEST0001")).toBe(result.order);
  });

  test("ignores prices sent by the browser", () => {
    const tampered = JSON.stringify([{ productId: "kahvimuki", quantity: 1, priceCents: 1 }]);
    const result = placeOrder({ form, cartJson: tampered, discountCode: null }, memoryOrderStore(), now, fixedId);
    expect(result.ok && result.order.totals.subtotalCents).toBe(1290);
  });

  test("applies a valid discount code and drops an invalid one", () => {
    const store = memoryOrderStore();
    const withCode = placeOrder({ form, cartJson, discountCode: " terve10" }, store, now, fixedId);
    expect(withCode.ok && withCode.order.discountCode).toBe("TERVE10");
    expect(withCode.ok && withCode.order.totals.discountCents).toBe(258);

    const bad = placeOrder({ form, cartJson, discountCode: "ALE99" }, store, now, fixedId);
    expect(bad.ok && bad.order.discountCode).toBeNull();
    expect(bad.ok && bad.order.totals.discountCents).toBe(0);
  });

  test("rejects an invalid form without saving", () => {
    const store = memoryOrderStore();
    const result = placeOrder({ form: { ...form, email: "x" }, cartJson, discountCode: null }, store, now, fixedId);
    expect(result).toMatchObject({ ok: false, message: "Tarkista lomakkeen tiedot." });
    expect(!result.ok && result.errors.email).toBeDefined();
    expect(store.get("BK-TEST0001")).toBeUndefined();
  });

  test("rejects an empty or broken cart", () => {
    for (const json of ["[]", "garbage", JSON.stringify([{ productId: "istuinalusta", quantity: 1 }])]) {
      const result = placeOrder({ form, cartJson: json, discountCode: null }, memoryOrderStore(), now, fixedId);
      expect(result).toMatchObject({ ok: false, message: "Ostoskorisi on tyhjä." });
    }
  });

  test("trims customer details", () => {
    const result = placeOrder(
      { form: { ...form, name: "  Maija  " }, cartJson, discountCode: null },
      memoryOrderStore(),
      now,
      fixedId,
    );
    expect(result.ok && result.order.customer.name).toBe("Maija");
  });
});

test("order ids look like BK-XXXXXXXX and differ", () => {
  const a = newOrderId();
  expect(a).toMatch(/^BK-[0-9A-F]{8}$/);
  expect(newOrderId()).not.toBe(a);
});
