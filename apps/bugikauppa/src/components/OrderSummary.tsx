import type { CartTotals } from "@/lib/pricing.ts";
import { formatPrice } from "@/lib/products.ts";

/** Order lines and totals; used on the checkout and confirmation pages. */
type Props = { totals: CartTotals; discountCode: string | null; showLines?: boolean };

export function OrderSummary({ totals, discountCode, showLines = true }: Props) {
  return (
    <>
      {showLines && (
      <ul className="order-lines">
        {totals.lines.map(({ product, quantity, lineTotalCents }) => (
          <li key={product.id}>
            <span>
              {product.name} × {quantity}
            </span>
            <span>{formatPrice(lineTotalCents)}</span>
          </li>
        ))}
      </ul>
      )}
      <dl className="totals">
        <dt>Välisumma</dt>
        <dd>{formatPrice(totals.subtotalCents)}</dd>
        {totals.discountCents > 0 && (
          <>
            <dt>Alennus ({discountCode})</dt>
            <dd>-{formatPrice(totals.discountCents)}</dd>
          </>
        )}
        <dt>Toimitus</dt>
        <dd>{totals.shippingCents === 0 ? "Ilmainen" : formatPrice(totals.shippingCents)}</dd>
        <dt className="total">Yhteensä</dt>
        <dd className="total">{formatPrice(totals.totalCents)}</dd>
      </dl>
    </>
  );
}

/** Shown in place of the totals while the server prices the cart, or if that fails. */
export function PricingStatus({ failed }: { failed: boolean }) {
  return failed ? (
    <p role="alert" className="error">
      Summan laskeminen epäonnistui. Lataa sivu uudelleen.
    </p>
  ) : (
    <p role="status" className="muted">
      Lasketaan summaa…
    </p>
  );
}
