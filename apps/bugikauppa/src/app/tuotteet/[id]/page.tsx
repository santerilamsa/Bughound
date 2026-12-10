import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/AddToCart.tsx";
import { ProductArt } from "@/components/ProductArt.tsx";
import { categoryLabels, formatPrice, getProduct, products } from "@/lib/products.ts";

type Props = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return products.map((p) => ({ id: p.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = getProduct((await params).id);
  return { title: product?.name ?? "Tuotetta ei löytynyt" };
}

export default async function ProductPage({ params }: Props) {
  const product = getProduct((await params).id);
  if (!product) notFound();

  return (
    <>
      <p className="back">
        <Link href="/tuotteet">← Takaisin tuotteisiin</Link>
      </p>
      <article className="product">
        <ProductArt product={product} className="art art-large" />
        <div className="product-info">
          <p className={`chip chip-${product.category}`}>{categoryLabels[product.category]}</p>
          <h1>{product.name}</h1>
          <p className="price">{formatPrice(product.priceCents)}</p>
          <p>{product.description}</p>
          {product.stock > 0 && <p className="muted">Varastossa {product.stock} kpl</p>}
          <AddToCart product={product} />
        </div>
      </article>
    </>
  );
}
