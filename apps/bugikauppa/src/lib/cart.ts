import {
  BUG_CART_COUNT_LINES,
  BUG_DISCOUNT_STACKS,
  BUG_FREE_SHIPPING_BEFORE_DISCOUNT,
  BUG_NEGATIVE_QUANTITY,
  BUG_STOCK_NOT_ENFORCED,
} from "../bugs.config.ts";
import { getProduct, type Product } from "./products.ts";

export interface CartLine {
  productId: string;
  quantity: number;
}

export type Cart = readonly CartLine[];

export const SHIPPING_CENTS = 590;
export const FREE_SHIPPING_FROM_CENTS = 5000;

/** Discount codes and their percentage off the subtotal. */
const discountCodes: Readonly<Record<string, number>> = {
  TERVE10: 10,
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

function clamp(quantity: number, product: Product): number {
  const max = BUG_STOCK_NOT_ENFORCED ? Infinity : product.stock;
  const min = BUG_NEGATIVE_QUANTITY ? -Infinity : 0;
  return Math.max(min, Math.min(Math.floor(quantity), max));
}

/** Adds a product; the quantity in the cart never exceeds stock. */
export function addItem(cart: Cart, productId: string, quantity = 1): Cart {
  const product = getProduct(productId);
  if (!product || (BUG_NEGATIVE_QUANTITY ? quantity === 0 : quantity <= 0)) return cart;
  const current = cart.find((l) => l.productId === productId)?.quantity ?? 0;
  return setQuantity(cart, productId, current + quantity);
}

/** Sets a line's quantity; 0 or less removes the line. */
export function setQuantity(cart: Cart, productId: string, quantity: number): Cart {
  const product = getProduct(productId);
  if (!product) return cart;
  const next = clamp(quantity, product);
  if (next === 0) return removeItem(cart, productId);
  if (cart.some((l) => l.productId === productId)) {
    return cart.map((l) => (l.productId === productId ? { ...l, quantity: next } : l));
  }
  return [...cart, { productId, quantity: next }];
}

export function removeItem(cart: Cart, productId: string): Cart {
  return cart.filter((l) => l.productId !== productId);
}

export function itemCount(cart: Cart): number {
  if (BUG_CART_COUNT_LINES) return cart.length;
  return cart.reduce((sum, l) => sum + l.quantity, 0);
}

export interface PricedLine {
  product: Product;
  quantity: number;
  lineTotalCents: number;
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
  const lines: PricedLine[] = [];
  for (const line of cart) {
    const product = getProduct(line.productId);
    if (!product) continue;
    lines.push({ product, quantity: line.quantity, lineTotalCents: product.priceCents * line.quantity });
  }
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

/**
 * Reads a cart saved as JSON (e.g. in localStorage). Anything invalid is
 * dropped, and quantities are clamped to stock, so a tampered or stale
 * value can never produce an impossible cart.
 */
export function parseCart(raw: string | null): Cart {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  let cart: Cart = [];
  for (const item of data) {
    if (typeof item !== "object" || item === null) continue;
    const { productId, quantity } = item as Record<string, unknown>;
    if (typeof productId !== "string" || typeof quantity !== "number") continue;
    if (!Number.isFinite(quantity)) continue;
    cart = addItem(cart, productId, quantity);
  }
  return cart;
}
