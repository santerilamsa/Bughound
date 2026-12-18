"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { submitOrder } from "@/app/kassa/actions.ts";
import { pricedLines } from "@/lib/cart.ts";
import { useCart, useDiscountCode, useHydrated, usePricedCart } from "@/lib/cart-store.ts";
import {
  emptyCheckoutForm,
  validateCheckout,
  type CheckoutErrors,
  type CheckoutField,
  type CheckoutForm,
} from "@/lib/checkout.ts";
import { OrderSummary, PricingStatus } from "./OrderSummary.tsx";

const fieldOrder: CheckoutField[] = ["name", "email", "phone", "address", "postalCode", "city", "acceptTerms"];

export function CheckoutView() {
  const hydrated = useHydrated();
  const { cart, clear } = useCart();
  const discount = useDiscountCode();
  const pricing = usePricedCart(cart, discount.code);
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);

  const [form, setForm] = useState<CheckoutForm>(emptyCheckoutForm);
  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  if (!hydrated) return <p className="muted">Ladataan ostoskoria…</p>;

  if (pricedLines(cart).length === 0) {
    return (
      <>
        <p>Ostoskorisi on tyhjä, joten tilattavaa ei ole.</p>
        <p>
          <Link href="/tuotteet">Selaa tuotteita</Link>
        </p>
      </>
    );
  }

  const update = <K extends CheckoutField>(field: K, value: CheckoutForm[K]) =>
    setForm((f) => ({ ...f, [field]: value }));

  function showErrors(next: CheckoutErrors, text: string) {
    setErrors(next);
    setMessage(text);
    const first = fieldOrder.find((f) => next[f]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    const clientErrors = validateCheckout(form);
    if (Object.keys(clientErrors).length > 0) {
      showErrors(clientErrors, "Tarkista lomakkeen tiedot.");
      return;
    }
    setSending(true);
    setMessage("");
    try {
      const result = await submitOrder(form, JSON.stringify(cart), discount.code);
      if (result.ok) {
        clear();
        discount.remove();
        router.push(`/kassa/valmis?tilaus=${encodeURIComponent(result.orderId)}`);
        return;
      }
      showErrors(result.errors, result.message);
    } catch {
      setMessage("Tilauksen lähetys epäonnistui. Yritä uudelleen.");
    }
    setSending(false);
  }

  const field = (name: Exclude<CheckoutField, "acceptTerms">, label: string, input: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => (
    <Field label={label} error={errors[name]} id={name}>
      <input
        id={name}
        name={name}
        value={form[name]}
        onChange={(e) => update(name, e.target.value)}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `${name}-virhe` : undefined}
        {...input}
      />
    </Field>
  );

  return (
    <div className="checkout">
      <form ref={formRef} onSubmit={onSubmit} noValidate aria-labelledby="toimitustiedot">
        <h2 id="toimitustiedot">Toimitustiedot</h2>
        {message && (
          <p role="alert" className="error-summary">
            {message}
          </p>
        )}
        {field("name", "Nimi", { autoComplete: "name" })}
        {field("email", "Sähköposti", { type: "email", autoComplete: "email" })}
        {field("phone", "Puhelin (vapaaehtoinen)", { type: "tel", autoComplete: "tel" })}
        {field("address", "Katuosoite", { autoComplete: "street-address" })}
        <div className="row">
          {field("postalCode", "Postinumero", { inputMode: "numeric", autoComplete: "postal-code", maxLength: 5 })}
          {field("city", "Postitoimipaikka", { autoComplete: "address-level2" })}
        </div>

        <p className="muted">Maksutapa: lasku (14 päivää). Tämä on demokauppa, eikä tilauksesta veloiteta.</p>

        <div className="field">
          <label className="checkbox">
            <input
              type="checkbox"
              name="acceptTerms"
              aria-label="Hyväksyn toimitusehdot"
              checked={form.acceptTerms}
              onChange={(e) => update("acceptTerms", e.target.checked)}
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={errors.acceptTerms ? "acceptTerms-virhe" : undefined}
            />
            Hyväksyn toimitusehdot
          </label>
          {errors.acceptTerms && (
            <p id="acceptTerms-virhe" className="error">
              {errors.acceptTerms}
            </p>
          )}
        </div>

        <button type="submit" disabled={sending}>
          {sending ? "Lähetetään…" : "Vahvista tilaus"}
        </button>
      </form>

      <aside className="summary" aria-labelledby="tilauksesi">
        <h2 id="tilauksesi">Tilauksesi</h2>
        {pricing.status === "ready" ? (
          <OrderSummary totals={pricing.priced.totals} discountCode={pricing.priced.discountCode} />
        ) : (
          <PricingStatus failed={pricing.status === "failed"} />
        )}
        <p>
          <Link href="/ostoskori">Muokkaa ostoskoria</Link>
        </p>
      </aside>
    </div>
  );
}

function Field({ label, error, id, children }: { label: string; error?: string; id: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && (
        <p id={`${id}-virhe`} className="error">
          {error}
        </p>
      )}
    </div>
  );
}
