"use client";

import { useSyncExternalStore } from "react";
import { BUG_DISCOUNT_STACKS } from "../bugs.config.ts";
import {
  addItem,
  discountPercent,
  normalizeCode,
  parseCart,
  removeItem,
  setQuantity,
  type Cart,
} from "./cart.ts";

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

const discountStore = storedValue("bugikauppa:alennuskoodi", (raw) =>
  raw && discountPercent(raw) !== undefined ? normalizeCode(raw) : null,
);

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
    /** Saves the code if it is valid; returns whether it was. */
    apply: (code: string): boolean => {
      if (discountPercent(code) === undefined) return false;
      const current = discountStore.get();
      discountStore.set(BUG_DISCOUNT_STACKS && current ? `${current} ${normalizeCode(code)}` : normalizeCode(code));
      return true;
    },
    remove: () => discountStore.set(null),
  };
}

const noop = () => () => {};

/** False on the server and during hydration, true once browser storage can be read. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
