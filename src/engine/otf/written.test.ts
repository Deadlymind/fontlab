// Every kind of file, read by the rules of the format and compared with what was drawn.
import { beforeAll, describe, expect, it } from "vitest";
import { cast, type Face, finish, kernBetween, setLine, together, usualSpacing } from "../face";
import { openType, trueType } from "../fontfile";
import type { Letter, Stroke } from "../letter";
import { melting } from "../melt";
import { starter } from "../starter";
import { shortened, styles } from "./font";
import { areaOf, boxOfRings, flawsOf, type ReadFont, type ReadGlyph, readFont, windingAt } from "./read";

const house = starter();
const solid = (letters: Readonly<Record<string, Letter>>, weight = 1, spacing = usualSpacing): Face => finish(melting(cast(letters, spacing, weight)));
const idOf = (font: ReadFont, character: string): number => font.codes.get(character.codePointAt(0) ?? 0) ?? 0;
function glyphOf(font: ReadFont, character: string): ReadGlyph {
  const id = idOf(font, character);
  if (!id) throw new Error(`The file has no ${character}.`);
  return font.glyphs[id];
}

const kinds = [
  ["regular.otf", "regular", openType],
  ["regular.ttf", "regular", trueType],
  ["light.ttf", "light", trueType],
  ["bold.otf", "bold", openType],
] as const;
/** How thick the lines of each style are, compared with the drawn ones. */
const thick = { light: 0.62, regular: 1, bold: 1.5 };
const faces = new Map<string, Face>();
const fonts = new Map<string, ReadFont>();
function of<Kept>(all: ReadonlyMap<string, Kept>, name: string): Kept {
  const one = all.get(name);
  if (!one) throw new Error(`no ${name}`);
  return one;
}
beforeAll(() => {
  for (const [file, style, write] of kinds) {
    const face = faces.get(style) ?? solid(house, thick[style]);
    faces.set(style, face);
    fonts.set(file, readFont(write(face, "Größe Kärtchen", styles[style])));
  }
}, 120_000);

describe.each(kinds)("%s", (file, style) => {
  it("follows every rule of the format", () => {
    expect(of(fonts, file).problems).toEqual([]);
  });

  it("holds clean drawings: ink filled, holes open, no edge across another one", () => {
    const { glyphs, kind } = of(fonts, file);
    expect(glyphs.flatMap(({ rings }, id) => flawsOf(rings, kind).map((flaw) => `glyph ${id}: ${flaw}`))).toEqual([]);
  }, 60_000);

  it("gives every character the width and the edges that the page shows", () => {
    for (const [character, { advance, pieces }] of of(faces, style).glyphs) {
      const written = glyphOf(of(fonts, file), character);
      expect(written.advance, character).toBe(advance);
      expect(written.rings.length > 0, character).toBe(pieces.length > 0);
      if (!pieces.length) continue;
      const { box } = together(pieces);
      const real = boxOfRings(written.rings);
      for (const edge of ["left", "bottom", "right", "top"] as const) expect(Math.abs(real[edge] - box[edge]), `${character} ${edge}`).toBeLessThan(3);
    }
  });

  it("kerns and takes turns as the page does", () => {
    const [font, face] = [of(fonts, file), of(faces, style)];
    for (const [first, second] of ["To", "AV", "Tö", "nn", "P.", "ža", "“A", "T©"]) expect(font.kern(idOf(font, first), idOf(font, second)), first + second).toBe(kernBetween(face, first, second));
    for (const text of ["banana", "to go, so", "Aaaa  aé", "7 of 100"]) {
      const { glyphs } = setLine(face, text, true);
      font.shaped([...text].map((character) => idOf(font, character))).forEach((id, at) => {
        const { advance, rings } = font.glyphs[id];
        const { form } = glyphs[at];
        expect(advance, `${text} ${at}`).toBe(form.advance);
        if (form.pieces.length) expect(Math.abs(boxOfRings(rings).top - together(form.pieces).box.top), `${text} ${at}`).toBeLessThan(3);
      });
    }
  });

  it("keeps the holes of letters white", () => {
    const font = of(fonts, file);
    const holes = (text: string) => [...text].map((character) => glyphOf(font, character).rings.length).join("");
    expect(holes("cClLvsTxZ147")).toBe("111111111111");
    expect(holes("aAoOdepqg690")).toBe("222222222222");
    expect(holes("B8%")).toBe("335");
    const { rings } = glyphOf(font, "o");
    const { left, right, bottom, top } = boxOfRings(rings);
    expect(windingAt(rings, (left + right) / 2, (bottom + top) / 2)).toBe(0);
    // Somewhere on the way in from the left there is ink, once and in the right sense.
    const inside = Array.from({ length: 20 }, (_, at) => windingAt(rings, left + at * 8 + 1, (bottom + top) / 2));
    expect(inside).toContain(font.kind === "otf" ? 1 : -1);
  });
});

