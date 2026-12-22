"use client";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

/** A sheet over the desk. Its contents exist only while it is open. */
export function Modal({ title, className = "", onClose, children }: { title: string; className?: string; onClose: () => void; children: ReactNode }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  // A drag that begins inside and ends outside is no wish to close.
  const outside = useRef(false);
  useEffect(() => {
    const element = dialog.current;
    const from = document.activeElement;
    if (!element?.open) element?.showModal();
    // Reading starts at the title, not at the button that closes.
    head.current?.focus({ preventScroll: true });
    return () => {
      element?.close();
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
    };
  }, []);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog without any help
    <dialog
      ref={dialog}
      className={`modal ${className}`}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        outside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (outside.current && event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <header className="modal-head">
          <h2 ref={head} id={id} tabIndex={-1} className="hand">
            {title}
          </h2>
          <button type="button" className="icon" aria-label="Close" onClick={onClose}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
