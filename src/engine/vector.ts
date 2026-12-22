// Shapes in font units: 1000 to the em, x to the right, y up, the baseline at 0.

/**
 * A closed outline. The first entry is the start [x, y]. Then come lines
 * [x, y] and cubic curves [x1, y1, x2, y2, x, y]. It closes with a line.
 */
export type Contour = readonly (readonly number[])[];
export type Box = { left: number; bottom: number; right: number; top: number };
/** A flat list x0, y0, x1, y1, … of a closed polygon. */
export type Loop = readonly number[];

export const nothing: Box = { left: 0, bottom: 0, right: 0, top: 0 };

/** Changes every point of a contour. Mirroring turns the contour round, so that filled stays filled. */
export function mapContour(contour: Contour, move: (x: number, y: number) => [number, number], mirrored = false): Contour {
  const moved = contour.map((entry) => {
    const out: number[] = [];
    for (let at = 0; at < entry.length; at += 2) out.push(...move(entry[at], entry[at + 1]));
    return out;
  });
  return mirrored ? reversed(moved) : moved;
}

/** The same outline, travelled the other way. */
export function reversed(contour: Contour): Contour {
  const last = contour[contour.length - 1];
  const out: number[][] = [last.slice(-2)];
  for (let at = contour.length - 1; at > 0; at -= 1) {
    const [x, y] = contour[at - 1].slice(-2);
    const entry = contour[at];
    out.push(entry.length === 6 ? [entry[2], entry[3], entry[0], entry[1], x, y] : [x, y]);
  }
  return out;
}

/** The outline as a polygon. Curves are cut into pieces of about `size` units. */
export function flatten(contour: Contour, size = 12): number[] {
  let [x, y] = contour[0];
  const loop = [x, y];
  for (let at = 1; at < contour.length; at += 1) {
    const entry = contour[at];
    if (entry.length === 2) loop.push(entry[0], entry[1]);
    else {
      const [x1, y1, x2, y2, x3, y3] = entry;
      const length = Math.hypot(x1 - x, y1 - y) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2);
      const steps = Math.max(2, Math.min(40, Math.ceil(length / size)));
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        const u = 1 - t;
        const a = u * u * u;
        const b = 3 * u * u * t;
        const c = 3 * u * t * t;
        const d = t * t * t;
        loop.push(a * x + b * x1 + c * x2 + d * x3, a * y + b * y1 + c * y2 + d * y3);
      }
    }
    x = entry[entry.length - 2];
    y = entry[entry.length - 1];
  }
  return loop;
}

/** Twice the area inside a polygon: positive when it runs counter-clockwise. */
export function doubleArea(loop: Loop): number {
  let sum = 0;
  for (let at = 0, before = loop.length - 2; at < loop.length; before = at, at += 2) sum += loop[before] * loop[at + 1] - loop[at] * loop[before + 1];
  return sum;
}

export function perimeter(loop: Loop): number {
  let sum = 0;
  for (let at = 0, before = loop.length - 2; at < loop.length; before = at, at += 2) sum += Math.hypot(loop[at] - loop[before], loop[at + 1] - loop[before + 1]);
  return sum;
}

export function boxOfLoops(loops: readonly Loop[]): Box | null {
  let left = Number.POSITIVE_INFINITY;
  let bottom = left;
  let right = -left;
  let top = -left;
  for (const loop of loops) {
    for (let at = 0; at < loop.length; at += 2) {
      left = Math.min(left, loop[at]);
      right = Math.max(right, loop[at]);
      bottom = Math.min(bottom, loop[at + 1]);
      top = Math.max(top, loop[at + 1]);
    }
  }
  return left <= right ? { left, bottom, right, top } : null;
}

export const boxOf = (contours: readonly Contour[]): Box | null => boxOfLoops(contours.map((contour) => flatten(contour, 6)));

const short = (value: number) => String(Math.round(value * 10) / 10);

/** An SVG path. y points up in fonts and down on screens, so it is turned over unless `upright`. */
export function pathData(contours: readonly Contour[], upright = false): string {
  const flip = upright ? 1 : -1;
  let path = "";
  for (const contour of contours) {
    contour.forEach((entry, index) => {
      path += index === 0 ? "M" : entry.length === 6 ? "C" : "L";
      path += entry.map((value, at) => short(at % 2 ? value * flip : value)).join(" ");
    });
    path += "Z";
  }
  return path;
}

/** An SVG path of polygons, for shapes that change with every movement of the pen. */
export function loopData(loops: readonly Loop[]): string {
  let path = "";
  for (const loop of loops) {
    for (let at = 0; at < loop.length; at += 2) path += `${at ? "L" : "M"}${short(loop[at])} ${short(-loop[at + 1])}`;
    path += "Z";
  }
  return path;
}
