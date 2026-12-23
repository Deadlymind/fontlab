// Reads the letters off a sheet that has been found in a photo.
import { board, type Letter, middle } from "../letter";
import { calmed, type Grey, paperUnder, traceInk } from "../trace";
import { boxOf } from "../vector";
import { type Light, lightAt, type Sheet } from "./find";
import { cellsOf, strip, unit, writing } from "./layout";
import { through } from "./plane";

/** One pixel of a straightened box, in font units. */
export const grain = 6;
/** The printed line of the box is left out, in millimetres. */
const inset = 0.5;

/** Pens draw thinner lines than this, in font units. What is wider and darker is a shadow. */
const widest = 210;

/** Half as dark as a dark pen, and darker than the printed lines. */
export const usualLevel = 0.42;

/** A writing box, straightened and evened out: 0 is paper, 1 the black of the strip. */
export type ReadCell = { readonly character: string; readonly grey: Grey };

function straight(light: Light, sheet: Sheet, left: number, top: number): Grey {
  const width = Math.floor((writing.width - 2 * inset) / unit / grain);
  const height = Math.floor((writing.height - 2 * inset) / unit / grain);
  // A little more all round, or a shadow that ends near the edge of the box would pass for a line.
  const reach = Math.round(widest / 2 / grain);
  const wide = width + 2 * reach;
  const high = height + 2 * reach;
  const whole = new Float32Array(wide * high);
  for (let row = 0; row < high; row += 1) {
    for (let col = 0; col < wide; col += 1) whole[row * wide + col] = lightAt(light, ...through(sheet.plane, left + inset + (col - reach + 0.5) * grain * unit, top + inset + (row - reach + 0.5) * grain * unit));
  }
  const grey = calmed({ width: wide, height: high, data: whole });
  const paper = paperUnder(grey, reach);
  const span = Math.max(0.2, 1 - sheet.black);
  const data = new Float32Array(width * height);
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const at = (row + reach) * wide + col + reach;
      data[row * width + col] = Math.min(1, Math.max(0, (1 - grey.data[at] / Math.max(8, paper[at])) / span));
    }
  }
  return { width, height, data };
}

/**
 * The light of a photo without its colours: every pixel counts with the strongest of its three. The red and blue lines
 * that are printed in the boxes are as bright as paper then, but grey pencil stays as it is.
 */
export function colourless(rgba: ArrayLike<number>, width: number, height: number, sheet: Sheet): Light {
  // The paper beside the strip says which colour the light in the room has.
  const paper = [1, 1, 1];
  for (let at = 0; at <= 40; at += 1) {
    for (const y of [strip.top - 1.6, strip.top + strip.rows * strip.square + 1.6]) {
      const [px, py] = through(sheet.plane, strip.left + (at / 40) * strip.columns * strip.square, y);
      const from = (Math.min(height - 1, Math.max(0, Math.floor(py))) * width + Math.min(width - 1, Math.max(0, Math.floor(px)))) * 4;
      for (let channel = 0; channel < 3; channel += 1) paper[channel] += rgba[from + channel];
    }
  }
  const most = Math.max(...paper);
  const [red, green, blue] = paper.map((value) => most / value);
  const data = new Uint8Array(width * height);
  for (let at = 0, from = 0; at < data.length; at += 1, from += 4) data[at] = Math.min(255, Math.max(rgba[from] * red, rgba[from + 1] * green, rgba[from + 2] * blue));
  return { width, height, data };
}

/** How dark the darkest strokes in a box are: as much of them as an i has, or a short line. */
function strongest({ grey: { data } }: ReadCell): number {
  return Float32Array.from(data).sort()[Math.max(0, data.length - 1 - Math.round(4500 / (grain * grain)))];
}
const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

/** The printed lines alone reach about 0.3. */
const printed = 0.33;
/** How far the writing stands out in boxes with colours: 1 is as dark as the printed lines, 2 a dark pen. */
export function clearness(cells: readonly ReadCell[]): number {
  const written = cells.map(strongest).filter((ink) => ink > 0.36);
  return written.length ? median(written) / printed : 0;
}

