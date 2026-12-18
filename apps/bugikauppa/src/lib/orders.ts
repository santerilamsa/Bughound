import { randomUUID } from "node:crypto";
import { BUG_ORDER_LOSES_DISCOUNT } from "../bugs.config.ts";
import { parseCart } from "./cart.ts";
import { cartTotals, discountPercent, normalizeCode, type CartTotals } from "./pricing.ts";
import { cleanCheckout, validateCheckout, type CheckoutErrors, type CheckoutForm } from "./checkout.ts";

export interface Order {
  id: string;
  createdAt: Date;
  customer: CheckoutForm;
  discountCode: string | null;
  totals: CartTotals;
}

export interface PlaceOrderInput {
  form: CheckoutForm;
  /** The cart as the browser saved it; parsed and re-priced here, never trusted. */
  cartJson: string;
  discountCode: string | null;
}

export type PlaceOrderResult =
  | { ok: true; order: Order }
  | { ok: false; errors: CheckoutErrors; message: string };

export interface OrderStore {
  save(order: Order): void;
  get(id: string): Order | undefined;
}

/** Orders kept in memory; they disappear when the server restarts. */
export function memoryOrderStore(): OrderStore {
  const orders = new Map<string, Order>();
  return {
    save: (order) => void orders.set(order.id, order),
    get: (id) => orders.get(id),
  };
}

export function newOrderId(): string {
  return `BK-${randomUUID().slice(0, 8).toUpperCase()}`;
}

/**
 * Places an order. Everything coming from the browser is checked again on
 * the server: the form, the cart (stock limits, known products) and the
 * discount code, and prices are taken from the product list.
 */
export function placeOrder(
  input: PlaceOrderInput,
  store: OrderStore,
  now = new Date(),
  makeId = newOrderId,
): PlaceOrderResult {
  const errors = validateCheckout(input.form);
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors, message: "Tarkista lomakkeen tiedot." };
  }

  const cart = parseCart(input.cartJson);
  if (cart.length === 0) {
    return { ok: false, errors: {}, message: "Ostoskorisi on tyhjä." };
  }

  const code = !BUG_ORDER_LOSES_DISCOUNT && input.discountCode && discountPercent(input.discountCode) !== undefined
    ? normalizeCode(input.discountCode)
    : null;

  const order: Order = {
    id: makeId(),
    createdAt: now,
    customer: cleanCheckout(input.form),
    discountCode: code,
    totals: cartTotals(cart, code ?? undefined),
  };
  store.save(order);
  return { ok: true, order };
}
