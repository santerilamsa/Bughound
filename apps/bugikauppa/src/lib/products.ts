import { BUG_SEARCH_CASE_SENSITIVE } from "../bugs.config.ts";

export type Category = "keittiö" | "toimisto" | "vapaa-aika";

export interface Product {
  id: string;
  name: string;
  description: string;
  /** Price in cents, to avoid floating point errors. */
  priceCents: number;
  category: Category;
  stock: number;
  featured: boolean;
}

export const categories: readonly Category[] = ["keittiö", "toimisto", "vapaa-aika"];

export const categoryLabels: Readonly<Record<Category, string>> = {
  keittiö: "Keittiö",
  toimisto: "Toimisto",
  "vapaa-aika": "Vapaa-aika",
};

export const products: readonly Product[] = [
  {
    id: "kahvimuki",
    name: "Kahvimuki",
    description: "Kivitavaramuki, 3,5 dl. Kestää astianpesukoneen.",
    priceCents: 1290,
    category: "keittiö",
    stock: 25,
    featured: true,
  },
  {
    id: "teepannu",
    name: "Teepannu",
    description: "Valurautainen teepannu siivilällä, 0,8 l.",
    priceCents: 3490,
    category: "keittiö",
    stock: 8,
    featured: false,
  },
  {
    id: "leikkuulauta",
    name: "Leikkuulauta",
    description: "Koivuinen leikkuulauta, 40 × 25 cm.",
    priceCents: 2450,
    category: "keittiö",
    stock: 12,
    featured: false,
  },
  {
    id: "muistikirja",
    name: "Muistikirja",
    description: "A5-muistikirja, 192 pistesivua.",
    priceCents: 890,
    category: "toimisto",
    stock: 40,
    featured: true,
  },
  {
    id: "kuulakarkikyna",
    name: "Kuulakärkikynä",
    description: "Metallirunkoinen kynä, sininen muste.",
    priceCents: 450,
    category: "toimisto",
    stock: 100,
    featured: false,
  },
  {
    id: "poytalamppu",
    name: "Pöytälamppu",
    description: "Himmennettävä LED-pöytälamppu.",
    priceCents: 5900,
    category: "toimisto",
    stock: 3,
    featured: true,
  },
  {
    id: "retkipullo",
    name: "Retkipullo",
    description: "Teräksinen juomapullo, 0,75 l. Pitää juoman kylmänä 24 h.",
    priceCents: 2990,
    category: "vapaa-aika",
    stock: 15,
    featured: false,
  },
  {
    id: "istuinalusta",
    name: "Istuinalusta",
    description: "Kevyt retki-istuinalusta.",
    priceCents: 1590,
    category: "vapaa-aika",
    stock: 0,
    featured: false,
  },
];

export function getProduct(id: string): Product | undefined {
  return products.find((p) => p.id === id);
}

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

/** Formats cents as euros, e.g. 1290 -> "12,90 €". */
export function formatPrice(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const euros = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, "0");
  return `${sign}${euros},${rest} €`;
}
