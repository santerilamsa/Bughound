"use client";

import { useState } from "react";
import { useCart } from "@/lib/cart-store.ts";
import type { Product } from "@/lib/products.ts";

export function AddToCart({ product }: { product: Product }) {
  const { atLimit, add } = useCart();
  // Kept as typed, so a bad value gets an error message instead of being changed silently.
  const [quantity, setQuantity] = useState("1");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);

  // The server decides how many can be added; it says when no more can.
  const full = atLimit.includes(product.id);

  if (product.stock === 0) {
    return <p className="sold-out">Loppu varastosta</p>;
  }

  return (
    <form
      className="add-to-cart"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (adding) return;
        setAdding(true);
        setMessage("");
        try {
          const result = await add(product.id, quantity);
          setError(result.error ?? "");
          if (!result.error) {
            setMessage(`Lisätty koriin: ${Number(quantity)} kpl`);
            setQuantity("1");
          }
        } catch {
          setError("Lisäys epäonnistui. Yritä uudelleen.");
        }
        setAdding(false);
      }}
    >
      <label>
        Määrä
        <input
          type="number"
          aria-label="Määrä"
          min={1}
          max={product.stock}
          value={quantity}
          disabled={full}
          onChange={(e) => setQuantity(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "maara-virhe" : undefined}
        />
      </label>
      <button type="submit" disabled={full || adding}>
        Lisää koriin
      </button>
      {error && (
        <p id="maara-virhe" role="alert" className="error">
          {error}
        </p>
      )}
      <p role="status" className="muted">
        {full ? "Kaikki varastossa olevat ovat jo korissasi." : message}
      </p>
    </form>
  );
}
