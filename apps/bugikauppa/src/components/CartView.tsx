"use client";

import Link from "next/link";
import { useState } from "react";
import { BUG_DISCOUNT_STACKS } from "@/bugs.config.ts";
import { cartTotals, discountPercent, freeShippingRemainingCents } from "@/lib/cart.ts";
import { useCart, useDiscountCode, useHydrated } from "@/lib/cart-store.ts";
import { formatPrice } from "@/lib/products.ts";
import { OrderSummary } from "./OrderSummary.tsx";
import { QuantityInput } from "./QuantityInput.tsx";

export function CartView() {
  const hydrated = useHydrated();
  const { cart, setQuantity, remove } = useCart();
  const discount = useDiscountCode();

  // Until the browser storage is read the cart only looks empty.
  if (!hydrated) return <p className="muted">Ladataan ostoskoria…</p>;

  const totals = cartTotals(cart, discount.code ?? undefined);

  if (totals.lines.length === 0) {
    return (
      <>
        <p>Ostoskorisi on tyhjä.</p>
        <p>
          <Link href="/tuotteet">Selaa tuotteita</Link>
        </p>
      </>
    );
  }

  const remaining = freeShippingRemainingCents(totals);

  return (
    <div className="cart">
      <table className="cart-table">
        <thead>
          <tr>
            <th scope="col">Tuote</th>
            <th scope="col">Hinta</th>
            <th scope="col">Määrä</th>
            <th scope="col">Yhteensä</th>
            <th scope="col">
              <span className="visually-hidden">Toiminnot</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {totals.lines.map(({ product, quantity, lineTotalCents }) => (
            <tr key={product.id}>
              <th scope="row">
                <Link href={`/tuotteet/${product.id}`}>{product.name}</Link>
              </th>
              <td>{formatPrice(product.priceCents)}</td>
              <td>
                <QuantityInput
                  label={`Määrä: ${product.name}`}
                  value={quantity}
                  max={product.stock}
                  onChange={(n) => setQuantity(product.id, n)}
                />
                {quantity >= product.stock && (
                  <span className="muted small">Enintään {product.stock} kpl</span>
                )}
              </td>
              <td>{formatPrice(lineTotalCents)}</td>
              <td>
                <button
                  type="button"
                  className="link-button"
                  aria-label={`Poista ${product.name}`}
                  onClick={() => remove(product.id)}
                >
                  Poista
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <aside className="summary" aria-labelledby="yhteenveto">
        <h2 id="yhteenveto">Yhteenveto</h2>
        <DiscountForm />
        <OrderSummary totals={totals} discountCode={discount.code} showLines={false} />
        {remaining > 0 && (
          <p className="muted small">
            Tilaa vielä {formatPrice(remaining)} edestä, niin toimitus on ilmainen.
          </p>
        )}
        <Link href="/kassa" className="button">
          Siirry kassalle
        </Link>
      </aside>
    </div>
  );
}

function DiscountForm() {
  const discount = useDiscountCode();
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  const applied = discount.code && (
    <p>
      Alennuskoodi <strong>{discount.code}</strong> (-{discountPercent(discount.code)} %){" "}
      <button type="button" className="link-button" onClick={discount.remove}>
        Poista koodi
      </button>
    </p>
  );
  if (applied && !BUG_DISCOUNT_STACKS) return applied;

  return (
    <>
      {applied}
      <form
        className="discount"
        onSubmit={(e) => {
          e.preventDefault();
          if (discount.apply(input)) {
            setInput("");
            setError("");
          } else {
            setError("Alennuskoodi ei kelpaa.");
          }
        }}
      >
        <label>
          Alennuskoodi
          <input
            aria-label="Alennuskoodi"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "alennus-virhe" : undefined}
          />
        </label>
        <button type="submit">Käytä</button>
        {error && (
          <p id="alennus-virhe" role="alert" className="error">
            {error}
          </p>
        )}
      </form>
    </>
  );
}
