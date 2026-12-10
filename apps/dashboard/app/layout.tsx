import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "BugHound Dashboard" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fi">
      <body>{children}</body>
    </html>
  );
}
