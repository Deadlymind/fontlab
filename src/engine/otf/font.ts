// Writes a finished font file from a face: OpenType with cubic curves (.otf)
// or TrueType with quadratic ones (.ttf), and either packed for the web (.woff).
import type { Piece } from "../derive";
import { deflated } from "../pack";
import type { Outline } from "../letter";
import { type Box, boxOf, type Contour, exactBox } from "../vector";
import { Bytes } from "./bytes";
import { cffTable } from "./cff";
import { glyfTables } from "./glyf";
import { gposTable } from "./kerning";
import { gsubTable } from "./turns";

export type FontGlyph = {
  readonly code: number;
  readonly pieces: readonly Piece[];
  readonly advance: number;
  readonly group: number;
  /** The second and third way to write it. */
  readonly forms?: readonly { readonly pieces: readonly Piece[]; readonly advance: number }[];
  /** 1 or 2 for a glyph that is such another form. No character leads to it directly. */
  readonly form?: number;
};
export type FontStyle = { readonly name: string; readonly weight: number };
export const styles = { light: { name: "Light", weight: 300 }, regular: { name: "Regular", weight: 400 }, bold: { name: "Bold", weight: 700 } } as const;

export type FontSource = {
  readonly family: string;
  readonly style?: FontStyle;
  readonly glyphs: readonly FontGlyph[];
  readonly kerns?: Int16Array;
  readonly groups?: number;
  /** Paints every glyph in one colour of its own: red, green, blue, opacity, 0 to 255. */
  readonly tint?: readonly [number, number, number, number];
  /** When the font was made, in milliseconds since 1970. */
  readonly date?: number;
};

export const metrics = { unitsPerEm: 1000, ascender: 900, descender: -300, small: 470, capital: 700 } as const;

const spellings: Record<string, string> = { ß: "ss", ø: "o", Ø: "O", ł: "l", Ł: "L", đ: "d", Đ: "D", æ: "ae", Æ: "Ae", œ: "oe", Œ: "Oe", ı: "i" };
/** Accents taken off, and the letters that are a letter with something added spelled out. */
const spelled = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").replace(/[ßøØłŁđĐæÆœŒı]/g, (letter) => spellings[letter]);
/** What a file name and old programs can take: plain letters, digits and hyphens. */
export const plainName = (name: string): string => spelled(name).replace(/[^A-Za-z0-9 -]+/g, " ").replace(/\s+/g, " ").trim();

/** A short text that is different for different names. */
function mark(name: string): string {
  let sum = 0x811c9dc5;
  for (let at = 0; at < name.length; at += 1) sum = Math.imul(sum ^ name.charCodeAt(at), 0x01000193);
  return (sum >>> 0).toString(36);
}

/**
 * The name for printers and design programs: at most 63 plain characters. Two fonts must never share one, or only one of
 * them can be used. So a name that loses letters here, because it is in another script or too long, gets a mark of its own.
 */
export function postScriptName(family: string, style: string): string {
  const plain = plainName(family).replace(/[ -]/g, "");
  const room = 62 - style.length;
  const whole = plain && plain.length <= room && !/[^A-Za-z0-9\P{L}]|[^0-9\P{N}]/u.test(spelled(family));
  return `${whole ? plain : (plain || "MyHand").slice(0, room - 7) + mark(family)}-${style}`;
}

/** The first letters of a name that fit into so many UTF-16 units. */
function beginning(letters: readonly string[], most: number): string[] {
  const kept: string[] = [];
  let length = 0;
  for (const letter of letters) {
    length += letter.length;
    if (length > most) break;
    kept.push(letter);
  }
  return kept;
}
/** A name that is too long keeps its beginning and its end, where numbers usually stand. */
export function shortened(name: string, most: number): string {
  if (name.length <= most) return name;
  const letters = [...name];
  const end = beginning([...letters].reverse(), 12).reverse().join("").trimStart();
  return `${beginning(letters, most - 1 - end.length).join("").trimEnd()}…${end}`;
}