it("names one family, whose bold belongs to its regular style", () => {
  const names = (file: string) => [1, 2, 4, 6, 16, 17].map((id) => of(fonts, file).names.get(id));
  expect(names("regular.otf")).toEqual(["Größe Kärtchen", "Regular", "Größe Kärtchen", "GrosseKartchen-Regular", undefined, undefined]);
  expect(names("bold.otf")).toEqual(["Größe Kärtchen", "Bold", "Größe Kärtchen Bold", "GrosseKartchen-Bold", undefined, undefined]);
  // Old programs know no light style. For them it is a family of its own.
  expect(names("light.ttf")).toEqual(["Größe Kärtchen Light", "Regular", "Größe Kärtchen Light", "GrosseKartchen-Light", "Größe Kärtchen", "Light"]);
  const said = (file: string) => (({ weight, selection, macStyle }) => [weight, selection & 97, macStyle])(of(fonts, file).metrics);
  // Regular is 64, bold is 32, and `head` says bold with a 1.
  expect([said("regular.otf"), said("bold.otf"), said("light.ttf")]).toEqual([[400, 64, 0], [700, 32, 1], [300, 64, 0]]);
});

it("keeps names apart that are long or in another script", () => {
  const letters = { a: house.a };
  const long = "A very long name for the handwriting of my aunt";
  const names = [`${long} 1`, `${long} 2`, "私の手", "手書き", "Моя рука", "ß".repeat(40), "👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻"].flatMap((name) => [styles.regular, styles.light].map((style) => readFont(openType(cast(letters), name, style))));
  for (const font of names) {
    expect(font.problems).toEqual([]);
    expect(font.names.get(1)?.length).toBeLessThanOrEqual(31);
    expect(font.names.get(1)).toMatch(/^[^\uDC00-\uDFFF].*[^\uD800-\uDBFF]$/su);
  }
  for (const id of [1, 4, 6]) expect(new Set(names.map((font) => font.names.get(id))).size).toBe(names.length);
  expect(names[0].names.get(16)).toBe(`${long} 1`);
  expect(shortened(`${long} 1`, 31)).toBe("A very long name f…of my aunt 1");
});

it("asks for the same line height everywhere and cuts nothing off", () => {
  for (const [file] of kinds) {
    const { metrics } = of(fonts, file);
    expect([metrics.ascender, metrics.descender, metrics.lineGap], file).toEqual([900, -300, 0]);
    expect([metrics.typoAscender, metrics.typoDescender, metrics.typoLineGap], file).toEqual([900, -300, 0]);
    expect(metrics.selection & 128, file).toBe(128);
    expect(metrics.winAscent, file).toBeGreaterThanOrEqual(Math.max(900, metrics.top));
    expect(metrics.winDescent, file).toBeGreaterThanOrEqual(Math.max(300, -metrics.bottom));
  }
});

it("shows a box for characters that are missing", () => {
  for (const [file] of kinds) {
    const { glyphs, codes } = of(fonts, file);
    expect(codes.has(0x3042), file).toBe(false);
    expect([...codes.values()].includes(0), file).toBe(false);
    expect(glyphs[0].advance, file).toBe(500);
    expect(glyphs[0].rings.map((ring) => Math.abs(areaOf(ring))), file).toEqual([380 * 700, 280 * 600]);
  }
});

