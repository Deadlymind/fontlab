// Puts a font together: every drawn letter, what can be derived from it, the
// space around each and the corrections between pairs.
import type { Made, Piece } from "./derive";
import { derived } from "./derive";
import { type Letter, type Outline, outlineOf } from "./letter";
import { bearingsOf, kernOf, type Profile, profileOf, type Zone } from "./spacing";
import { boxOf, type Contour, mapContour } from "./vector";

export type Spacing = {
  /** Look at the shapes for the space around a letter. Otherwise every letter gets the same margins. */
  readonly even: boolean;
  /** White between two upright lines, in font units. */
  readonly space: number;
  /** Width of the space character. */
  readonly word: number;
  /** Correct pairs such as T and o. */
  readonly kerning: boolean;
  /** Space left and right of single letters, set by hand. */
  readonly sides: Readonly<Record<string, readonly [number, number]>>;
  /** Corrections of single pairs, set by hand. The key is both characters. */
  readonly pairs: Readonly<Record<string, number>>;
};
export const usualSpacing: Spacing = { even: true, space: 92, word: 240, kerning: true, sides: {}, pairs: {} };

export type Glyph = {
  readonly character: string;
  /** Parts of the glyph, placed. Several glyphs can share an outline. */
  readonly pieces: readonly Piece[];
  readonly advance: number;
  /** Not drawn but made from something drawn. */
  readonly made: boolean;
  /** Letters of the same group are kerned alike. 0 is never kerned. */
  readonly group: number;
};
export type Face = {
  readonly glyphs: ReadonlyMap<string, Glyph>;
  /** One value for every two groups: first group × number of groups + second group. */
  readonly kerns: Int16Array;
  readonly groups: number;
  /** For the next face, which mostly looks the same. */
  readonly known: { readonly space: number; readonly index: ReadonlyMap<Profile, number>; readonly automatic: Int16Array; readonly made: ReadonlyMap<string, Made> };
};

