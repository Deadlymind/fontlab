// From pictures to outlines.
import { edges, withoutDust } from "./edge";
import { fitLoops } from "./fit";
import type { Contour } from "./vector";

/** Darkness of every pixel, 0 (paper) to 1 (ink), top row first. */
export type Grey = { readonly width: number; readonly height: number; readonly data: Float32Array };

/** How dark each pixel is when the picture lies on white paper. */
export function darkness(rgba: ArrayLike<number>, width: number, height: number): Grey {
  const data = new Float32Array(width * height);
  for (let at = 0; at < data.length; at += 1) {
    const from = at * 4;
    const light = (0.2126 * rgba[from] + 0.7152 * rgba[from + 1] + 0.0722 * rgba[from + 2]) / 255;
    data[at] = ((1 - light) * rgba[from + 3]) / 255;
  }
  return { width, height, data };
}

export const inverted = (grey: Grey): Grey => ({ ...grey, data: grey.data.map((value) => 1 - value) });

/** Takes the grain out: every pixel becomes the weighted mean of itself and its neighbours. */
export function calmed({ width, height, data }: Grey, rounds = 1): Grey {
  let from = data;
  for (let round = 0; round < rounds; round += 1) {
    const across = new Float32Array(from.length);
    const to = new Float32Array(from.length);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const at = y * width + x;
        across[at] = (from[x ? at - 1 : at] + 2 * from[at] + from[x < width - 1 ? at + 1 : at]) / 4;
      }
    }
    for (let at = 0; at < to.length; at += 1) to[at] = (across[at >= width ? at - width : at] + 2 * across[at] + across[at < to.length - width ? at + width : at]) / 4;
    from = to;
  }
  return { width, height, data: from };
}

/** The largest or smallest value within `reach` on a line of values. */
function extreme(from: Float32Array, to: Float32Array, start: number, step: number, count: number, reach: number, sign: number): void {
  // A queue of places whose values only get worse: its head is always the best one in reach.
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;
  for (let at = 0; at < count + reach; at += 1) {
    if (at < count) {
      const value = from[start + at * step] * sign;
      while (tail > head && from[start + queue[tail - 1] * step] * sign <= value) tail -= 1;
      queue[tail++] = at;
    }
    const place = at - reach;
    if (place < 0) continue;
    while (queue[head] < place - reach) head += 1;
    to[start + place * step] = from[start + queue[head] * step];
  }
}

/** The largest (1) or smallest (-1) value within `reach` of every pixel, sideways and up and down. */
export function outermost({ width, height, data }: Grey, reach: number, sign: 1 | -1): Float32Array {
  const across = new Float32Array(data.length);
  const both = new Float32Array(data.length);
  for (let row = 0; row < height; row += 1) extreme(data, across, row * width, 1, width, reach, sign);
  for (let col = 0; col < width; col += 1) extreme(across, both, col, width, height, reach, sign);
  return both;
}

/** The bare paper under the writing, from the brightness of a picture: lines up to twice `reach` wide vanish, but the edge of a shadow stays where it is. */
export const paperUnder = (light: Grey, reach: number): Float32Array => outermost({ ...light, data: outermost(light, reach, 1) }, reach, -1);

/** Evens out shadows and pale ink: afterwards 0 is the paper right there, and 1 the darkest ink of the picture. */
export function evened({ width, height, data }: Grey): Grey {
  const light = data.map((value) => 1 - value);
  // Anything thinner than half the picture counts as writing.
  const paper = paperUnder({ width, height, data: light }, Math.max(2, Math.round(Math.min(width, height) * 0.25)));
  const out = light.map((value, at) => Math.max(0, 1 - value / Math.max(0.02, paper[at])));
  const darkest = Float32Array.from(out).sort()[Math.floor(out.length * 0.985)];
  // In a picture without any ink, grain should not be blown up into letters.
  const span = Math.max(0.22, darkest);
  return { width, height, data: out.map((value) => Math.min(1, value / span)) };
}

/** The darkness that best divides a picture into paper and ink (Otsu's method). */
export function divide(values: ArrayLike<number>): number {
  const steps = 64;
  const counts = new Float64Array(steps);
  for (let at = 0; at < values.length; at += 1) counts[Math.min(steps - 1, Math.max(0, Math.floor(values[at] * steps)))] += 1;
  let all = 0;
  for (let step = 0; step < steps; step += 1) all += step * counts[step];
  let below = 0;
  let sum = 0;
  let best = -1;
  let first = steps / 2;
  let last = first;
  for (let step = 0; step < steps - 1; step += 1) {
    below += counts[step];
    sum += step * counts[step];
    const above = values.length - below;
    if (!below || !above) continue;
    const apart = sum / below - (all - sum) / above;
    const score = below * above * apart * apart;
    if (score > best * 1.000001) {
      best = score;
      first = step;
      last = step;
    } else if (score >= best * 0.999999) last = step;
  }
  return ((first + last) / 2 + 1) / steps;
}

/**
 * The outlines of everything darker than \`level\`. \`size\` is the width of a
 * pixel in font units, \`left\` and \`top\` the place of the picture's corner.
 */
export function traceInk({ width, height, data }: Grey, level: number, { left, top, size, dust = 500 }: { left: number; top: number; size: number; dust?: number }): Contour[] {
  // One empty node all round, and the rows turned over: in fonts y points up.
  const cols = width + 2;
  const rows = height + 2;
  const nodes = new Float32Array(cols * rows).fill(level);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) nodes[(rows - 2 - y) * cols + x + 1] = level - data[y * width + x];
  const grid = { left: left - size / 2, bottom: top - (height + 0.5) * size, cols, rows, data: nodes };
  return fitLoops(withoutDust(edges(grid, size), dust, dust * 0.5), Math.max(2, size * 0.55));
}
