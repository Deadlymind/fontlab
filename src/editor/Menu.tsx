"use client";
import { type ReactNode, useId, useRef } from "react";

type Props = {
  /** What the button shows. */
  button: ReactNode;
  /** Name for screen readers when the button shows only an icon. */
  label?: string;
  className?: string;
  children: ReactNode;
};

/** A button that opens a small sheet of paper below it, or above it where there is no room. */
export function Menu({ button, label, className = "plain", children }: Props) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const place = () => {
    const box = opener.current?.getBoundingClientRect();
    const paper = sheet.current;
    if (!box || !paper) return;
    const { offsetWidth: width, offsetHeight: height } = paper;
    const below = box.bottom + 6 + height <= window.innerHeight || box.top < height;
    const near = document.documentElement.dir === "rtl" ? box.left : box.right - width;
    paper.style.top = `${Math.max(8, below ? Math.min(box.bottom + 6, window.innerHeight - height - 8) : box.top - 6 - height)}px`;
    paper.style.left = `${Math.min(Math.max(8, near), window.innerWidth - width - 8)}px`;
  };
  return (
    <>
      <button ref={opener} type="button" className={className} aria-label={label} title={label} popoverTarget={id}>
        {button}
      </button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: clicks only bubble up here from the buttons inside */}
      <div
        ref={sheet}
        id={id}
        popover="auto"
        className="menu"
        onToggle={(event) => (event.newState === "open" ? place() : undefined)}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("[data-close]")) sheet.current?.hidePopover();
        }}
      >
        {children}
      </div>
    </>
  );
}

type RowProps = { icon?: ReactNode; title: ReactNode; note?: ReactNode; className?: string; onClick: () => void; disabled?: boolean };
export function MenuRow({ icon, title, note, className = "", onClick, disabled }: RowProps) {
  return (
    <button type="button" className={`menu-row ${className}`} data-close="" onClick={onClick} disabled={disabled}>
      {icon}
      <span>
        <strong>{title}</strong>
        {note ? <small>{note}</small> : null}
      </span>
    </button>
  );
}
