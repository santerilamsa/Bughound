import type { Metadata } from "next";
import { CheckoutView } from "@/components/CheckoutView.tsx";

export const metadata: Metadata = { title: "Kassa" };

export default function CheckoutPage() {
  return (
    <>
      <h1>Kassa</h1>
      <CheckoutView />
    </>
  );
}