export function zoneOf(character: string): Zone {
  if (/\p{Ll}/u.test(character)) return "small";
  return /[\p{Lu}\p{Nd}&@#$%!?()[\]/{}|\\€£¥]/u.test(character) ? "large" : "own";
}

/** A letter's own space on both sides, without what was set by hand. */
export function automaticSides(outline: Outline, zone: Zone, spacing: Spacing): readonly [number, number] {
  return spacing.even ? bearingsOf(profileOf(outline), zone, spacing.space) : [spacing.space / 2, spacing.space / 2];
}

/** Signs that stand alone. Pairs with them are not worth a correction. */
const quiet = /[©®™°¹²³¼½¾±×÷−·•|^{}\\´`]/u;
/** A kerning table reaches this far. Nobody draws that many shapes, but a file could hold them. */
const mostGroups = 168;

const merged = new WeakMap<readonly Piece[], Outline>();
/** All pieces as one outline. */
export function together(pieces: readonly Piece[]): Outline {
  if (pieces.length === 1 && !pieces[0].dx && !pieces[0].dy) return pieces[0].outline;
  let outline = merged.get(pieces);
  if (!outline) {
    const contours = pieces.flatMap((piece) => piece.outline.contours.map((contour): Contour => mapContour(contour, (x, y) => [x + piece.dx, y + piece.dy])));
    outline = { contours, box: boxOf(contours) ?? { left: 0, bottom: 0, right: 0, top: 0 } };
    merged.set(pieces, outline);
  }
  return outline;
}

/**
 * Casts a font. A generator, so that a page can do the work in small slices:
 * it stops after every letter. `before` is the face from before the last
 * change; what has not changed is taken from it. `complete: false` leaves out
 * accents and everything else that nobody drew, for setting a few known words.
 */
export function* casting(letters: Readonly<Record<string, Letter>>, spacing: Spacing, weight = 1, before?: Face, complete = true): Generator<void, Face> {
  const glyphs = new Map<string, Glyph>();
  const profiles: Profile[] = [];
  const names: string[] = [""];
  const groupOf = new Map<string, number>();
  const add = (character: string, { pieces, like }: Made, made: boolean) => {
    const whole = together(like ? [pieces[0]] : pieces);
    const zone = zoneOf(character);
    const [autoLeft, autoRight] = automaticSides(whole, zone, spacing);
    const byHand = spacing.sides[character] ?? (like ? spacing.sides[like] : undefined);
    const [left, right] = byHand ?? [autoLeft, autoRight];
    let group = like ? groupOf.get(like) : quiet.test(character) || profiles.length >= mostGroups ? 0 : undefined;
    if (group === undefined) {
      profiles.push(profileOf(whole));
      names.push(character);
      group = profiles.length;
      groupOf.set(character, group);
    }
    const shift = Math.round(left - whole.box.left);
    glyphs.set(character, {
      character,
      pieces: shift ? pieces.map((piece) => ({ ...piece, dx: piece.dx + shift })) : pieces,
      advance: Math.max(1, Math.round(whole.box.right - whole.box.left + left + right)),
      made,
      group,
    });
  };

  for (const [character, letter] of Object.entries(letters)) {
    const outline = outlineOf(letter, weight);
    if (outline) add(character, { pieces: [{ outline, dx: 0, dy: 0 }] }, false);
    yield;
  }
  const allMade = new Map<string, Made>();
  if (glyphs.size && complete) {
    let count = 0;
    for (const [character, fresh] of derived(letters, weight)) {
      const old = before?.known.made.get(character);
      const made = old && alike(old, fresh) ? old : fresh;
      allMade.set(character, made);
      add(character, made, true);
      count += 1;
      if (count % 8 === 0) yield;
    }
  }
  glyphs.set(" ", { character: " ", pieces: [], advance: spacing.word, made: true, group: 0 });
  glyphs.set("\u00A0", { character: "\u00A0", pieces: [], advance: spacing.word, made: true, group: 0 });
  glyphs.set("\u202F", { character: "\u202F", pieces: [], advance: Math.round(spacing.word / 2), made: true, group: 0 });

  // Pairs. Compared with the space that the shapes ask for, so that space set by hand stays as it was set.
  const groups = profiles.length + 1;
  const automatic = new Int16Array(groups * groups);
  const old = before && before.known.space === spacing.space && before.known.automatic.length ? before.known : null;
  if (spacing.kerning) {
    const sides = profiles.map((profile, at) => bearingsOf(profile, zoneOf(names[at + 1]), spacing.space));
    const earlier = profiles.map((profile) => old?.index.get(profile) ?? 0);
    const oldGroups = before?.groups ?? 0;
    for (let first = 1; first < groups; first += 1) {
      for (let second = 1; second < groups; second += 1) {
        const [a, b] = [earlier[first - 1], earlier[second - 1]];
        automatic[first * groups + second] = old && a && b ? old.automatic[a * oldGroups + b] : kernOf(profiles[first - 1], profiles[second - 1], spacing.space, sides[first - 1][1] + sides[second - 1][0]);
      }
      if (first % 6 === 0) yield;
    }
  }
  const kerns = automatic.slice();
  for (const [pair, value] of Object.entries(spacing.pairs)) {
    const [first, second] = pair;
    const a = groupOf.get(first);
    const b = groupOf.get(second);
    if (a && b) kerns[a * groups + b] = value;
  }
  return { glyphs, kerns, groups, known: { space: spacing.space, index: spacing.kerning ? new Map(profiles.map((profile, at) => [profile, at + 1])) : new Map(), automatic: spacing.kerning ? automatic : new Int16Array(0), made: allMade } };
}

/** Made of the same outlines in the same places. */
const alike = (a: Made, b: Made) => a.like === b.like && a.pieces.length === b.pieces.length && a.pieces.every(({ outline, dx, dy }, at) => outline === b.pieces[at].outline && dx === b.pieces[at].dx && dy === b.pieces[at].dy);

/** Runs work that comes in slices to its end. */
export function finish<Result>(work: Generator<unknown, Result>): Result {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

export const cast = (letters: Readonly<Record<string, Letter>>, spacing: Spacing = usualSpacing, weight = 1, before?: Face): Face => finish(casting(letters, spacing, weight, before));

/** Only the letters that a text needs, without anything made from them. */
export function castFor(text: string, letters: Readonly<Record<string, Letter>>, spacing: Spacing = usualSpacing, weight = 1): Face {
  return finish(casting(onlyFor(text, letters), spacing, weight, undefined, !/^[\x20-\x7E]*$/.test(text)));
}

/** The drawn letters behind a text: é needs e. */
export function onlyFor(text: string, letters: Readonly<Record<string, Letter>>): Record<string, Letter> {
  const wanted = new Set([...text, ...text.normalize("NFD")]);
  return Object.fromEntries(Object.entries(letters).filter(([character]) => wanted.has(character)));
}

export function kernBetween(face: Face, first: string, second: string): number {
  const a = face.glyphs.get(first)?.group;
  const b = face.glyphs.get(second)?.group;
  return a && b ? face.kerns[a * face.groups + b] : 0;
}

/** The drawn letter that a glyph shares its kerning with: e for é. Null for signs that stand alone. */
export function leaderOf(face: Face, character: string): string | null {
  const group = face.glyphs.get(character)?.group;
  if (!group) return null;
  for (const glyph of face.glyphs.values()) if (glyph.group === group) return glyph.character;
  return null;
}
/** The name under which a correction between two characters is kept, or null when there cannot be one. */
export function pairOf(face: Face, first: string, second: string): string | null {
  const a = leaderOf(face, first);
  const b = leaderOf(face, second);
  return a && b ? a + b : null;
}

export type Placed = { readonly glyph: Glyph; readonly x: number; readonly kern: number; readonly index: number };
/** Sets a line of text. Characters the font does not have are left out. */
export function setLine(face: Face, text: string): { glyphs: Placed[]; width: number } {
  const out: Placed[] = [];
  let x = 0;
  let before = "";
  let index = 0;
  for (const character of text) {
    const glyph = face.glyphs.get(character);
    if (glyph) {
      const kern = before ? kernBetween(face, before, character) : 0;
      x += kern;
      out.push({ glyph, x, kern, index });
      x += glyph.advance;
    }
    before = glyph ? character : "";
    index += 1;
  }
  return { glyphs: out, width: x };
}
