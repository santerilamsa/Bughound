"use client";

import { useState } from "react";

type Props = {
  label: string;
  value: number;
  max: number;
  onChange: (quantity: number) => void;
};

/**
 * Number field that lets the user clear it while typing: every whole number
 * typed goes to the cart, whose rules (on the server) decide what is allowed.
 * On blur the field shows the cart's quantity again.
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
        if (e.target.value !== "" && Number.isInteger(n)) onChange(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
