import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CartLink } from "@/components/CartLink.tsx";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Bugikauppa", template: "%s – Bugikauppa" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fi">
      <body>
        <header className="site-header">
          <Link href="/" className="logo">
            Bugikauppa
          </Link>
          <nav aria-label="Päävalikko">
            <Link href="/tuotteet">Tuotteet</Link>
            <CartLink />
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
