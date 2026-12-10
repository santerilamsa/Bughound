"use client";

import { useSyncExternalStore } from "react";
import { addItem, parseCart, removeItem, setQuantity, type Cart } from "./cart.ts";

// The cart lives in the browser (localStorage), so every visitor – and every
// parallel test agent with its own browser context – has a separate cart.
const KEY = "bugikauppa:ostoskori";
const EMPTY: Cart = [];
const listeners = new Set<() => void>();

let cachedRaw: string | null = null;
let cached: Cart = EMPTY;

function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // storage blocked (e.g. private mode)
  }
}

/** Returns the same array until the stored value changes, as React requires. */
function getSnapshot(): Cart {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseCart(raw);
  }
  return cached;
}

function write(cart: Cart): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(cart));
  } catch {
    // ignore: cart just isn't saved
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener); // changes from other tabs
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useCart() {
  // On the server (and the first render) the cart is empty.
  const cart = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
  return {
    cart,
    add: (productId: string, quantity = 1) => write(addItem(getSnapshot(), productId, quantity)),
    setQuantity: (productId: string, quantity: number) =>
      write(setQuantity(getSnapshot(), productId, quantity)),
    remove: (productId: string) => write(removeItem(getSnapshot(), productId)),
    clear: () => write(EMPTY),
  };
}
