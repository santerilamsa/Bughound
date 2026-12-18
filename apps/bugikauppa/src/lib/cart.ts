import { BUG_CART_COUNT_LINES, BUG_NEGATIVE_QUANTITY, BUG_STOCK_NOT_ENFORCED } from "../bugs.config.ts";
import { getProduct, type Product } from "./products.ts";

export interface CartLine {
  productId: string;
  quantity: number;
}

export type Cart = readonly CartLine[];

// This module runs in the browser too (the cart lives in localStorage), so it
// holds only cart handling. Discounts, shipping and totals are in pricing.ts,
// which only the server uses.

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

/** The cart's lines with product data and line totals. Unknown products are skipped. */
export function pricedLines(cart: Cart): PricedLine[] {
  const lines: PricedLine[] = [];
  for (const line of cart) {
    const product = getProduct(line.productId);
    if (!product) continue;
    lines.push({ product, quantity: line.quantity, lineTotalCents: product.priceCents * line.quantity });
  }
  return lines;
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
