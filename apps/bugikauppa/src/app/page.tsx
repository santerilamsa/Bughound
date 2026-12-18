import Link from "next/link";
import { ProductArt } from "@/components/ProductArt.tsx";
import { ProductGrid } from "@/components/ProductCard.tsx";
import { Promo } from "@/components/Promo.tsx";
import { FREE_SHIPPING_FROM_CENTS } from "@/lib/pricing.ts";
import { formatPrice, products } from "@/lib/products.ts";

export default function Home() {
  const featured = products.filter((p) => p.featured);
  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <h1>Tervetuloa Bugikauppaan</h1>
          <p>
            Arjen tavaraa keittiöön, toimistoon ja retkelle. Ilmainen toimitus yli{" "}
            {formatPrice(FREE_SHIPPING_FROM_CENTS)} tilauksiin.
          </p>
          <Promo />
          <Link href="/tuotteet" className="button">
            Selaa kaikkia tuotteita
          </Link>
        </div>
        {/* Decorative shelf with the featured products; the real list is below. */}
        <div className="shelf" aria-hidden="true">
          {featured.map((p) => (
            <ProductArt key={p.id} product={p} className="shelf-item" />
          ))}
        </div>
      </section>
      <section aria-labelledby="nostot">
        <h2 id="nostot">Suosittuja tuotteita</h2>
        <ProductGrid products={featured} />
      </section>
    </>
  );
}
