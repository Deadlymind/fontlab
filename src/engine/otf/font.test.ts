import { type Font, parse } from "opentype.js";
import { beforeAll, expect, it } from "vitest";
import { cast, type Face, kernBetween, setLine, together } from "../face";
import { openType, quickType, sourceOf, trueType } from "../fontfile";
import type { Letter } from "../letter";
import { starter } from "../starter";
import { flatten } from "../vector";
import { plainName, postScriptName, styles, webFont } from "./font";

let face: Face;
let otf: Font;
let ttf: Font;
beforeAll(() => {
  face = cast(starter());
  otf = parse(openType(face, "Zoë’s Hand").buffer);
  ttf = parse(trueType(face, "House Hand", styles.bold).buffer);
});

/** Every table has to carry the right checksum, and the whole file the right one too. */
function sums(file: Uint8Array): boolean {
  const view = new DataView(file.buffer);
  const add = (from: number, length: number, skip = -1) => {
    let sum = 0;
    for (let at = 0; at < length; at += 4) {
      let word = 0;
      for (let byte = 0; byte < 4; byte += 1) word = word * 256 + (from + at + byte < file.length ? file[from + at + byte] : 0);
      if (from + at !== skip) sum = (sum + word) % 2 ** 32;
    }
    return sum;
  };
  let good = true;
  let head = 0;
  for (let table = 0; table < view.getUint16(4); table += 1) {
    const at = 12 + table * 16;
    const from = view.getUint32(at + 8);
    const tag = String.fromCharCode(...file.slice(at, at + 4));
    if (tag === "head") head = from;
    good &&= add(from, view.getUint32(at + 12), tag === "head" ? from + 8 : -1) === view.getUint32(at + 4) && from % 4 === 0;
  }
  return good && (add(0, file.length, head + 8) + view.getUint32(head + 8)) % 2 ** 32 === 0xb1b0afba;
}

it("writes a font that another program reads completely", () => {
  expect(otf.unitsPerEm).toBe(1000);
  expect(otf.ascender).toBe(900);
  expect(otf.descender).toBe(-300);
  // Two more forms for every letter that has them, and the box for characters that nobody drew.
  const lively = [...face.glyphs.values()].filter((glyph) => glyph.forms).length;
  expect(otf.glyphs.length).toBe(face.glyphs.size + 1 + 2 * lively);
  for (const [character, glyph] of face.glyphs) {
    expect(otf.charToGlyphIndex(character), character).toBeGreaterThan(0);
    expect(otf.charToGlyph(character).advanceWidth, character).toBe(glyph.advance);
  }
  expect(otf.charToGlyphIndex("あ")).toBe(0);
});

it("writes the same shapes that the page shows, shared parts included", () => {
  for (const character of ["a", "é", "ấ", "“", "€", "i", "%", "½"]) {
    const glyph = face.glyphs.get(character);
    const { box } = together(glyph?.pieces ?? []);
    for (const font of [otf, ttf]) {
      const { x1, y1, x2, y2 } = font.charToGlyph(character).getBoundingBox();
      for (const [found, wanted] of [[x1, box.left], [y1, box.bottom], [x2, box.right], [y2, box.top]]) expect(Math.abs(found - wanted), character).toBeLessThan(3);
    }
  }
});

it("writes the corrections between pairs", () => {
  const between = (font: Font, first: string, second: string) => {
    const gpos = (font as unknown as { position: { getKerningTables: () => unknown[]; getKerningValue: (tables: unknown[], left: number, right: number) => number } }).position;
    return gpos.getKerningValue(gpos.getKerningTables(), font.charToGlyphIndex(first), font.charToGlyphIndex(second));
  };
  for (const pair of ["To", "AV", "Tö", "nn", "P.", "ža"]) {
    const [first, second] = pair;
    expect(between(otf, first, second), pair).toBe(kernBetween(face, first, second));
    expect(between(ttf, first, second), pair).toBe(kernBetween(face, first, second));
  }
  expect(between(otf, "T", "o")).toBeLessThan(-50);
});

type Covered = { format: 1; glyphs: number[] } | { format: 2; ranges: { start: number; end: number }[] };
type Subtable = { coverage?: Covered; substitute?: number[]; backtrackCoverage?: Covered[]; inputCoverage?: Covered[]; lookaheadCoverage?: Covered[]; lookupRecords?: { sequenceIndex: number; lookupListIndex: number }[] };
type Substitution = { features: { tag: string; feature: { lookupListIndexes: number[] } }[]; lookups: { lookupType: number; subtables: Subtable[] }[]; scripts: { tag: string }[] };

