"use client";
import type { MouseEvent } from "react";
import { characters } from "@/engine/characters";
import { plural } from "@/i18n";
import { openWith } from "@/site/handover";
import { useLocale } from "@/use-locale";
import { useHands } from "./Hands";

/** Characters that the font gets for free, as many as fit on two lines. */
const made = "éüñçßæøåžłőäêîóùÿ€½©¿“”«»×÷°";

export function Closing() {
  useLocale();
  const { mine, drawn } = useHands();
  const left = characters.length - (drawn ? 1 : 0);
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!drawn || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    void openWith({ letters: { a: mine } }, event.currentTarget.href);
  };
  return (
    <section className="closing">
      <h2 className="hand" translate="no">
        {plural(left, "{count} character to go", "{count} characters to go")}
      </h2>
      <div>
        <p className="hand closing-made" lang="en" translate="no">
          {made}
        </p>
        <p className="lead">Accents, quotes, fractions and the euro sign are made from what you draw. The download is an ordinary font file: install it, put it on a website, or send it to someone.</p>
        {/* biome-ignore lint/a11y/useValidAnchor: an ordinary link that also takes the letter along */}
        <a className="btn btn-main btn-large" href="/editor/#own" onClick={open}>
          Draw the whole alphabet
        </a>
      </div>
    </section>
  );
}
