import { BUG_CART_COUNT_LINES, BUG_NEGATIVE_QUANTITY, BUG_STOCK_NOT_ENFORCED } from "../bugs.config.ts";
import { pricedLines, type Cart, type CartChange, type CartState } from "./cart-lines.ts";
import { getProduct, type Product } from "./products.ts";

export { pricedLines, type Cart, type CartLine, type PricedLine } from "./cart-lines.ts";

// Server-only: the cart's rules. The cart itself lives in the browser
// (localStorage), but every change goes through the server action in
// app/ostoskori/actions.ts, so these rules (and the planted bugs among them)
// never reach the browser's JavaScript. Client components may import types
// from here, nothing else (src/client-code.test.ts checks this).

/** The most of a product one cart may hold. */
function maxQuantity(product: Product): number {
  return BUG_STOCK_NOT_ENFORCED ? Infinity : product.stock;
}

function clamp(quantity: number, product: Product): number {
  const min = BUG_NEGATIVE_QUANTITY ? -Infinity : 0;
  return Math.max(min, Math.min(Math.floor(quantity), maxQuantity(product)));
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

/** The cart with what the browser shows about it. */
export function cartState(cart: Cart, error?: string): CartState {
  const atLimit = pricedLines(cart)
    .filter((l) => l.quantity >= maxQuantity(l.product))
    .map((l) => l.product.id);
  return { cart, count: itemCount(cart), atLimit, ...(error ? { error } : {}) };
}

/**
 * Adds `quantity` (as the customer typed it) of a product. A quantity that is
 * not allowed gives an error and leaves the cart as it was.
 */
function addTyped(cart: Cart, productId: string, quantity: string): CartState {
  const product = getProduct(productId);
  if (!product) return cartState(cart);
  const amount = Number(quantity);
  if (!Number.isInteger(amount) || amount < 1) {
    return cartState(cart, "Anna määräksi kokonaisluku, vähintään 1.");
  }
  const inCart = cart.find((l) => l.productId === productId)?.quantity ?? 0;
  const available = maxQuantity(product) - inCart;
  if (amount > available) return cartState(cart, `Voit lisätä enintään ${available} kpl.`);
  return cartState(addItem(cart, productId, amount));
}

/** Applies a change the browser asked for to a cart it sent. Both are checked, never trusted. */
export function changeCart(cartJson: string, change: CartChange): CartState {
  const cart = parseCart(cartJson);
  switch (change.op) {
    case "add":
      return addTyped(cart, change.productId, change.quantity);
    case "set":
      // A quantity field the customer is still typing in can hold 0 or less.
      if (!BUG_NEGATIVE_QUANTITY && change.quantity < 1) return cartState(cart);
      return cartState(setQuantity(cart, change.productId, change.quantity));
    case "remove":
      return cartState(removeItem(cart, change.productId));
    case "read":
      return cartState(cart);
  }
}

/** Turns data sent by the browser into a CartChange; anything else becomes a plain read. */
export function parseCartChange(data: unknown): CartChange {
  const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const productId = typeof d.productId === "string" ? d.productId : "";
  if (d.op === "add" && typeof d.quantity === "string") return { op: "add", productId, quantity: d.quantity };
  if (d.op === "set" && typeof d.quantity === "number" && Number.isFinite(d.quantity)) {
    return { op: "set", productId, quantity: d.quantity };
  }
  if (d.op === "remove") return { op: "remove", productId };
  return { op: "read" };
}
