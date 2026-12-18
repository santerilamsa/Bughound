import { discountPercent, PROMO_CODE } from "@/lib/pricing.ts";

// A server component: the code is sent as page content, not as JavaScript.

/** The shop's current offer, as shown on the home and cart pages. */
export function Promo() {
  return (
    <aside className="promo" aria-label="Tarjous">
      <p>
        Käytä koodia <strong>{PROMO_CODE}</strong> – saat {discountPercent(PROMO_CODE)} % alennuksen.
      </p>
    </aside>
  );
}
