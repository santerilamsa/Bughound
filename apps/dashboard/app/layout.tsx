import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = { title: "BugHound" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fi">
      <body className="antialiased">
        <nav aria-label="Päävalikko" className="border-b border-border bg-card">
          <ul className="mx-auto flex max-w-7xl gap-6 px-4 py-2 text-sm font-medium md:px-6">
            <li>
              <span className="font-extrabold text-primary">BugHound</span>
            </li>
            <li>
              <a href="/" className="text-primary underline-offset-4 hover:underline">
                Live-ajo
              </a>
            </li>
            <li>
              <a href="/ajot" className="text-primary underline-offset-4 hover:underline">
                Ajot
              </a>
            </li>
          </ul>
        </nav>
        {children}
      </body>
    </html>
  );
}