/** What a program does with the feature calt, following the rules that opentype.js has read from the file. */
function shaped(font: Font, text: string): number[] {
  const gsub = (font.tables as unknown as { gsub: Substitution }).gsub;
  const ids = [...text].map((character) => font.charToGlyphIndex(character));
  const has = (covered: Covered | undefined, id: number) => covered !== undefined && (covered.format === 1 ? covered.glyphs.includes(id) : covered.ranges.some(({ start, end }) => id >= start && id <= end));
  for (const { feature } of gsub.features.filter(({ tag }) => tag === "calt")) {
    for (const lookup of feature.lookupListIndexes.map((index) => gsub.lookups[index])) {
      expect(lookup.lookupType).toBe(6);
      ids.forEach((_, at) => {
        const rule = lookup.subtables.find(({ backtrackCoverage = [], inputCoverage = [] }) => has(inputCoverage[0], ids[at]) && backtrackCoverage.every((covered, back) => has(covered, ids[at - 1 - back])));
        for (const { lookupListIndex } of rule?.lookupRecords ?? []) {
          const [{ coverage, substitute = [] }] = gsub.lookups[lookupListIndex].subtables;
          if (coverage?.format === 1) ids[at] = substitute[coverage.glyphs.indexOf(ids[at])];
        }
      });
    }
  }
  return ids;
}

it("lets other programs take turns between the forms, as this page does", () => {
  const { scripts, features } = (otf.tables as unknown as { gsub: Substitution }).gsub;
  expect(scripts.map(({ tag }) => tag)).toEqual(["DFLT", "latn"]);
  expect(features.map(({ tag }) => tag)).toEqual(["calt"]);
  for (const text of ["banana", "to go, so", "Aaaa  aé", "7 of 100"]) {
    const { glyphs } = setLine(face, text, true);
    for (const font of [otf, ttf]) {
      shaped(font, text).forEach((id, at) => {
        const written = font.glyphs.get(id);
        const { form } = glyphs[at];
        expect(written.advanceWidth, `${text} ${at}`).toBe(form.advance);
        if (form.pieces.length) expect(Math.abs((written.getBoundingBox().y2 ?? 0) - together(form.pieces).box.top), `${text} ${at}`).toBeLessThan(3);
      });
    }
  }
  expect(new Set(shaped(otf, "eee")).size).toBe(3);
  // The font for the page itself is lighter: only what was drawn comes in three forms.
  const quick = parse(quickType(face, "Quick").buffer);
  expect(new Set(shaped(quick, "eee")).size).toBe(3);
  expect(new Set(shaped(quick, "ééé")).size).toBe(1);
  expect(quick.glyphs.length).toBeLessThan(otf.glyphs.length - 200);
});

it("names the font for people and for old programs", () => {
  const names = (font: Font) => font.names as unknown as Record<string, Record<string, Record<string, string>>>;
  const windows = names(otf).windows ?? names(otf);
  expect(JSON.stringify(windows)).toContain("Zoë’s Hand");
  expect(JSON.stringify(windows)).toContain("ZoesHand-Regular");
  // A name in another script cannot be written there. It gets a mark of its own, or two such fonts would count as one.
  expect(postScriptName("私の手", "Regular")).toMatch(/^MyHand[a-z0-9]{4,7}-Regular$/);
  expect(postScriptName("私の手", "Regular")).toBe(postScriptName("私の手", "Regular"));
  expect(postScriptName("手書き", "Regular")).not.toBe(postScriptName("私の手", "Regular"));
  expect(plainName("Straße & Łódź")).toBe("Strasse Lodz");
  expect(JSON.stringify(names(ttf))).toContain("Bold");
});

it("gets all checksums right", () => {
  expect(sums(openType(face, "One"))).toBe(true);
  expect(sums(trueType(face, "One"))).toBe(true);
  expect(sums(openType(face, "One", undefined, { tint: [255, 255, 255, 90] }))).toBe(true);
});

it("packs a smaller file for the web with the same tables inside", async () => {
  const file = openType(face, "One", undefined, { date: 0 });
  const packed = await webFont(file);
  expect(packed.length).toBeLessThan(file.length * 0.75);
  const view = new DataView(packed.buffer);
  expect(view.getUint32(0)).toBe(0x774f4646);
  expect(view.getUint32(8)).toBe(packed.length);
  expect(view.getUint32(16)).toBe(file.length);
  const plain = new DataView(file.buffer);
  for (let table = 0; table < view.getUint16(12); table += 1) {
    const at = 44 + table * 20;
    const bytes = packed.slice(view.getUint32(at + 4), view.getUint32(at + 4) + view.getUint32(at + 8));
    const open = view.getUint32(at + 8) < view.getUint32(at + 12) ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()) : bytes;
    const from = plain.getUint32(12 + table * 16 + 8);
    expect(open).toEqual(file.slice(from, from + view.getUint32(at + 12)));
  }
});

it("takes characters beyond the first 65,536", () => {
  const { a } = starter();
  const font = parse(openType(cast({ a, "😀": a } as Record<string, Letter>), "Faces").buffer);
  expect(font.charToGlyphIndex("😀")).toBeGreaterThan(0);
  expect(font.charToGlyph("😀").advanceWidth).toBeGreaterThan(100);
});

it("measures a line as a browser would", () => {
  const text = "To fly, AVATAR";
  const width = otf.getAdvanceWidth(text, 1000, { kerning: true });
  expect(Math.abs(width - setLine(face, text).width)).toBeLessThan(2);
  expect(flatten(together(face.glyphs.get("T")?.pieces ?? []).contours[0]).length).toBeGreaterThan(20);
});
