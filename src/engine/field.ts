// Ink as a distance field: for every node of a grid, how far away the edge of
// the ink is, negative inside. Strokes join by taking the nearer edge, an
// eraser by taking its own area away, and both stay exact to a fraction of a
// unit because the edge is read between the nodes, not at them.
import { type Box, type Contour, flatten, type Loop } from "./vector";

export type PenStyle = "mono" | "brush" | "marker";
/** The tip of a pen: its width at full size, and for the marker the angle of its edge in degrees. */
export type Nib = { pen: PenStyle; width: number; angle: number };

/** Grid step in font units. */
export const step = 4;
const far = 1e4;

export type Field = {
  left: number;
  bottom: number;
  cols: number;
  rows: number;
  data: Float32Array;
  /** How far from the ink the distances are still right. */
  room: number;
  /** Ink that covers fewer square units than this is dust. */
  dust: number;
};

/** The whole unit below a place, or the place itself when only the rounding of the computer keeps it from being whole. */
const below = (place: number) => Math.floor(place + 1e-6);
/** The grid lies the same way around every letter, so that a letter keeps its outline when it moves by whole units. */
export function emptyField(box: Box, room = 0): Field {
  const left = below(box.left - room) - 2 * step;
  const bottom = below(box.bottom - room) - 2 * step;
  const cols = Math.ceil((box.right + room - left) / step) + 3;
  const rows = Math.ceil((box.top + room - bottom) / step) + 3;
  return { left, bottom, cols, rows, data: new Float32Array(cols * rows).fill(far), room, dust: 260 };
}

/** The marker is a flat edge with slightly rounded corners: half its length along the edge, and half its thickness. */
export function markerTip(width: number): { long: number; thick: number } {
  const thick = Math.max(5, width * 0.15);
  return { long: Math.max(0, width / 2 - thick), thick };
}

/** How wide the brush is at each point of a line, as a radius. It lands and leaves narrow. */
export function brushRadii(line: readonly number[], width: number): number[] {
  const count = line.length / 3;
  const along = [0];
  for (let index = 1; index < count; index += 1) along.push(along[index - 1] + Math.hypot(line[index * 3] - line[index * 3 - 3], line[index * 3 + 1] - line[index * 3 - 2]));
  const total = along[count - 1];
  const land = Math.min(width * 0.8, total * 0.3);
  const leave = Math.min(width * 1.8, total * 0.45);
  return along.map((distance, index) => {
    const pressed = 0.4 + 0.75 * line[index * 3 + 2];
    const start = land > 0 ? Math.min(1, 0.45 + (0.55 * distance) / land) : 1;
    const end = leave > 0 ? Math.min(1, 0.2 + (0.8 * (total - distance)) / leave) : 1;
    return Math.max(5, (width / 2) * pressed * start * end);
  });
}

/** The ink that a line has at its thickest place, in square units: what a single tap of the pen leaves. */
export function tapOf(line: readonly number[], nib: Nib): number {
  if (nib.pen === "marker") {
    const { long, thick } = markerTip(nib.width);
    return Math.PI * thick * thick + 4 * long * thick;
  }
  const radius = nib.pen === "brush" ? brushRadii(line, nib.width).reduce((most, one) => Math.max(most, one), 0) : nib.width / 2;
  return Math.PI * radius * radius;
}

/** How far the ink can reach from the middle of the line. */
export const reachOf = (nib: Nib) => (nib.pen === "brush" ? nib.width * 0.6 : nib.width / 2) + 1;

/** Leaves out points of x, y, radius triplets that lie on the way anyway, within a third of a unit. */
function thinned(line: readonly number[], slack = 0.3): number[] {
  const count = line.length / 3;
  if (count < 3) return [...line];
  const keep = new Uint8Array(count);
  keep[0] = 1;
  keep[count - 1] = 1;
  const open: [number, number][] = [[0, count - 1]];
  for (let span = open.pop(); span; span = open.pop()) {
    const [first, last] = span;
    const ax = line[first * 3];
    const ay = line[first * 3 + 1];
    const ar = line[first * 3 + 2];
    const dx = line[last * 3] - ax;
    const dy = line[last * 3 + 1] - ay;
    const dr = line[last * 3 + 2] - ar;
    const square = dx * dx + dy * dy;
    let worst = slack;
    let at = -1;
    for (let index = first + 1; index < last; index += 1) {
      const px = line[index * 3] - ax;
      const py = line[index * 3 + 1] - ay;
      const t = square ? Math.max(0, Math.min(1, (px * dx + py * dy) / square)) : 0;
      const off = Math.max(length(px - dx * t, py - dy * t), Math.abs(line[index * 3 + 2] - ar - dr * t));
      if (off > worst) {
        worst = off;
        at = index;
      }
    }
    if (at < 0) continue;
    keep[at] = 1;
    open.push([first, at], [at, last]);
  }
  const out: number[] = [];
  for (let index = 0; index < count; index += 1) if (keep[index]) out.push(line[index * 3], line[index * 3 + 1], line[index * 3 + 2]);
  return out;
}

