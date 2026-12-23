// What the editor changes, as plain functions on plain values.
import { characters, drawingOrder } from "@/engine/characters";
import { sourcesOf } from "@/engine/derive";
import { type Spacing, usualSpacing } from "@/engine/face";
import { guides, isStroke, type Letter, outlineOf, reink } from "@/engine/letter";
import type { Pen } from "@/engine/marks";
import { isDrawable, type Project } from "@/engine/project";
import { starter } from "@/engine/starter";

/** Everything that can be undone. Which letter is on the board is not part of it. */
export type Work = Omit<Project, "current">;

/**
 * What to draw after `current`, in the order in which letters are quickest to draw: first what the text still needs,
 * then the rest of the sheet. Null when everything is there.
 */
export function nextAfter(current: string, letters: Work["letters"], needed: readonly string[]): string | null {
  const open = (character: string) => character !== current && !isDrawn(letters[character]);
  const from = drawingOrder.indexOf(current);
  const round = [...drawingOrder.slice(from + 1), ...drawingOrder.slice(0, from + 1)].filter(open);
  return round.find((character) => needed.includes(character)) ?? needed.find((character) => !drawingOrder.includes(character) && open(character)) ?? round[0] ?? null;
}

/** Fonts that made room for another one, the newest first. The one that is open is not among them. */
export function shelved<Kept extends { readonly work: Work }>(shelf: readonly Kept[], old: Kept): Kept[] {
  return [old, ...shelf.filter(({ work }) => work !== old.work)].slice(0, mostShelved);
}
const mostShelved = 5;

export const isDrawn = (letter: Letter | undefined): letter is Letter => letter !== undefined && letter.some((part) => !isStroke(part) || !part.erase);
/** A letter that an eraser has taken away completely is not a letter any more. */
export const orNothing = (letter: Letter): Letter => (letter.length && !outlineOf(letter) ? [] : letter);
export const drawnCount = (work: Work): number => Object.values(work.letters).filter(isDrawn).length;

/** The 87 characters of the sheet, then the ones that somebody added. */
export function allCharacters(work: Work): readonly string[] {
  const extra = Object.keys(work.letters).filter((character) => !characters.includes(character));
  return extra.length ? [...characters, ...extra.sort((a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0))] : characters;
}

export function withLetter(work: Work, character: string, letter: Letter): Work {
  if (work.letters[character] === letter) return work;
  const { [character]: _before, ...others } = work.letters;
  // An added character stays in the list while it is empty. One of the 87 does not need to.
  return { ...work, letters: letter.length || !characters.includes(character) ? { ...others, [character]: letter } : others };
}

export const withLetters = (work: Work, letters: Readonly<Record<string, Letter>>): Work => ({ ...work, letters: { ...work.letters, ...letters } });

/** Takes an added character off the list again. */
export function without(work: Work, character: string): Work {
  const { [character]: _letter, ...letters } = work.letters;
  const { [character]: _sides, ...sides } = work.spacing.sides;
  return { ...work, letters, spacing: { ...work.spacing, sides } };
}

export const withSpacing = (work: Work, change: Partial<Spacing>): Work => ({ ...work, spacing: { ...work.spacing, ...change } });

export function withSides(work: Work, character: string, sides: readonly [number, number] | null): Work {
  const { [character]: _before, ...others } = work.spacing.sides;
  return withSpacing(work, { sides: sides ? { ...others, [character]: sides } : others });
}

export function withPair(work: Work, pair: string, value: number | null): Work {
  const { [pair]: _before, ...others } = work.spacing.pairs;
  return withSpacing(work, { pairs: value === null ? others : { ...others, [pair]: value } });
}

/** Gives every drawn letter the same pen. */
export const withPen = (work: Work, pen: Partial<Pen>): Work => ({ ...work, letters: Object.fromEntries(Object.entries(work.letters).map(([character, letter]) => [character, reink(letter, pen)])) });

/** The first character whose drawing differs, to show what an undo has done. */
export function changedLetter(before: Work, after: Work): string | null {
  if (before.letters === after.letters) return null;
  const all = new Set([...Object.keys(before.letters), ...Object.keys(after.letters)]);
  const changed = [...all].filter((character) => before.letters[character] !== after.letters[character]);
  // When the whole alphabet has changed there is no single letter to show.
  return changed.length === 1 ? changed[0] : null;
}

/** What is still to be drawn for a text. Where there is no Ä yet that is A, because Ä is made from it. */
export function missingIn(text: string, known: { has: (character: string) => boolean }): string[] {
  const lacking = [...new Set(text)].filter((character) => isDrawable(character) && !known.has(character));
  return [...new Set(lacking.flatMap(sourcesOf))].filter((character) => !known.has(character));
}

/**
 * The text for looking at pairs. Where a character is missing there is a space, so that only true neighbours
 * stand side by side. When no two drawn letters meet in the text, they stand in a row of their own.
 */
export function spacedText(text: string, known: { has: (character: string) => boolean }, drawn: readonly string[]): string {
  const tidy = [...text]
    .map((character) => (character === "\n" || known.has(character) ? character : " "))
    .join("")
    .replace(/ {2,}/g, " ")
    .trim();
  return /\S\S/u.test(tidy) || !drawn.length ? tidy : (drawn.length < 3 ? [...drawn, ...drawn, ...drawn] : drawn).join("");
}

/** A piece of a text that shows a character at work: it begins with the first word that has it. */
export function fromWordWith(text: string, character: string): string {
  const tidy = text.replace(/\s+/g, " ").trim();
  const at = tidy.indexOf(character);
  return at < 0 ? tidy : tidy.slice(tidy.lastIndexOf(" ", at) + 1);
}

/** How high and low a character usually reaches, taken from the house alphabet. */
export function usualHeight(character: string): { bottom: number; top: number } {
  const house = starter();
  const base = character.normalize("NFD")[0];
  const box = outlineOf(house[character] ?? house[base] ?? [])?.box;
  if (box) return { bottom: box.bottom, top: box.top };
  return { bottom: guides.base, top: /\p{Ll}/u.test(character) ? guides.small : guides.capital };
}

export const sampleWork = (name: string, text: string): Work => ({ name, letters: starter(), spacing: usualSpacing, text });
export const ownWork = (name: string, text: string, letters: Readonly<Record<string, Letter>> = {}): Work => ({ name, letters, spacing: usualSpacing, text });