/** Pale writing, looked at in boxes without colours: how dark ink has to be, and how far it stands out from the grain. */
export function paleLevel(cells: readonly ReadCell[]): { level: number; clear: number } | null {
  // Most of every box is paper. How uneven that is says what may be grain.
  const papers = cells.map(({ grey: { data } }) => {
    const all = Float32Array.from(data).sort();
    return [all[Math.floor(all.length * 0.5)], all[Math.floor(all.length * 0.75)]];
  });
  const paper = median(papers.map(([middle]) => middle));
  const rough = median(papers.map(([middle, upper]) => upper - middle)) * 1.5;
  const least = Math.max(0.08, paper + 4 * rough);
  const written = cells.map(strongest).filter((ink) => ink > least);
  if (!written.length) return null;
  const ink = median(written);
  return { level: Math.round(Math.min(usualLevel, Math.max(least, (paper + ink) / 2)) * 100) / 100, clear: ink / least };
}

/** How far the reading is, with every box read up to now. */
export type Reading = { readonly done: number; readonly all: number; readonly cells: readonly ReadCell[] };

/** Takes one box after the other, so that a page can show the letters as they come. */
export function* readCells(light: Light, sheet: Sheet): Generator<Reading, ReadCell[]> {
  const cells = cellsOf(sheet.characters);
  const out: ReadCell[] = [];
  for (const { character, left, top } of cells) {
    out.push({ character, grey: straight(light, sheet, left, top) });
    yield { done: out.length, all: cells.length, cells: out };
  }
  return out;
}

/** The letter in a box, or nothing when the box is empty. `level` is how dark ink has to be. */
export function letterIn({ grey }: ReadCell, level = usualLevel): Letter | null {
  const left = board.left + inset / unit;
  const top = board.top - inset / unit;
  const contours = traceInk(grey, level, { left, top, size: grain, dust: 700 });
  const right = left + grey.width * grain;
  const bottom = top - grey.height * grain;
  // What only reaches in from a neighbour stays out.
  const own = contours.filter((contour) => {
    const box = boxOf([contour]);
    if (!box) return false;
    const near = grain * 2;
    return !((box.left < left + near && box.right < left + 130) || (box.right > right - near && box.left > right - 130) || (box.top > top - near && box.bottom > top - 90) || (box.bottom < bottom + near && box.top < bottom + 60));
  });
  const box = boxOf(own);
  if (!box || box.right - box.left + box.top - box.bottom < 60) return null;
  const shift = Math.round(middle - (box.left + box.right) / 2);
  return [{ contours: own.map((contour) => contour.map((entry) => entry.map((value, at) => (at % 2 ? value : value + shift)))) }];
}

/** What the reader says while it works. */
export type Step =
  | { readonly kind: "cell"; readonly cell: ReadCell; readonly letter: Letter | null; readonly done: number; readonly all: number }
  /** The writing is pale, so every box is looked at once more. Letters that come afterwards replace the first ones. */
  | { readonly kind: "again"; readonly done: number; readonly all: number }
  /** This is how dark ink had to be. */
  | { readonly kind: "end"; readonly level: number };

/** Reads the whole sheet. Pencil and other pale writing gets a second look without the colours of the printed lines. */
export function* readPhoto(rgba: ArrayLike<number>, light: Light, sheet: Sheet): Generator<Step, void> {
  let first: readonly ReadCell[] = [];
  for (const { done, all, cells } of readCells(light, sheet)) {
    first = cells;
    yield { kind: "cell", cell: cells[done - 1], letter: letterIn(cells[done - 1]), done, all };
  }
  const clear = clearness(first);
  if (clear < 2) {
    let second: readonly ReadCell[] = [];
    for (const { done, all, cells } of readCells(colourless(rgba, light.width, light.height, sheet), sheet)) {
      second = cells;
      yield { kind: "again", done, all };
    }
    const pale = paleLevel(second);
    if (pale && pale.clear > 1.15 && (pale.clear > clear || clear < 1.5)) {
      for (const [at, cell] of second.entries()) yield { kind: "cell", cell, letter: letterIn(cell, pale.level), done: at + 1, all: second.length };
      yield { kind: "end", level: pale.level };
      return;
    }
  }
  yield { kind: "end", level: usualLevel };
}