/** Math.hypot guards against overflow, which nobody needs here and which makes it many times slower. */
const length = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** Runs the pen along a line of x, y, pressure triplets, laying ink or taking it away. */
export function sweep(field: Field, middle: readonly number[], nib: Nib, erase = false): void {
  if (middle.length < 3) return;
  const brush = nib.pen === "brush" ? brushRadii(middle, nib.width) : null;
  const line = thinned(middle.map((value, at) => (at % 3 === 2 ? (brush ? brush[(at - 2) / 3] : nib.width / 2) : value)));
  const count = line.length / 3;
  const { left, bottom, cols, rows, data } = field;
  const margin = 2.5 * step + field.room;
  const tip = markerTip(nib.width);
  const turned = (nib.angle * Math.PI) / 180;
  const nx = Math.cos(turned) * tip.long;
  const ny = Math.sin(turned) * tip.long;

  for (let index = 0; index < Math.max(1, count - 1); index += 1) {
    const ax = line[index * 3];
    const ay = line[index * 3 + 1];
    const next = Math.min(count - 1, index + 1) * 3;
    const bx = line[next];
    const by = line[next + 1];
    const from = line[index * 3 + 2];
    const more = line[next + 2] - from;
    const wide = Math.max(from, from + more);
    const col0 = Math.max(0, Math.floor((Math.min(ax, bx) - wide - margin - left) / step));
    const col1 = Math.min(cols - 1, Math.ceil((Math.max(ax, bx) + wide + margin - left) / step));
    const row0 = Math.max(0, Math.floor((Math.min(ay, by) - wide - margin - bottom) / step));
    const row1 = Math.min(rows - 1, Math.ceil((Math.max(ay, by) + wide + margin - bottom) / step));
    const dx = bx - ax;
    const dy = by - ay;
    const square = dx * dx + dy * dy;
    for (let row = row0; row <= row1; row += 1) {
      const y = bottom + row * step;
      for (let col = col0; col <= col1; col += 1) {
        const x = left + col * step;
        let distance: number;
        if (nib.pen === "marker") distance = toSlab(x - ax, y - ay, dx, dy, nx, ny) - tip.thick;
        else {
          const t = square ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / square)) : 0;
          distance = length(x - ax - dx * t, y - ay - dy * t) - from - more * t;
        }
        const at = row * cols + col;
        if (erase) {
          if (-distance > data[at]) data[at] = -distance;
        } else if (distance < data[at]) data[at] = distance;
      }
    }
  }
}

/** Squared distance from p to the straight line from 0 to (x, y). */
function toLine(px: number, py: number, x: number, y: number): number {
  const square = x * x + y * y;
  const t = square ? Math.max(0, Math.min(1, (px * x + py * y) / square)) : 0;
  const dx = px - x * t;
  const dy = py - y * t;
  return dx * dx + dy * dy;
}

/** Signed distance to the area that an edge from -n to n covers while it moves from 0 to d. */
function toSlab(px: number, py: number, dx: number, dy: number, nx: number, ny: number): number {
  const outside = Math.sqrt(Math.min(toLine(px + nx, py + ny, 2 * nx, 2 * ny), toLine(px + nx - dx, py + ny - dy, 2 * nx, 2 * ny), toLine(px + nx, py + ny, dx, dy), toLine(px - nx, py - ny, dx, dy)));
  const cross = dx * ny - dy * nx;
  if (Math.abs(cross) < 1e-6) return outside;
  // In the slanted square of d and n: 0..1 along the way, -1..1 along the edge.
  const along = (px * ny - py * nx) / cross;
  const across = (dx * py - dy * px) / cross;
  return along > 0 && along < 1 && across > -1 && across < 1 ? -outside : outside;
}

/** Lays filled polygons (counter-clockwise ink, clockwise holes), or their area made fatter by `grow`. */
export function fill(field: Field, loops: readonly Loop[], grow = 0): void {
  const { left, bottom, cols, rows, data } = field;
  const near = new Float32Array(cols * rows).fill(far);
  const winding = new Int16Array(cols * rows);
  const margin = 2.5 * step + field.room + Math.abs(grow);
  for (const loop of loops) {
    for (let at = 0, before = loop.length - 2; at < loop.length; before = at, at += 2) {
      const ax = loop[before];
      const ay = loop[before + 1];
      const bx = loop[at];
      const by = loop[at + 1];
      const dx = bx - ax;
      const dy = by - ay;
      const col0 = Math.max(0, Math.floor((Math.min(ax, bx) - margin - left) / step));
      const col1 = Math.min(cols - 1, Math.ceil((Math.max(ax, bx) + margin - left) / step));
      const row0 = Math.max(0, Math.floor((Math.min(ay, by) - margin - bottom) / step));
      const row1 = Math.min(rows - 1, Math.ceil((Math.max(ay, by) + margin - bottom) / step));
      for (let row = row0; row <= row1; row += 1) {
        const y = bottom + row * step;
        for (let col = col0; col <= col1; col += 1) {
          const distance = Math.sqrt(toLine(left + col * step - ax, y - ay, dx, dy));
          const place = row * cols + col;
          if (distance < near[place]) near[place] = distance;
        }
        // Everything to the right of an edge is one step further round the loop.
        if ((ay <= y) !== (by <= y)) {
          const x = ax + ((y - ay) / dy) * dx;
          const first = Math.max(0, Math.ceil((x - left) / step));
          if (first < cols) winding[row * cols + first] += dy > 0 ? -1 : 1;
        }
      }
    }
  }
  for (let row = 0; row < rows; row += 1) {
    let sum = 0;
    for (let col = 0; col < cols; col += 1) {
      const place = row * cols + col;
      sum += winding[place];
      const distance = (sum ? -near[place] : near[place]) - grow;
      if (distance < data[place]) data[place] = distance;
    }
  }
}

export const fillContours = (field: Field, contours: readonly Contour[], grow = 0) =>
  fill(
    field,
    contours.map((contour) => flatten(contour, 8)),
    grow,
  );