const notdef: Contour[] = [[[60, 0], [440, 0], [440, 700], [60, 700]], [[110, 50], [110, 650], [390, 650], [390, 50]]];

/** The blocks of characters that a font announces to have: bit and first and last code. */
const blocks = [[0, 0x20, 0x7e], [1, 0xa0, 0xff], [2, 0x100, 0x17f], [3, 0x180, 0x24f], [7, 0x370, 0x3ff], [9, 0x400, 0x4ff], [11, 0x590, 0x5ff], [13, 0x600, 0x6ff], [29, 0x1e00, 0x1eff], [31, 0x2000, 0x206f], [32, 0x2070, 0x209f], [33, 0x20a0, 0x20cf], [35, 0x2100, 0x214f], [37, 0x2190, 0x21ff], [38, 0x2200, 0x22ff], [49, 0x3040, 0x309f], [50, 0x30a0, 0x30ff], [56, 0xac00, 0xd7af], [59, 0x4e00, 0x9fff]] as const;

/**
 * The languages that a font announces to old programs, as the code pages of Windows: bit and letters that only that page has.
 * Without the bit, Word writes such a letter in another font although it is there.
 */
const pages = [[0, /[A-Za-z]/], [1, /[ĄąĆćČčĎďĘęĚěŁłŃńŇňŐőŘřŚśŤťŮůŰűŹźŻż]/], [2, /[\u0400-\u04ff]/], [3, /[\u0370-\u03ff]/], [4, /[ĞğİıŞş]/], [5, /[\u05d0-\u05ea]/], [6, /[\u0621-\u06d3]/], [7, /[ĀāĒēĖėĢģĪīĮįĶķĻļŅņŪūŲų]/], [8, /[ƠơƯưẠ-ỹ]/], [17, /[\u3041-\u30fa]/], [18, /[\u4e00-\u9fff]/], [19, /[\uac00-\ud7a3]/], [20, /[\u4e00-\u9fff]/]] as const;

function checksum(bytes: Uint8Array): number {
  let sum = 0;
  for (let at = 0; at < bytes.length; at += 4) sum = (sum + (((bytes[at] << 24) | ((bytes[at + 1] ?? 0) << 16) | ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0)) >>> 0)) >>> 0;
  return sum;
}

const measured = new WeakMap<Outline, Box>();
/** The box around the whole numbers that end up in the file. */
function writtenBox(outline: Outline): Box {
  let box = measured.get(outline);
  if (!box) {
    const { left, bottom, right, top } = exactBox(outline.contours.map((contour) => contour.map((entry) => entry.map(Math.round)))) ?? outline.box;
    box = { left: Math.floor(left), bottom: Math.floor(bottom), right: Math.ceil(right), top: Math.ceil(top) };
    measured.set(outline, box);
  }
  return box;
}

function boxOfGlyph(glyph: FontGlyph): Box | null {
  let all: Box | null = null;
  for (const { outline, dx, dy } of glyph.pieces) {
    const { left, bottom, right, top } = writtenBox(outline);
    const box = { left: left + dx, bottom: bottom + dy, right: right + dx, top: top + dy };
    all = all ? { left: Math.min(all.left, box.left), bottom: Math.min(all.bottom, box.bottom), right: Math.max(all.right, box.right), top: Math.max(all.top, box.top) } : box;
  }
  return all;
}

/** Older programs on Windows keep 31 characters of a family name and know no styles but Regular and Bold. */
const windowsName = 31;

