"use client";

import { useState } from "react";
import { BUG_NEGATIVE_QUANTITY } from "@/bugs.config.ts";

type Props = {
  label: string;
  value: number;
  max: number;
  onChange: (quantity: number) => void;
};

/**
 * Number field that lets the user clear it while typing: the cart only
 * changes when the field holds a whole number of at least 1. On blur an
 * invalid draft goes back to the current quantity.
 */
export function QuantityInput({ label, value, max, onChange }: Props) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <input
      type="number"
      aria-label={label}
      min={1}
      max={max}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isInteger(n) && (BUG_NEGATIVE_QUANTITY || n >= 1)) onChange(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
