"use client";
// The three forms of every letter at work. The colours show which one stands where.
import { useDeferredValue, useMemo, useState } from "react";
import { Dial } from "@/board/Dial";
import { castFor, type Placed, setLine, together, usualSpacing } from "@/engine/face";
import { limits } from "@/engine/project";
import { pathData } from "@/engine/vector";
import { sample } from "@/hand/covers";
import { gap } from "@/hand/gap";
import { useLocale } from "@/use-locale";
import { useHands } from "./Hands";

type Word = { word: string; width: number; letters: { x: number; path: string; turn: number }[] };

/** Cuts a line at its spaces. The turns go on from word to word, so the whole line is set at once. */
function wordsOf(line: readonly Placed[]): Word[] {
  const words: Placed[][] = [[]];
  for (const placed of line) {
    if (placed.glyph.character === " ") words.push([]);
    else words[words.length - 1].push(placed);
  }
  return words.filter((word) => word.length).map((word) => {
    const [from, last] = [word[0].x, word[word.length - 1]];
    return {
      word: word.map(({ glyph }) => glyph.character).join(""),
      width: last.x + last.form.advance - from,
      letters: word.map(({ glyph, form, x }) => ({ x: x - from, path: pathData(together(form.pieces).contours), turn: form === glyph ? 0 : 1 + (glyph.forms?.indexOf(form) ?? 0) })),
    };
  });
}

export function Turns() {
  useLocale();
  const { letters } = useHands();
  const [vary, setVary] = useState<number>(usualSpacing.vary);
  const wanted = useDeferredValue(vary);
  const phrase = sample("Three bookkeepers at a bazaar");
  const words = useMemo(() => wordsOf(setLine(castFor(phrase, { a: gap, ...letters }, { ...usualSpacing, vary: wanted }), phrase, true).glyphs), [phrase, letters, wanted]);
  return (
    <section className="turns">
      <div className="turns-words" translate="no" data-user-content="">
        {words.map(({ word, width, letters: shapes }, at) => (
          <svg key={`${at} ${word}`} viewBox={`0 -790 ${Math.max(1, width)} 1080`} style={{ width: `${width / 1000}em` }} role="img" aria-label={word}>
            {shapes.map(({ x, path, turn }, index) => (
              <path key={index} className={`turns-${turn}`} d={path} transform={`translate(${x} 0)`} />
            ))}
          </svg>
        ))}
      </div>
      <div className="turns-text">
        <h2 className="hand">No two letters quite alike</h2>
        <div>
          <p>A hand never writes a letter the same way twice. So FontLab makes two more forms of every letter, and the three take turns as you type. The colours show which one stands where.</p>
          <Dial label="Variation" value={vary} min={limits.vary[0]} max={limits.vary[1]} onChange={setVary} />
        </div>
      </div>
    </section>
  );
}
