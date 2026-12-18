import { getProduct, type Product } from "./products.ts";

// The browser-side view of the cart: types, the JSON shape kept in
// localStorage and line totals for display. No shop rules live here (stock
// limits, allowed quantities, the item count): the server applies those in
// cart.ts and the browser only stores what the server returns. That way the
// browser's JavaScript is identical whichever planted bugs are on
// (src/client-code.test.ts and e2e/bugit/bundle.spec.ts check this).

export interface CartLine {
  productId: string;
  quantity: number;
}

export type Cart = readonly CartLine[];

/** A change the browser asks the server to make to its cart. */
export type CartChange =
  | { op: "read" }
  | { op: "add"; productId: string; quantity: string }
  | { op: "set"; productId: string; quantity: number }
  | { op: "remove"; productId: string };

/** The cart after a change, as the server returns it. */
export interface CartState {
  cart: Cart;
  /** The number shown next to the cart link in the header. */
  count: number;
  /** Products of which no more can be added. */
  atLimit: string[];
  /** Why the change was refused, in Finnish for the customer. */
  error?: string;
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
 * Reads the lines of a saved cart, checking only their shape. The server
 * applies the shop's rules whenever it gets the cart, so this never needs to.
 */
export function readCartLines(raw: string | null): Cart {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.filter(
    (item): item is CartLine =>
      typeof item === "object" &&
      item !== null &&
      typeof item.productId === "string" &&
      typeof item.quantity === "number" &&
      Number.isFinite(item.quantity),
  );
}
