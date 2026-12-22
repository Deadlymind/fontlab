// Reads the letters off a sheet that has been found in a photo.
import { board, type Letter, middle } from "../letter";
import { calmed, type Grey, paperUnder, traceInk } from "../trace";
import { boxOf } from "../vector";
import { type Light, lightAt, type Sheet } from "./find";
import { cellsOf, unit, writing } from "./layout";
import { through } from "./plane";

/** One pixel of a straightened box, in font units. */
export const grain = 6;
/** The printed line of the box is left out, in millimetres. */
const inset = 0.5;

/** Pens draw thinner lines than this, in font units. What is wider and darker is a shadow. */
const widest = 210;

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

export const usualLevel = 0.42;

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
