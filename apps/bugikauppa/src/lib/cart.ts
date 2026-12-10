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

export function discountPercent(code: string): number | undefined {
  return discountCodes[code.trim().toUpperCase()];
}

function clamp(quantity: number, product: Product): number {
  return Math.max(0, Math.min(Math.floor(quantity), product.stock));
}

/** Adds a product; the quantity in the cart never exceeds stock. */
export function addItem(cart: Cart, productId: string, quantity = 1): Cart {
  const product = getProduct(productId);
  if (!product || quantity <= 0) return cart;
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
  const shippingCents =
    lines.length === 0 || afterDiscount >= FREE_SHIPPING_FROM_CENTS ? 0 : SHIPPING_CENTS;
  return {
    lines,
    subtotalCents,
    discountCents,
    shippingCents,
    totalCents: afterDiscount + shippingCents,
  };
}
