import { Font, Glyph, Path } from "opentype.js";
import { example } from "./sample";
import {
  outlines, metrics, baseline, defaultWordSpace, units, FontExportError,
  type Bearings, type SetOfLetters,
} from "./letters";

export function cleanName(raw: string) {
  return (
    raw
      .replace(/[^a-zA-Z0-9 -]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 32) || example("Hand Lettered").spelling
  );
}
export function compile(
  name: string,
  letters: SetOfLetters,
  space: number,
  smooth: boolean,
  bearings: Bearings = {},
  wordSpace = defaultWordSpace,
) {
  const glyphs = [
    new Glyph({ name: ".notdef", advanceWidth: 600, path: new Path() }),
    new Glyph({
      name: "space",
      unicode: 32,
      advanceWidth: wordSpace,
      path: new Path(),
    }),
  ];
  for (const [ch, ink] of Object.entries(letters)) {
    if (!ink.some(Boolean)) continue;
    const path = new Path(),
      { origin, advance } = metrics(ink, space, bearings[ch]);
    const outline = outlines(ink, smooth);
    if (
      outline.length > 240 ||
      outline.reduce((n, p) => n + p.length, 0) > 4400
    )
      throw new FontExportError(ch);
    for (const loop of outline) {
      loop.forEach(([x, y], i) => {
        const px = Math.round(x * units) - origin,
          py = Math.round((baseline - y) * units);
        if (i === 0) path.moveTo(px, py);
        else path.lineTo(px, py);
      });
      path.close();
    }
    const unicode = ch.charCodeAt(0);
    glyphs.push(
      new Glyph({
        name: "uni" + unicode.toString(16).toUpperCase().padStart(4, "0"),
        unicode,
        path,
        advanceWidth: advance,
      }),
    );
  }
  if (glyphs.length === 2) throw new FontExportError();
  const font = new Font({
    familyName: cleanName(name),
    styleName: "Regular",
    unitsPerEm: 1000,
    ascender: 800,
    descender: -220,
    glyphs,
  });
  return font.toArrayBuffer();
}