function nameTable(family: string, style: string): Uint8Array {
  const full = style === "Regular" ? family : `${family} ${style}`;
  const linked = style === "Regular" || style === "Bold";
  const old = linked ? shortened(family, windowsName) : `${shortened(family, windowsName - 1 - style.length)} ${style}`;
  const entries: [number, string][] = [
    [1, old],
    [2, linked ? style : "Regular"],
    [3, `1.0;${postScriptName(family, style)}`],
    [4, full],
    [5, "Version 1.0"],
    [6, postScriptName(family, style)],
    ...(old === family ? [] : ([[16, family], [17, style]] as [number, string][])),
  ];
  const texts = new Bytes();
  const out = new Bytes().u16(0, entries.length, 6 + entries.length * 12);
  for (const [id, text] of entries) {
    const begin = texts.length;
    for (let at = 0; at < text.length; at += 1) texts.u16(text.charCodeAt(at));
    out.u16(3, 1, 0x409, id, texts.length - begin, begin);
  }
  return out.add(texts.done()).done();
}

function cmapTable(glyphs: readonly FontGlyph[]): Uint8Array {
  // Codes that follow each other also have glyphs that follow each other.
  const runs: { first: number; last: number; glyph: number }[] = [];
  glyphs.forEach(({ code, form }, id) => {
    if (!id || form) return;
    const run = runs[runs.length - 1];
    if (run && run.last === code - 1) run.last = code;
    else runs.push({ first: code, last: code, glyph: id });
  });
  const near = runs.filter((run) => run.last <= 0xffff);
  const segments = [...near, { first: 0xffff, last: 0xffff, glyph: 0 }];
  const count = segments.length;
  const power = 2 ** Math.floor(Math.log2(count));
  const four = new Bytes().u16(4, 16 + count * 8, 0, count * 2, power * 2, Math.log2(power), (count - power) * 2);
  four.u16(...segments.map((run) => run.last), 0, ...segments.map((run) => run.first));
  four.u16(...segments.map((run) => (run.first === 0xffff ? 1 : run.glyph - run.first)), ...segments.map(() => 0));
  const wide = runs.length > near.length;
  const out = new Bytes().u16(0, wide ? 3 : 2);
  const begin = wide ? 28 : 20;
  out.u16(0, 3).u32(begin).u16(3, 1).u32(begin);
  if (wide) out.u16(3, 10).u32(begin + four.length);
  out.add(four.done());
  if (wide) {
    out.u16(12, 0).u32(16 + runs.length * 12, 0, runs.length);
    for (const run of runs) out.u32(run.first, run.last, run.glyph);
  }
  return out.done();
}

export type Table = { readonly tag: string; readonly bytes: Uint8Array };

