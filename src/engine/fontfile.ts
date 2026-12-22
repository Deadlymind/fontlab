// From a face to files.
import type { Face } from "./face";
import { type FontSource, type FontStyle, fontFile } from "./otf/font";

/** The face as the font writer wants it. */
export function sourceOf(face: Face, family: string, style?: FontStyle, more?: Partial<FontSource>): FontSource {
  return {
    family,
    style,
    glyphs: [...face.glyphs.values()].map(({ character, pieces, advance, group }) => ({ code: character.codePointAt(0) ?? 0, pieces, advance, group })),
    kerns: face.kerns,
    groups: face.groups,
    ...more,
  };
}

export const openType = (face: Face, family: string, style?: FontStyle, more?: Partial<FontSource>) => fontFile(sourceOf(face, family, style, more), "otf");
export const trueType = (face: Face, family: string, style?: FontStyle) => fontFile(sourceOf(face, family, style), "ttf");
