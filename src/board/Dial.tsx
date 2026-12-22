"use client";
import { type CSSProperties, useId, useState } from "react";

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
};

/** A slider with a number field beside it. Both always show the same value. */
export function Dial({ label, value, min, max, step = 1, onChange, disabled, className = "" }: Props) {
  const id = useId();
  // What stands in the field while somebody types; it only counts once it is a number in range.
  const [typed, setTyped] = useState<string | null>(null);
  const at = `${((value - min) / (max - min)) * 100}%`;
  const commit = (raw: string) => {
    const number = Number(raw);
    setTyped(null);
    if (raw.trim() && Number.isFinite(number)) onChange(Math.min(max, Math.max(min, Math.round(number / step) * step)));
  };
  return (
    <div className={`dial ${className}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} style={{ "--at": at } as CSSProperties} onChange={(event) => onChange(Number(event.currentTarget.value))} />
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={typed ?? String(value)}
        onChange={(event) => {
          const raw = event.currentTarget.value;
          setTyped(raw);
          const number = Number(raw);
          if (raw.trim() && number >= min && number <= max) onChange(number);
        }}
        onBlur={(event) => commit(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit(event.currentTarget.value);
        }}
      />
    </div>
  );
}
