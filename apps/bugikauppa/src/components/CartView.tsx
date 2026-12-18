"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { applyDiscountCode } from "@/app/ostoskori/actions.ts";
import { BUG_DISCOUNT_STACKS } from "@/bugs.config.ts";
import { pricedLines } from "@/lib/cart.ts";
import { useCart, useDiscountCode, useHydrated, usePricedCart, type PricedCartState } from "@/lib/cart-store.ts";
import { formatPrice } from "@/lib/products.ts";
import { OrderSummary, PricingStatus } from "./OrderSummary.tsx";
import { QuantityInput } from "./QuantityInput.tsx";

export function CartView() {
  const hydrated = useHydrated();
  const { cart, setQuantity, remove } = useCart();
  const discount = useDiscountCode();
  const pricing = usePricedCart(cart, discount.code);

  // A saved code the server no longer accepts is dropped.
  const rejected = pricing.status === "ready" && discount.code !== null && pricing.priced.discountCode === null;
  const removeCode = discount.remove;
  useEffect(() => {
    if (rejected) removeCode();
  }, [rejected, removeCode]);

  // Until the browser storage is read the cart only looks empty.
  if (!hydrated) return <p className="muted">Ladataan ostoskoria…</p>;

  const lines = pricedLines(cart);

  if (lines.length === 0) {
    return (
      <>
        <p>Ostoskorisi on tyhjä.</p>
        <p>
          <Link href="/tuotteet">Selaa tuotteita</Link>
        </p>
      </>
    );
  }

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
          {lines.map(({ product, quantity, lineTotalCents }) => (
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
        <DiscountForm pricing={pricing} />
        {pricing.status === "ready" ? (
          <>
            <OrderSummary
              totals={pricing.priced.totals}
              discountCode={pricing.priced.discountCode}
              showLines={false}
            />
            {pricing.priced.freeShippingRemainingCents > 0 && (
              <p className="muted small">
                Tilaa vielä {formatPrice(pricing.priced.freeShippingRemainingCents)} edestä, niin toimitus on
                ilmainen.
              </p>
            )}
          </>
        ) : (
          <PricingStatus failed={pricing.status === "failed"} />
        )}
        <Link href="/kassa" className="button">
          Siirry kassalle
        </Link>
      </aside>
    </div>
  );
}

function DiscountForm({ pricing }: { pricing: PricedCartState }) {
  const discount = useDiscountCode();
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  // The percentage comes from the server once it has priced this code.
  const percent =
    pricing.status === "ready" && pricing.priced.discountCode === discount.code
      ? pricing.priced.discountPercent
      : undefined;

  const applied = discount.code && (
    <p>
      Alennuskoodi <strong>{discount.code}</strong>
      {percent !== undefined && ` (-${percent} %)`}{" "}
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
        onSubmit={async (e) => {
          e.preventDefault();
          if (checking) return;
          setChecking(true);
          try {
            const code = await applyDiscountCode(input, discount.current());
            if (code) {
              discount.save(code);
              setInput("");
              setError("");
            } else {
              setError("Alennuskoodi ei kelpaa.");
            }
          } catch {
            setError("Koodin tarkistus epäonnistui. Yritä uudelleen.");
          }
          setChecking(false);
        }}
      >
        <label>
          Alennuskoodi
          <input
            aria-label="Alennuskoodi"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={checking}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "alennus-virhe" : undefined}
          />
        </label>
        <button type="submit" disabled={checking}>
          Käytä
        </button>
        {error && (
          <p id="alennus-virhe" role="alert" className="error">
            {error}
          </p>
        )}
      </form>
    </>
  );
}
