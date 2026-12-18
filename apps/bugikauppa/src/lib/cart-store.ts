"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { priceCart, updateCart } from "../app/ostoskori/actions.ts";
import { readCartLines, type Cart, type CartChange, type CartState } from "./cart-lines.ts";
import type { PricedCart } from "./pricing.ts";

// The cart lives in the browser (localStorage), so every visitor – and every
// parallel test agent with its own browser context – has a separate cart.

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener); // changes from other tabs
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

/**
 * A value saved in localStorage under `key`. `parse` turns the saved string
 * back into a value; the snapshot is cached so React gets the same object
 * until the stored string changes.
 */
function storedValue<T>(key: string, parse: (raw: string | null) => T) {
  let cachedRaw: string | null = null;
  let cached = parse(null);
  const empty = cached;

  function get(): T {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      // storage blocked (e.g. private mode)
    }
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cached = parse(raw);
    }
    return cached;
  }

  function set(value: string | null): void {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // ignore: value just isn't saved
    }
    notify();
  }

  // On the server (and the first render) the value is empty.
  const use = () => useSyncExternalStore(subscribe, get, () => empty);
  return { get, set, use };
}

const cartStore = storedValue("bugikauppa:ostoskori", readCartLines);

/** What the server last said about the saved cart: the header count and full products. */
type CartInfo = Pick<CartState, "count" | "atLimit">;

function readCartInfo(raw: string | null): CartInfo {
  try {
    const data = JSON.parse(raw ?? "");
    if (typeof data?.count === "number" && Array.isArray(data.atLimit)) return data;
  } catch {
    // fall through
  }
  return { count: 0, atLimit: [] };
}

const infoStore = storedValue("bugikauppa:ostoskori-tila", readCartInfo);

// The server checks the code again whenever it prices the cart.
const discountStore = storedValue("bugikauppa:alennuskoodi", (raw) => (raw?.trim() ? raw : null));

// Every change is made by the server (the shop's rules stay there). Changes
// run one at a time, each on the cart the previous one left, so quick typing
// in a quantity field cannot apply them out of order.
let queue: Promise<unknown> = Promise.resolve();

function change(request: CartChange): Promise<CartState> {
  const run = queue.then(async () => {
    const state = await updateCart(JSON.stringify(cartStore.get()), request);
    cartStore.set(state.cart.length > 0 ? JSON.stringify(state.cart) : null);
    infoStore.set(state.cart.length > 0 ? JSON.stringify({ count: state.count, atLimit: state.atLimit }) : null);
    return state;
  });
  queue = run.catch(() => {});
  return run;
}

// Once per page load the server checks the saved cart, so a stale or edited
// one is put right and the header count is up to date.
let checked = false;

export function useCart() {
  useEffect(() => {
    if (checked) return;
    checked = true;
    if (cartStore.get().length > 0) change({ op: "read" }).catch(() => {});
  }, []);
  const info = infoStore.use();
  return {
    cart: cartStore.use(),
    count: info.count,
    atLimit: info.atLimit,
    /** Adds `quantity` as the customer typed it; the result's `error` says why nothing was added. */
    add: (productId: string, quantity: string) => change({ op: "add", productId, quantity }),
    setQuantity: (productId: string, quantity: number) => {
      change({ op: "set", productId, quantity }).catch(() => {});
    },
    remove: (productId: string) => {
      change({ op: "remove", productId }).catch(() => {});
    },
    clear: () => {
      cartStore.set(null);
      infoStore.set(null);
    },
  };
}

export function useDiscountCode() {
  return {
    code: discountStore.use(),
    /** The saved code at this moment, also between renders. */
    current: () => discountStore.get(),
    /** Saves a code the server has accepted. */
    save: (code: string) => discountStore.set(code),
    remove: () => discountStore.set(null),
  };
}

export type PricedCartState =
  | { status: "loading" }
  | { status: "ready"; priced: PricedCart }
  | { status: "failed" };

/**
 * The cart priced by the server. "loading" until the answer for this exact
 * cart and code arrives, so an outdated total is never shown. An empty cart
 * stays "loading": the pages show their own empty-cart message.
 */
export function usePricedCart(cart: Cart, discountCode: string | null): PricedCartState {
  const key = JSON.stringify([cart, discountCode]);
  const [result, setResult] = useState<{ key: string; state: PricedCartState } | null>(null);

  useEffect(() => {
    // An empty cart has nothing to price (and before hydration the cart only looks empty).
    if (cart.length === 0) return;
    let current = true;
    priceCart(JSON.stringify(cart), discountCode).then(
      (priced) => current && setResult({ key, state: { status: "ready", priced } }),
      () => current && setResult({ key, state: { status: "failed" } }),
    );
    return () => {
      current = false;
    };
    // `key` covers both arguments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return result?.key === key ? result.state : { status: "loading" };
}

const noop = () => () => {};

/** False on the server and during hydration, true once browser storage can be read. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
