"use client";
import { type CSSProperties, useId, useState } from "react";

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
};

/** What somebody typed as a whole number, or null while it is none. */
function wholeOf(raw: string): number | null {
  const number = Math.round(Number(raw));
  return raw.trim() && Number.isFinite(number) ? number : null;
}

/** A slider with a number field beside it. Both always show the same value. */
export function Dial({ label, value, min, max, onChange, disabled, className = "" }: Props) {
  const id = useId();
  // What stands in the field while somebody types; it only counts once it is a number in range.
  const [typed, setTyped] = useState<string | null>(null);
  const at = `${((value - min) / (max - min)) * 100}%`;
  const commit = (raw: string) => {
    const number = wholeOf(raw);
    setTyped(null);
    if (number !== null) onChange(Math.min(max, Math.max(min, number)));
  };
  return (
    <div className={`dial ${className}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min={min} max={max} value={value} disabled={disabled} style={{ "--at": at } as CSSProperties} onChange={(event) => onChange(Number(event.currentTarget.value))} />
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={max}
        disabled={disabled}
        value={typed ?? String(value)}
        onChange={(event) => {
          const raw = event.currentTarget.value;
          setTyped(raw);
          const number = wholeOf(raw);
          if (number !== null && number >= min && number <= max) onChange(number);
        }}
        onBlur={(event) => commit(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit(event.currentTarget.value);
        }}
      />
    </div>
  );
}
