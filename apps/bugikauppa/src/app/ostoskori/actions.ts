"use server";

import { applyCode, priceCart as price, type PricedCart } from "@/lib/pricing.ts";

// Server actions: the browser calls these like functions, but discount codes
// and shipping rules stay on the server.

/** Prices the cart the browser holds. */
export async function priceCart(cartJson: unknown, discountCode: unknown): Promise<PricedCart> {
  return price(typeof cartJson === "string" ? cartJson : "", typeof discountCode === "string" ? discountCode : null);
}

/** Checks a discount code the customer entered; returns the code to save, or null if it is not valid. */
export async function applyDiscountCode(input: unknown, current: unknown): Promise<string | null> {
  if (typeof input !== "string") return null;
  return applyCode(input, typeof current === "string" ? current : null);
}
