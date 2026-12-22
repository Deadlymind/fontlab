// From a face to files.
import type { Face } from "./face";
import { type FontSource, type FontStyle, fontFile } from "./otf/font";

/** The face as the font writer wants it. */
export function sourceOf(face: Face, family: string, style?: FontStyle, more?: Partial<FontSource>): FontSource {
  return {
    family,
    style,
    glyphs: [...face.glyphs.values()].map(({ character, pieces, advance, group, forms }) => ({ code: character.codePointAt(0) ?? 0, pieces, advance, group, forms })),
    kerns: face.kerns,
    groups: face.groups,
    ...more,
  };
}

/**
 * A font for this page, made again after every stroke. Only the drawn letters bring their other forms along,
 * the accented ones do without: that halves the file and the time it takes.
 */
export function quickType(face: Face, family: string, more?: Partial<FontSource>) {
  const source = sourceOf(face, family, undefined, more);
  const made = new Set([...face.glyphs.values()].filter((glyph) => glyph.made).map(({ character }) => character.codePointAt(0)));
  return fontFile({ ...source, glyphs: source.glyphs.map((glyph) => (made.has(glyph.code) ? { ...glyph, forms: undefined } : glyph)) }, "otf");
}

export const openType = (face: Face, family: string, style?: FontStyle, more?: Partial<FontSource>) => fontFile(sourceOf(face, family, style, more), "otf");
export const trueType = (face: Face, family: string, style?: FontStyle) => fontFile(sourceOf(face, family, style), "ttf");
