// The big word on the first screen, with a gap where the letter a belongs.
import { castFor, together, usualSpacing } from "@/engine/face";
import { starter } from "@/engine/starter";
import { type Box, pathData } from "@/engine/vector";

/** The part of the drawing board that stands in for the missing letter: a little wider than any a. */
export const slot: Box = { left: 190, bottom: -230, right: 810, top: 760 };
export const slotWidth = slot.right - slot.left;

export type Spelled = {
  readonly letters: readonly { readonly path: string; readonly x: number }[];
  /** Where the gap begins, and how long the whole word is, in font units. */
  readonly gap: number;
  readonly width: number;
};

export function spell(word: string): Spelled {
  const missing = word.toLowerCase().indexOf("a");
  // Only the widths count here, so nothing else has to be measured.
  const face = castFor(word, starter(), { ...usualSpacing, kerning: false, vary: 0 });
  const letters: { path: string; x: number }[] = [];
  let gap = 0;
  let x = 0;
  [...word].forEach((character, at) => {
    if (at === missing) {
      gap = x;
      x += slotWidth;
      return;
    }
    const glyph = face.glyphs.get(character);
    if (!glyph) return;
    // The first letter starts exactly at the margin.
    if (!letters.length && !gap) x -= together(glyph.pieces).box.left;
    letters.push({ path: pathData(together(glyph.pieces).contours), x });
    x += glyph.advance;
  });
  return { letters, gap, width: x };
}

/** Only words with a plain a can have a gap. Everybody can finish the other one. */
export const fitting = (word: string): string => (/^\p{Script=Latin}{2,8}$/u.test(word) && word.toLowerCase().includes("a") ? word : "abc");
