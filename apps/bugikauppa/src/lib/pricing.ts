import { BUG_DISCOUNT_STACKS, BUG_FREE_SHIPPING_BEFORE_DISCOUNT } from "../bugs.config.ts";
import { parseCart, pricedLines, type Cart, type PricedLine } from "./cart.ts";

// Server-only: discount codes, shipping and totals. Like a real shop, the
// browser never gets these rules; it asks the server (app/ostoskori/actions.ts)
// to price the cart. Client components may import types from here, nothing
// else (e2e/bundle.spec.ts checks the browser's JavaScript).

export const SHIPPING_CENTS = 590;
export const FREE_SHIPPING_FROM_CENTS = 5000;

/** The code the shop advertises on its pages. */
export const PROMO_CODE = "TERVE10";

/** Discount codes and their percentage off the subtotal. */
const discountCodes: Readonly<Record<string, number>> = {
  [PROMO_CODE]: 10,
};

/** Trims and upper-cases a code, so " terve10" and "TERVE10" are the same. */
export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

export function discountPercent(code: string): number | undefined {
  if (BUG_DISCOUNT_STACKS) {
    // Several codes separated by spaces add up.
    const parts = normalizeCode(code).split(/\s+/).map((c) => discountCodes[c]);
    if (parts.some((p) => p === undefined)) return undefined;
    return (parts as number[]).reduce((sum, p) => sum + p, 0);
  }
  return discountCodes[normalizeCode(code)];
}

/**
 * The code to save after the customer enters `input` while `current` is in
 * use, or null when `input` is not a valid code.
 */
export function applyCode(input: string, current: string | null): string | null {
  if (discountPercent(input) === undefined) return null;
  return BUG_DISCOUNT_STACKS && current ? `${current} ${normalizeCode(input)}` : normalizeCode(input);
}

export interface CartTotals {
  lines: PricedLine[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
}

/** Prices the cart. Unknown products are skipped. */
export function cartTotals(cart: Cart, discountCode?: string): CartTotals {
  const lines = pricedLines(cart);
  const subtotalCents = lines.reduce((sum, l) => sum + l.lineTotalCents, 0);
  const percent = discountCode ? (discountPercent(discountCode) ?? 0) : 0;
  const discountCents = Math.round((subtotalCents * percent) / 100);
  const afterDiscount = subtotalCents - discountCents;
  const shippingBase = BUG_FREE_SHIPPING_BEFORE_DISCOUNT ? subtotalCents : afterDiscount;
  const shippingCents =
    lines.length === 0 || shippingBase >= FREE_SHIPPING_FROM_CENTS ? 0 : SHIPPING_CENTS;
  return {
    lines,
    subtotalCents,
    discountCents,
    shippingCents,
    totalCents: afterDiscount + shippingCents,
  };
}

/** How much more to buy for free shipping; 0 when shipping is already free or the cart is empty. */
export function freeShippingRemainingCents(totals: CartTotals): number {
  if (totals.shippingCents === 0) return 0;
  return FREE_SHIPPING_FROM_CENTS - (totals.subtotalCents - totals.discountCents);
}

/** A priced cart as the cart and checkout pages show it. */
export interface PricedCart {
  totals: CartTotals;
  /** The discount code in use, or null when the given code is not valid. */
  discountCode: string | null;
  discountPercent: number;
  freeShippingRemainingCents: number;
}

/** Prices a cart sent by the browser; the cart and the code are checked, never trusted. */
export function priceCart(cartJson: string, code: string | null): PricedCart {
  const valid = code && discountPercent(code) !== undefined ? normalizeCode(code) : null;
  const totals = cartTotals(parseCart(cartJson), valid ?? undefined);
  return {
    totals,
    discountCode: valid,
    discountPercent: valid ? (discountPercent(valid) ?? 0) : 0,
    freeShippingRemainingCents: freeShippingRemainingCents(totals),
  };
}
