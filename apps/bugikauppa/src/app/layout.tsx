import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CartLink } from "@/components/CartLink.tsx";
import { LogoMark } from "@/components/ProductArt.tsx";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Bugikauppa", template: "%s – Bugikauppa" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fi">
      <body>
        <header className="site-header">
          <div className="bar">
            <Link href="/" className="logo">
              <LogoMark />
              Bugikauppa
            </Link>
            <nav aria-label="Päävalikko">
              <Link href="/tuotteet">Tuotteet</Link>
              <CartLink />
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <div className="bar">
            <p>Bugikauppa on demokauppa. Tilauksia ei toimiteta eikä veloiteta.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