const round = (width: number, ...points: [x: number, y: number][]): Stroke => ({ pen: "mono", width, angle: 0, smooth: 0, points: points.flatMap(([x, y]) => [x, y, 0.5]) });
const line = (ax: number, ay: number, bx: number, by: number) => Array.from({ length: 21 }, (_, at): [number, number] => [ax + ((bx - ax) * at) / 20, ay + ((by - ay) * at) / 20]);

it("writes shapes of a known size", () => {
  const circle = Array.from({ length: 121 }, (_, at): [number, number] => [500 + 200 * Math.cos((at * Math.PI) / 60), 350 + 200 * Math.sin((at * Math.PI) / 60)]);
  const bar = line(200, 350, 800, 350);
  const letters: Record<string, Letter> = {
    o: [round(60, ...circle)],
    // Two strokes across each other.
    x: [round(80, ...bar), round(80, ...line(500, 50, 500, 650))],
    l: [round(80, ...bar)],
    // The same with a hand that rests at both ends.
    r: [round(80, ...Array(20).fill(bar[0]), ...bar, ...Array(20).fill(bar[20]))],
    // One tap of the pen, large and small.
    ".": [round(60, [500, 100])],
    ",": [round(12, [500, 100])],
    // Nothing at all, and nothing left.
    e: [],
    s: [{ ...round(60, [500, 100]), erase: true }],
  };
  const bars = 600 * 80 + Math.PI * 40 ** 2;
  const wanted: Record<string, number[]> = { o: [Math.PI * 230 ** 2, -Math.PI * 170 ** 2], x: [2 * bars - 80 * 80], l: [bars], r: [bars], ".": [Math.PI * 30 ** 2], ",": [Math.PI * 6 ** 2] };
  for (const write of [openType, trueType]) {
    const font = readFont(write(solid(letters), "Shapes"));
    expect(font.problems).toEqual([]);
    for (const [character, areas] of Object.entries(wanted)) {
      const { rings } = glyphOf(font, character);
      expect(rings, character).toHaveLength(areas.length);
      rings.forEach((ring, at) => {
        // The smallest dot is three steps of the grid wide.
        expect(Math.abs(((font.kind === "otf" ? 1 : -1) * areaOf(ring)) / areas[at] - 1), `${character} ${at}`).toBeLessThan(character === "," ? 0.05 : 0.01);
      });
      expect(flawsOf(rings, font.kind), character).toEqual([]);
    }
    // A straight bar is as high as the pen is wide.
    const { bottom, top } = boxOfRings(glyphOf(font, "l").rings);
    expect(Math.abs(top - bottom - 80)).toBeLessThan(1);
    expect(font.codes.has(101) || font.codes.has(115)).toBe(false);
  }
});

it("writes a font with a single letter, or with none", () => {
  for (const letters of [{ a: house.a }, { ".": house["."] }, { é: house.a }, { "😀": house.a }, { a: [] }] as Record<string, Letter>[]) {
    for (const write of [openType, trueType]) {
      const font = readFont(write(solid(letters), "One"));
      expect(font.problems, Object.keys(letters)[0]).toEqual([]);
      expect(glyphOf(font, " ").rings).toEqual([]);
    }
  }
});

it("melts the parts of a character into one drawing with the same ink", () => {
  const loose = readFont(openType(cast(house), "Loose"));
  const font = of(fonts, "regular.otf");
  let joined = 0;
  for (const character of "æœÆŒçęộớ½©®™÷“;") {
    const [before, after] = [glyphOf(loose, character).rings, glyphOf(font, character).rings];
    if (after.length !== before.length) joined += 1;
    const { left, right, bottom, top } = boxOfRings(before);
    let [ink, wrong] = [0, 0];
    for (let x = left + 3; x < right; x += 9) {
      for (let y = bottom + 3; y < top; y += 9) {
        const inked = windingAt(before, x, y) > 0;
        if (inked) ink += 1;
        if (windingAt(after, x, y) !== (inked ? 1 : 0)) wrong += 1;
      }
    }
    expect(ink, character).toBeGreaterThan(50);
    expect(wrong / ink, character).toBeLessThan(0.03);
  }
  expect(joined).toBeGreaterThan(5);
});
