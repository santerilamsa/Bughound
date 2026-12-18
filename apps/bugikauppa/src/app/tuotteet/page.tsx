import type { Metadata } from "next";
import { ProductGrid } from "@/components/ProductCard.tsx";
import { categories, categoryLabels } from "@/lib/products.ts";
import { findProducts } from "@/lib/search.ts";

export const metadata: Metadata = { title: "Tuotteet" };

type Props = { searchParams: Promise<{ haku?: string | string[]; kategoria?: string | string[] }> };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ProductsPage({ searchParams }: Props) {
  const params = await searchParams;
  const search = first(params.haku);
  const category = first(params.kategoria);
  const results = findProducts({ search, category: category || undefined });

  return (
    <>
      <h1>Tuotteet</h1>
      {/* A plain GET form: works without JavaScript and keeps the filters in the URL. */}
      <form className="filters" role="search" action="/tuotteet">
        <label>
          Hae tuotteita
          <input type="search" name="haku" aria-label="Hae tuotteita" defaultValue={search} />
        </label>
        <label>
          Kategoria
          <select name="kategoria" aria-label="Kategoria" defaultValue={category}>
            <option value="">Kaikki</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabels[c]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Hae</button>
      </form>
      <p className="muted" aria-live="polite">
        {results.length === 0
          ? "Ei hakua vastaavia tuotteita."
          : `${results.length} ${results.length === 1 ? "tuote" : "tuotetta"}`}
      </p>
      <ProductGrid products={results} />
    </>
  );
}
