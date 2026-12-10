"use client";

import { useState } from "react";
import { BUG_STOCK_NOT_ENFORCED } from "@/bugs.config.ts";
import { useCart } from "@/lib/cart-store.ts";
import type { Product } from "@/lib/products.ts";

export function AddToCart({ product }: { product: Product }) {
  const { cart, add } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState("");

  const inCart = cart.find((l) => l.productId === product.id)?.quantity ?? 0;
  const available = BUG_STOCK_NOT_ENFORCED ? Infinity : product.stock - inCart;

  if (product.stock === 0) {
    return <p className="sold-out">Loppu varastosta</p>;
  }

  return (
    <form
      className="add-to-cart"
      onSubmit={(e) => {
        e.preventDefault();
        const amount = Math.min(quantity, available);
        add(product.id, amount);
        setQuantity(1);
        setMessage(`Lisätty koriin: ${amount} kpl`);
      }}
    >
      <label>
        Määrä
        <input
          type="number"
          aria-label="Määrä"
          min={1}
          max={Number.isFinite(available) ? Math.max(available, 1) : undefined}
          value={quantity}
          disabled={available === 0}
          onChange={(e) => setQuantity(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
        />
      </label>
      <button type="submit" disabled={available === 0}>
        Lisää koriin
      </button>
      <p role="status" className="muted">
        {available === 0 ? "Kaikki varastossa olevat ovat jo korissasi." : message}
      </p>
    </form>
  );
}