function* tablesOf(source: FontSource, kind: "otf" | "ttf"): Generator<void, Table[]> {
  const style = source.style ?? styles.regular;
  const family = source.family.trim() || "My Hand";
  const sorted = [...source.glyphs].sort((a, b) => a.code - b.code);
  const box = boxOf(notdef);
  const lively = sorted.filter((glyph) => glyph.forms?.length === 2);
  const others = [1, 2].flatMap((form) => lively.flatMap(({ code, group, forms = [] }): FontGlyph[] => [{ ...forms[form - 1], code, group, form }]));
  const glyphs: FontGlyph[] = [{ code: 0, pieces: box ? [{ outline: { contours: notdef, box }, dx: 0, dy: 0 }] : [], advance: 500, group: 0 }, ...sorted, ...others];
  const quadratic = kind === "ttf" ? glyfTables(glyphs) : null;
  yield;
  const boxes = quadratic?.boxes ?? glyphs.map(boxOfGlyph);
  yield;
  const inked = boxes.filter((one) => one !== null);
  const whole: Box = { left: Math.min(...inked.map((one) => one.left)), bottom: Math.min(...inked.map((one) => one.bottom)), right: Math.max(...inked.map((one) => one.right)), top: Math.max(...inked.map((one) => one.top)) };
  const widest = Math.max(...glyphs.map((glyph) => glyph.advance));
  /** The least space that any glyph leaves on its right. */
  const least = Math.min(...glyphs.map(({ advance }, id) => advance - (boxes[id]?.right ?? Number.NEGATIVE_INFINITY)));

  const bold = style.weight >= 700;
  // Seconds since the beginning of 1904, a number too long for 32 bits one day.
  const seconds = Math.floor((source.date ?? Date.now()) / 1000) + 2082844800;
  const head = new Bytes().u16(1, 0, 1, 0).u32(0, 0x5f0f3cf5).u16(3, metrics.unitsPerEm);
  for (let twice = 0; twice < 2; twice += 1) head.u32(Math.floor(seconds / 2 ** 32), seconds % 2 ** 32);
  head.u16(whole.left, whole.bottom, whole.right, whole.top, bold ? 1 : 0, 8, 2, kind === "ttf" ? 1 : 0, 0);

  const hhea = new Bytes().u16(1, 0, metrics.ascender, metrics.descender, 0, widest, whole.left, least, whole.right, 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length);
  const hmtx = new Bytes();
  glyphs.forEach(({ advance }, id) => {
    hmtx.u16(advance, boxes[id]?.left ?? 0);
  });

  const codes = sorted.map((glyph) => glyph.code);
  const announced = [0, 0, 0, 0];
  for (const [bit, first, last] of blocks) if (codes.some((code) => code >= first && code <= last)) announced[bit >> 5] |= 1 << (bit & 31);
  const written = codes.map((code) => String.fromCodePoint(code)).join("");
  const spoken = pages.reduce((bits, [bit, letters]) => (letters.test(written) ? bits | (1 << bit) : bits), 0);
  // Of all glyphs that take room, as the format says: also the other forms, the space and the box for what is missing.
  const widths = glyphs.map((glyph) => glyph.advance).filter((width) => width > 0);
  const os2 = new Bytes().u16(4, Math.round(widths.reduce((sum, width) => sum + width, 0) / widths.length), style.weight, 5, 0);
  // Sizes for raised and lowered characters, the line through text, and the class: handwriting.
  os2.u16(650, 600, 0, 75, 650, 600, 0, 350, 50, 260, 0x0a00);
  os2.u8(3, 0, bold ? 8 : style.weight < 400 ? 3 : 5, 0, 0, 0, 0, 0, 0, 0);
  os2.u32(...announced).text("NONE");
  // Bold or not. A light style counts as a regular one that stands alone, as its names say.
  os2.u16((bold ? 32 : 64) | 128, Math.min(0xffff, codes[0] ?? 32), Math.min(0xffff, codes[codes.length - 1] ?? 32));
  os2.u16(metrics.ascender, metrics.descender, 0, Math.max(metrics.ascender, whole.top), Math.max(-metrics.descender, -whole.bottom));
  os2.u32(spoken, 0);
  os2.u16(metrics.small, metrics.capital, 0, 32, lively.length ? 3 : 2);

  const names = { postScript: postScriptName(family, style.name), full: `${plainName(family) || "My Hand"} ${style.name}`, family: plainName(family) || "My Hand", style: style.name };
  const tables: Table[] = [
    { tag: "OS/2", bytes: os2.done() },
    { tag: "cmap", bytes: cmapTable(glyphs) },
    { tag: "head", bytes: head.done() },
    { tag: "hhea", bytes: hhea.done() },
    { tag: "hmtx", bytes: hmtx.done() },
    { tag: "name", bytes: nameTable(family, style.name) },
    { tag: "post", bytes: new Bytes().u32(0x00030000, 0).u16(-75, 50).u32(0, 0, 0, 0, 0).done() },
  ];
  if (!quadratic) tables.push({ tag: "CFF ", bytes: yield* cffTable(glyphs, names, whole) }, { tag: "maxp", bytes: new Bytes().u32(0x00005000).u16(glyphs.length).done() });
  else {
    const { glyf, loca, maxPoints, maxContours } = quadratic;
    // Nothing in the font moves its points to pixels, so `gasp` asks for smooth edges in every size.
    tables.push({ tag: "gasp", bytes: new Bytes().u16(1, 1, 0xffff, 15).done() }, { tag: "glyf", bytes: glyf }, { tag: "loca", bytes: loca }, { tag: "maxp", bytes: new Bytes().u32(0x00010000).u16(glyphs.length, maxPoints, maxContours, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0).done() });
  }
  yield;
  if (source.kerns && source.groups && source.kerns.some(Boolean)) tables.push({ tag: "GPOS", bytes: gposTable(glyphs, source.kerns, source.groups) });
  yield;
  if (lively.length) {
    const ids = glyphs.map((_, id) => id);
    const form = (which: number) => ids.filter((id) => glyphs[id].form === which);
    tables.push({ tag: "GSUB", bytes: gsubTable([ids.filter((id) => glyphs[id].forms?.length === 2), form(1), form(2)], ids.find((id) => id && glyphs[id].code === 32) ?? 0) });
  }
  if (source.tint) {
    // Every glyph is its own only layer, in the only colour there is.
    const layers = glyphs.map((_, id) => id).filter((id) => glyphs[id].pieces.length);
    const colr = new Bytes().u16(0, layers.length).u32(14, 14 + layers.length * 6).u16(layers.length);
    layers.forEach((id, layer) => {
      colr.u16(id, layer, 1);
    });
    for (const id of layers) colr.u16(id, 0);
    const [red, green, blue, opacity] = source.tint;
    tables.push({ tag: "COLR", bytes: colr.done() }, { tag: "CPAL", bytes: new Bytes().u16(0, 1, 1, 1).u32(14).u16(0).u8(blue, green, red, opacity).done() });
  }
  return tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
}

