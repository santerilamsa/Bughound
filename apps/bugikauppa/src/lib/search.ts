import { BUG_SEARCH_CASE_SENSITIVE } from "../bugs.config.ts";
import { products, type Product } from "./products.ts";

// Server-only: product search (the products page runs it on the server).
// Kept apart from products.ts, which the browser uses too.

export interface ProductQuery {
  search?: string;
  category?: string;
}

export function findProducts({ search = "", category }: ProductQuery = {}): Product[] {
  const lower = (s: string) => (BUG_SEARCH_CASE_SENSITIVE ? s : s.toLocaleLowerCase("fi"));
  const term = lower(search.trim());
  return products.filter(
    (p) =>
      (!category || p.category === category) &&
      (!term || lower(p.name).includes(term) || lower(p.description).includes(term)),
  );
}
