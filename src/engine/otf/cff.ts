// The outlines of an OpenType font: Compact Font Format with Type 2
// charstrings. An outline that several glyphs share, such as the e in é and ê,
// is written once and called from each of them.
import type { Outline } from "../letter";
import type { Box } from "../vector";
import { Bytes } from "./bytes";
import type { FontGlyph } from "./font";

type Names = { postScript: string; full: string; family: string; style: string };

/** An integer as a charstring or a dictionary writes it. */
function number(out: Bytes, value: number): void {
  if (value >= -107 && value <= 107) out.u8(value + 139);
  else if (value >= 108 && value <= 1131) out.u8(((value - 108) >> 8) + 247, (value - 108) & 255);
  else if (value >= -1131 && value <= -108) out.u8(((-value - 108) >> 8) + 251, (-value - 108) & 255);
  else out.u8(28).u16(value);
}
/** An offset, always five bytes long, so that its size is known before its value. */
const offset = (out: Bytes, value: number) => out.u8(29).u32(value);

function index(items: readonly Uint8Array[]): Uint8Array {
  const out = new Bytes().u16(items.length);
  if (!items.length) return out.done();
  const total = items.reduce((sum, item) => sum + item.length, 1);
  const size = total < 0x100 ? 1 : total < 0x10000 ? 2 : total < 0x1000000 ? 3 : 4;
  out.u8(size);
  let at = 1;
  const write = (value: number) => {
    for (let byte = size - 1; byte >= 0; byte -= 1) out.u8((value >>> (byte * 8)) & 255);
  };
  write(at);
  for (const item of items) {
    at += item.length;
    write(at);
  }
  for (const item of items) out.add(item);
  return out.done();
}

const op = { rmoveto: 21, rlineto: 5, rrcurveto: 8, callsubr: 10, return: 11, endchar: 14 } as const;

type Drawing = { bytes: Uint8Array; start: [number, number]; end: [number, number] };
const drawings = new WeakMap<Outline, Drawing>();

/** Everything after the first move. All of it is relative, so it works wherever the pen stands. */
function draw(outline: Outline): Drawing {
  const known = drawings.get(outline);
  if (known) return known;
  const out = new Bytes();
  let x = Math.round(outline.contours[0][0][0]);
  let y = Math.round(outline.contours[0][0][1]);
  const start: [number, number] = [x, y];
  outline.contours.forEach((contour, which) => {
    const [startX, startY] = contour[0].map(Math.round);
    if (which) {
      number(out, startX - x);
      number(out, startY - y);
      out.u8(op.rmoveto);
      x = startX;
      y = startY;
    }
    // Neighbours of the same kind share one operator, as many as the stack holds.
    let waiting = 0;
    let kind = 0;
    const flush = () => {
      if (waiting) out.u8(kind);
      waiting = 0;
    };
    for (const entry of contour.slice(1)) {
      const next = entry.length === 6 ? op.rrcurveto : op.rlineto;
      if (next !== kind || waiting + entry.length > 42) flush();
      kind = next;
      for (let at = 0; at < entry.length; at += 2) {
        const toX = Math.round(entry[at]);
        const toY = Math.round(entry[at + 1]);
        number(out, toX - x);
        number(out, toY - y);
        x = toX;
        y = toY;
      }
      waiting += entry.length;
    }
    flush();
  });
  const drawing = { bytes: out.done(), start, end: [x, y] as [number, number] };
  drawings.set(outline, drawing);
  return drawing;
}

/** A generator, so that a page can do the work in small slices. */
export function* cffTable(glyphs: readonly FontGlyph[], names: Names, box: Box): Generator<void, Uint8Array> {
  // Which outlines are worth sharing?
  const uses = new Map<Outline, number>();
  for (const glyph of glyphs) for (const { outline } of glyph.pieces) uses.set(outline, (uses.get(outline) ?? 0) + 1);
  const shared = new Map<Outline, number>();
  const subroutines: Uint8Array[] = [];
  for (const [outline, count] of uses) {
    if (count < 2) continue;
    shared.set(outline, subroutines.length);
    subroutines.push(new Bytes().add(draw(outline).bytes).u8(op.return).done());
  }
  const bias = subroutines.length < 1240 ? 107 : subroutines.length < 33900 ? 1131 : 32768;

  yield;
  const charstrings: Uint8Array[] = [];
  for (const [at, { pieces, advance }] of glyphs.entries()) {
    if (at % 24 === 23) yield;
    const out = new Bytes();
    number(out, advance);
    let x = 0;
    let y = 0;
    for (const { outline, dx, dy } of pieces) {
      const { bytes, start, end } = draw(outline);
      number(out, start[0] + dx - x);
      number(out, start[1] + dy - y);
      out.u8(op.rmoveto);
      const which = shared.get(outline);
      if (which === undefined) out.add(bytes);
      else {
        number(out, which - bias);
        out.u8(op.callsubr);
      }
      x = end[0] + dx;
      y = end[1] + dy;
    }
    charstrings.push(out.u8(op.endchar).done());
  }
  yield;

  // The first 391 strings are the same in every font; ours follow.
  const strings = [names.full, names.family, names.style, ...glyphs.slice(1).map(({ code, form }) => glyphName(code) + (form ? `.alt${form}` : ""))];
  const latin = (text: string) => new Bytes().text(text).done();
  const nameIndex = index([latin(names.postScript)]);
  const stringIndex = index(strings.map(latin));
  const globalIndex = index([]);
  const charset = new Bytes().u8(2).u16(391 + 3, Math.max(0, glyphs.length - 2)).done();
  const charIndex = index(charstrings);
  yield;
  const subrIndex = subroutines.length ? index(subroutines) : new Uint8Array(0);
  const priv = new Bytes();
  // Every glyph states its own width: the usual one is 0.
  number(priv, 0);
  priv.u8(20);
  number(priv, 0);
  priv.u8(21);
  if (subroutines.length) {
    // The subroutines follow this dictionary directly; two bytes hold this small number and its operator.
    number(priv, priv.length + 2);
    priv.u8(19);
  }
  const privateDict = priv.done();

  const top = (at: { charset: number; chars: number; priv: number }) => {
    const dict = new Bytes();
    [391, 392, 393].forEach((sid, which) => {
      number(dict, sid);
      dict.u8(which + 2);
    });
    for (const value of [box.left, box.bottom, box.right, box.top]) number(dict, Math.round(value));
    dict.u8(5);
    offset(dict, at.charset).u8(15);
    offset(dict, at.chars).u8(17);
    offset(dict, privateDict.length);
    offset(dict, at.priv).u8(18);
    return index([dict.done()]);
  };
  const before = 4 + nameIndex.length + top({ charset: 0, chars: 0, priv: 0 }).length + stringIndex.length + globalIndex.length;
  const places = { charset: before, chars: before + charset.length, priv: before + charset.length + charIndex.length };
  return new Bytes().u8(1, 0, 4, 4).add(nameIndex).add(top(places)).add(stringIndex).add(globalIndex).add(charset).add(charIndex).add(privateDict).add(subrIndex).done();
}

/** Names that other programs can turn back into characters. */
export function glyphName(code: number): string {
  if (code === 32) return "space";
  const hex = code.toString(16).toUpperCase();
  return code > 0xffff ? `u${hex}` : `uni${hex.padStart(4, "0")}`;
}
