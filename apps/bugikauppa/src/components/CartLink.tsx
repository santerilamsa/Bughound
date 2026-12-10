"use client";

import Link from "next/link";
import { itemCount } from "@/lib/cart.ts";
import { useCart } from "@/lib/cart-store.ts";

export function CartLink() {
  const count = itemCount(useCart().cart);
  return (
    <Link href="/ostoskori" className="cart-link" aria-label={`Ostoskori, ${count} ${count === 1 ? "tuote" : "tuotetta"}`}>
      Ostoskori <span className="badge">{count}</span>
    </Link>
  );
}
