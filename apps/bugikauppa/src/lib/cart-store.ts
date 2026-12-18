"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { priceCart } from "../app/ostoskori/actions.ts";
import { addItem, parseCart, removeItem, setQuantity, type Cart } from "./cart.ts";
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

const cartStore = storedValue("bugikauppa:ostoskori", parseCart);

// The server checks the code again whenever it prices the cart.
const discountStore = storedValue("bugikauppa:alennuskoodi", (raw) => (raw?.trim() ? raw : null));

const saveCart = (cart: Cart) => cartStore.set(JSON.stringify(cart));

export function useCart() {
  return {
    cart: cartStore.use(),
    add: (productId: string, quantity = 1) => saveCart(addItem(cartStore.get(), productId, quantity)),
    setQuantity: (productId: string, quantity: number) =>
      saveCart(setQuantity(cartStore.get(), productId, quantity)),
    remove: (productId: string) => saveCart(removeItem(cartStore.get(), productId)),
    clear: () => cartStore.set(null),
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
