import type { ReactNode } from "react";
import type { Product } from "@/lib/products.ts";

/**
 * Flat SVG illustrations for the products. Purely decorative: every use is
 * aria-hidden, so the accessibility tree (which agents read) stays unchanged.
 */
const C = {
  ink: "#17304f",
  lake: "#3a6ea5",
  berry: "#c42847",
  moss: "#4f7a55",
  birch: "#e9dcc4",
  wood: "#c79a63",
  sun: "#f2c14e",
  white: "#ffffff",
};

const art: Record<string, ReactNode> = {
  kahvimuki: (
    <g transform="translate(0 10)">
      <path d="M78 38h6a10 10 0 0 1 0 20h-6" fill="none" stroke={C.berry} strokeWidth="6" />
      <rect x="38" y="30" width="42" height="42" rx="6" fill={C.berry} />
      <rect x="38" y="30" width="42" height="8" rx="4" fill={C.ink} opacity=".25" />
      <path d="M50 24c0-5 5-5 5-10M62 24c0-5 5-5 5-10" fill="none" stroke={C.ink} strokeWidth="3" strokeLinecap="round" opacity=".4" />
    </g>
  ),
  teepannu: (
    <>
      <path d="M30 46 18 34" stroke={C.ink} strokeWidth="6" strokeLinecap="round" />
      <ellipse cx="60" cy="52" rx="28" ry="22" fill={C.ink} />
      <rect x="44" y="28" width="32" height="6" rx="3" fill={C.ink} />
      <circle cx="60" cy="24" r="5" fill={C.ink} />
      <path d="M86 44c10 0 12 14 2 18" fill="none" stroke={C.ink} strokeWidth="5" />
      <path d="M40 52h40" stroke={C.berry} strokeWidth="3" opacity=".8" />
    </>
  ),
  leikkuulauta: (
    <>
      <rect x="20" y="30" width="72" height="40" rx="8" fill={C.wood} />
      <circle cx="98" cy="50" r="7" fill="none" stroke={C.wood} strokeWidth="5" />
      <path d="M30 42h40M30 52h52M30 62h30" stroke={C.ink} strokeWidth="1.5" opacity=".18" />
    </>
  ),
  muistikirja: (
    <>
      <rect x="34" y="16" width="52" height="66" rx="4" fill={C.lake} />
      <rect x="34" y="16" width="10" height="66" rx="3" fill={C.ink} opacity=".35" />
      <rect x="76" y="16" width="5" height="72" fill={C.berry} />
      <rect x="52" y="34" width="24" height="12" rx="2" fill={C.white} opacity=".9" />
    </>
  ),
  kuulakarkikyna: (
    <>
      <g transform="rotate(-30 60 45)">
        <rect x="22" y="40" width="70" height="10" rx="5" fill={C.ink} />
        <path d="M92 40l12 5-12 5z" fill={C.birch} />
        <path d="M102 44.2l3 .8-3 .8z" fill={C.lake} />
        <rect x="30" y="34" width="26" height="4" rx="2" fill={C.ink} />
        <rect x="22" y="40" width="10" height="10" rx="4" fill={C.lake} />
      </g>
    </>
  ),
  poytalamppu: (
    <>
      <ellipse cx="56" cy="80" rx="22" ry="5" fill={C.ink} />
      <path d="M56 78 46 48l26-18" fill="none" stroke={C.ink} strokeWidth="5" strokeLinejoin="round" />
      <path d="M64 18l26 14-10 14-26-14z" fill={C.sun} />
      <circle cx="46" cy="48" r="4" fill={C.ink} />
      <circle cx="72" cy="30" r="4" fill={C.ink} />
    </>
  ),
  retkipullo: (
    <>
      <rect x="50" y="10" width="20" height="10" rx="3" fill={C.ink} />
      <path d="M48 24c0-4 24-4 24 0l4 10v44a6 6 0 0 1-6 6H50a6 6 0 0 1-6-6V34z" fill={C.moss} />
      <rect x="44" y="46" width="32" height="18" fill={C.white} opacity=".85" />
      <path d="M52 58l6-8 4 5 3-3 5 6z" fill={C.moss} />
    </>
  ),
  istuinalusta: (
    <>
      <path d="M22 60l14-26h48l14 26z" fill={C.moss} />
      <path d="M22 60h76v6H22z" fill={C.ink} opacity=".7" />
      <path d="M40 42h40M34 51h52" stroke={C.white} strokeWidth="2" opacity=".5" />
    </>
  ),
};

export function ProductArt({ product, className = "art" }: { product: Product; className?: string }) {
  return (
    <div className={`${className} art-${product.category}`} aria-hidden="true">
      <svg viewBox="0 0 120 90" focusable="false">
        {art[product.id] ?? (
          <text x="60" y="58" textAnchor="middle" fontSize="36" fontWeight="800" fill={C.ink}>
            {product.name.charAt(0)}
          </text>
        )}
      </svg>
    </div>
  );
}

/** The ladybug from the logo. */
export function LogoMark() {
  return (
    <svg className="logo-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="9" r="5" fill="currentColor" />
      <ellipse cx="16" cy="19" rx="11" ry="10" fill="#c42847" />
      <path d="M16 9v20" stroke="currentColor" strokeWidth="2" />
      <circle cx="10.5" cy="16" r="2.2" fill="currentColor" />
      <circle cx="21.5" cy="16" r="2.2" fill="currentColor" />
      <circle cx="11" cy="23" r="1.8" fill="currentColor" />
      <circle cx="21" cy="23" r="1.8" fill="currentColor" />
    </svg>
  );
}