function directory(count: number): [number, number, number] {
  const power = 2 ** Math.floor(Math.log2(count));
  return [power * 16, Math.log2(power), (count - power) * 16];
}

/** The font as a file: .otf or .ttf. A generator, so that a page can do the work in small slices. */
export function* fontFile(source: FontSource, kind: "otf" | "ttf" = "otf"): Generator<void, Uint8Array<ArrayBuffer>> {
  const tables = yield* tablesOf(source, kind);
  const out = new Bytes().u32(kind === "otf" ? 0x4f54544f : 0x00010000).u16(tables.length, ...directory(tables.length));
  let at = 12 + tables.length * 16;
  let headAt = 0;
  for (const { tag, bytes } of tables) {
    if (tag === "head") headAt = at;
    out.text(tag).u32(checksum(bytes), at, bytes.length);
    at += (bytes.length + 3) & ~3;
  }
  for (const { bytes } of tables) out.add(bytes).pad();
  yield;
  const file = out.done();
  new DataView(file.buffer).setUint32(headAt + 8, (0xb1b0afba - checksum(file)) >>> 0);
  return file;
}

/** Packs a font file for web pages. Browsers unpack it again, table by table. */
export async function webFont(file: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const count = view.getUint16(4);
  const tables = await Promise.all(
    Array.from({ length: count }, async (_, which) => {
      const at = 12 + which * 16;
      const from = view.getUint32(at + 8);
      const length = view.getUint32(at + 12);
      const plain = file.subarray(from, from + length);
      const packed = await deflated(plain);
      return { tag: view.getUint32(at), sum: view.getUint32(at + 4), length, bytes: packed.length < length ? packed : plain };
    }),
  );
  const out = new Bytes().u32(0x774f4646, view.getUint32(0), 0).u16(count, 0).u32(file.length).u16(1, 0).u32(0, 0, 0, 0, 0);
  let at = 44 + count * 20;
  for (const { tag, sum, length, bytes } of tables) {
    out.u32(tag, at, bytes.length, length, sum);
    at += (bytes.length + 3) & ~3;
  }
  for (const { bytes } of tables) out.add(bytes).pad();
  out.put32(8, out.length);
  return out.done();
}
