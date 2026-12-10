import type { Metadata } from "next";
import { CartView } from "@/components/CartView.tsx";

export const metadata: Metadata = { title: "Ostoskori" };

export default function CartPage() {
  return (
    <>
      <h1>Ostoskori</h1>
      <CartView />
    </>
  );
}
