import Link from "next/link";
import { ProductGrid } from "@/components/ProductCard.tsx";
import { FREE_SHIPPING_FROM_CENTS } from "@/lib/cart.ts";
import { formatPrice, products } from "@/lib/products.ts";

export default function Home() {
  const featured = products.filter((p) => p.featured);
  return (
    <>
      <section className="hero">
        <h1>Tervetuloa Bugikauppaan</h1>
        <p className="muted">
          Arjen tavaraa keittiöön, toimistoon ja retkelle. Ilmainen toimitus yli{" "}
          {formatPrice(FREE_SHIPPING_FROM_CENTS)} tilauksiin.
        </p>
        <Link href="/tuotteet">Selaa kaikkia tuotteita →</Link>
      </section>
      <section aria-labelledby="nostot">
        <h2 id="nostot">Suosittuja tuotteita</h2>
        <ProductGrid products={featured} />
      </section>
    </>
  );
}
