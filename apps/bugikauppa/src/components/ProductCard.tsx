import Link from "next/link";
import { categoryLabels, formatPrice, type Product } from "@/lib/products.ts";
import { ProductArt } from "./ProductArt.tsx";

export function ProductCard({ product }: { product: Product }) {
  return (
    <li className={product.stock === 0 ? "card is-sold-out" : "card"}>
      <ProductArt product={product} />
      <h3>
        <Link href={`/tuotteet/${product.id}`}>{product.name}</Link>
      </h3>
      <p className={`chip chip-${product.category}`}>{categoryLabels[product.category]}</p>
      <p className="price">{formatPrice(product.priceCents)}</p>
      {product.stock === 0 && <p className="sold-out">Loppu varastosta</p>}
    </li>
  );
}

export function ProductGrid({ products }: { products: readonly Product[] }) {
  return (
    <ul className="grid">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </ul>
  );
}
