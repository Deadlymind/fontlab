import { Font, Glyph, Path } from "opentype.js";
import { outlines, measure, baseline, type SetOfLetters } from "./letters";

export function cleanName(raw: string) {
  return (
    raw
      .replace(/[^a-zA-Z0-9 -]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 32) || "Hand Lettered"
  );
}
export function compile(
  name: string,
  letters: SetOfLetters,
  space: number,
  smooth: boolean,
) {
  const glyphs = [
    new Glyph({ name: ".notdef", advanceWidth: 600, path: new Path() }),
    new Glyph({
      name: "space",
      unicode: 32,
      advanceWidth: 330,
      path: new Path(),
    }),
  ];
  for (const [ch, ink] of Object.entries(letters)) {
    const path = new Path(),
      { left, span } = measure(ink);
    if (!span) continue;
    const outline = outlines(ink, smooth);
    if (
      outline.length > 240 ||
      outline.reduce((n, p) => n + p.length, 0) > 4400
    )
      throw Error("Remove small specks in " + ch + " before exporting.");
    for (const loop of outline) {
      loop.forEach(([x, y], i) => {
        const px = Math.round((x - left + space / 2) * 9),
          py = Math.round((baseline - y) * 9);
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
        advanceWidth: Math.round((span + space) * 9),
      }),
    );
  }
  if (glyphs.length === 2) throw Error("Draw a character before exporting.");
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
