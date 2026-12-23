// Turns a dense polygon into the few curves a type designer would draw: points
// sit on the corners and on the outermost places left, right, top and bottom,
// where the curve runs exactly upright or level.
// The curves themselves are fitted the way Philip J. Schneider described in
// "An Algorithm for Automatically Fitting Digitized Curves" (1990).
import { type Contour, type Loop, perimeter } from "./vector";

type Spot = { at: number; corner: boolean; tx: number; ty: number };

/** Distance between the points the fitting looks at. */
const pace = 4;
/** How far a curve has to come back, in units, before its turning point counts as one. */
const prominent = 5;

function evenly(loop: Loop): number[] {
  const count = loop.length / 2;
  let length = 0;
  for (let at = 0, before = count - 1; at < count; before = at, at += 1) length += Math.hypot(loop[at * 2] - loop[before * 2], loop[at * 2 + 1] - loop[before * 2 + 1]);
  const wanted = Math.max(24, Math.round(length / pace));
  const size = length / wanted;
  const out: number[] = [];
  let travelled = 0;
  let mark = 0;
  for (let at = 0; at < count && out.length < wanted * 2; at += 1) {
    const to = ((at + 1) % count) * 2;
    const dx = loop[to] - loop[at * 2];
    const dy = loop[to + 1] - loop[at * 2 + 1];
    const part = Math.hypot(dx, dy);
    while (part > 0 && mark <= travelled + part && out.length < wanted * 2) {
      const t = (mark - travelled) / part;
      out.push(loop[at * 2] + dx * t, loop[at * 2 + 1] + dy * t);
      mark += size;
    }
    travelled += part;
  }
  return out;
}

/** The angle between two directions, 0 to π. */
function between(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
}

function findSpots(points: number[]): Spot[] {
  const count = points.length / 2;
  const x = (at: number) => points[(((at % count) + count) % count) * 2];
  const y = (at: number) => points[(((at % count) + count) % count) * 2 + 1];
  const spots: Spot[] = [];

  // Corners: the direction changes a lot within a very short way.
  const turns = Array.from({ length: count }, (_, at) => between(x(at) - x(at - 2), y(at) - y(at - 2), x(at + 2) - x(at), y(at + 2) - y(at)));
  const turn = (at: number) => turns[((at % count) + count) % count];
  for (let at = 0; at < count; at += 1) {
    if (turn(at) < 0.75) continue;
    let best = true;
    for (let near = 1; near <= 3 && best; near += 1) best = turn(at - near) < turn(at) && turn(at + near) <= turn(at);
    if (best) spots.push({ at, corner: true, tx: 0, ty: 0 });
  }

  // Outermost places, on both axes. A level stretch gets a point at each end.
  for (const axis of [0, 1]) {
    const value = axis ? y : x;
    for (const sign of [1, -1]) {
      /** From here on, does the outline fall away by a clear amount before it rises above this place again? */
      const falls = (from: number, way: number) => {
        const here = value(from) * sign;
        for (let far = 1; far < count; far += 1) {
          const other = value(from + far * way) * sign;
          if (other > here || (other === here && way < 0)) return false;
          if (here - other >= prominent) return true;
        }
        return false;
      };
      for (let at = 0; at < count; at += 1) {
        if (!falls(at, -1) || !falls(at, 1)) continue;
        const here = value(at) * sign;
        let first = at;
        let last = at;
        while (at - first < count && here - value(first - 1) * sign < 0.3) first -= 1;
        while (last - at < count && here - value(last + 1) * sign < 0.3) last += 1;
        const places = (last - first) * pace > 60 ? [first, last] : [Math.round((first + last) / 2)];
        for (const place of places) {
          const way = Math.sign(axis ? x(place + 2) - x(place - 2) : y(place + 2) - y(place - 2)) || 1;
          spots.push({ at: ((place % count) + count) % count, corner: false, tx: axis ? way : 0, ty: axis ? 0 : way });
        }
      }
    }
  }

  // Where two are close together the corner wins, then the first one.
  spots.sort((a, b) => Number(b.corner) - Number(a.corner) || a.at - b.at);
  const kept: Spot[] = [];
  for (const spot of spots) {
    const apart = (other: Spot) => Math.min(Math.abs(spot.at - other.at), count - Math.abs(spot.at - other.at));
    if (kept.every((other) => apart(other) >= (spot.corner && other.corner ? 2 : 4))) kept.push(spot);
  }
  if (!kept.length) kept.push({ at: 0, corner: false, tx: x(2) - x(-2), ty: y(2) - y(-2) });
  return kept.sort((a, b) => a.at - b.at);
}

/** Puts a corner back where its two sides meet: the grid had cut it off a little. */
function sharpen(points: number[], at: number): void {
  const count = points.length / 2;
  const x = (index: number) => points[(((index % count) + count) % count) * 2];
  const y = (index: number) => points[(((index % count) + count) % count) * 2 + 1];
  const ax = x(at - 2);
  const ay = y(at - 2);
  const adx = ax - x(at - 4);
  const ady = ay - y(at - 4);
  const bx = x(at + 2);
  const by = y(at + 2);
  const bdx = bx - x(at + 4);
  const bdy = by - y(at + 4);
  const cross = adx * bdy - ady * bdx;
  if (Math.abs(cross) < 1e-3) return;
  const t = ((bx - ax) * bdy - (by - ay) * bdx) / cross;
  const cx = ax + adx * t;
  const cy = ay + ady * t;
  if (t < 0 || Math.hypot(cx - x(at), cy - y(at)) > 5) return;
  points[at * 2] = cx;
  points[at * 2 + 1] = cy;
}

const unit = (x: number, y: number): [number, number] => {
  const length = Math.hypot(x, y) || 1;
  return [x / length, y / length];
};

/** The curve through a run of points with these directions at its ends, or several when one is not enough. */
function fitRun(points: readonly number[], start: readonly [number, number], end: readonly [number, number], tolerance: number, out: number[][], depth = 0): void {
  const count = points.length / 2;
  const lastX = points[count * 2 - 2];
  const lastY = points[count * 2 - 1];
  const dx = lastX - points[0];
  const dy = lastY - points[1];
  const chord = Math.hypot(dx, dy);
  // Straight enough to be a line?
  if (chord > 0) {
    let bend = 0;
    for (let at = 1; at < count - 1; at += 1) bend = Math.max(bend, Math.abs((points[at * 2] - points[0]) * dy - (points[at * 2 + 1] - points[1]) * dx) / chord);
    const straight = between(start[0], start[1], dx, dy) < 0.14 && between(-end[0], -end[1], dx, dy) < 0.14;
    if (count <= 2 || bend < 0.45 || (bend < 0.8 && straight)) {
      out.push([lastX, lastY]);
      return;
    }
  } else if (count <= 2) return;

  // How far along the curve each point probably is.
  const along = [0];
  for (let at = 1; at < count; at += 1) along.push(along[at - 1] + Math.hypot(points[at * 2] - points[at * 2 - 2], points[at * 2 + 1] - points[at * 2 - 1]));
  const total = along[count - 1] || 1;
  for (let at = 0; at < count; at += 1) along[at] /= total;

  let split = count >> 1;
  let worst = Number.POSITIVE_INFINITY;
  for (let round = 0; round < 7; round += 1) {
    const curve = solve(points, along, start, end, chord, total);
    worst = 0;
    for (let at = 1; at < count - 1; at += 1) {
      const [px, py] = place(curve, along[at]);
      const distance = Math.hypot(px - points[at * 2], py - points[at * 2 + 1]);
      if (distance > worst) {
        worst = distance;
        split = at;
      }
    }
    if (worst <= tolerance) {
      out.push(curve.slice(2));
      return;
    }
    if (worst > tolerance * 9) break;
    for (let at = 1; at < count - 1; at += 1) along[at] = nearer(curve, points[at * 2], points[at * 2 + 1], along[at]);
  }
  if (count < 5 || depth > 12) {
    out.push([lastX, lastY]);
    return;
  }
  split = Math.min(count - 3, Math.max(2, split));
  const reach = Math.min(2, split, count - 1 - split);
  const middle = unit(points[(split - reach) * 2] - points[(split + reach) * 2], points[(split - reach) * 2 + 1] - points[(split + reach) * 2 + 1]);
  fitRun(points.slice(0, split * 2 + 2), start, middle, tolerance, out, depth + 1);
  fitRun(points.slice(split * 2), [-middle[0], -middle[1]], end, tolerance, out, depth + 1);
}

/** Least squares for the lengths of the two handles. Longer than the way itself (`total`) they would tie a knot into the curve. */
function solve(points: readonly number[], along: readonly number[], start: readonly [number, number], end: readonly [number, number], chord: number, total: number): number[] {
  const count = points.length / 2;
  const x0 = points[0];
  const y0 = points[1];
  const x3 = points[count * 2 - 2];
  const y3 = points[count * 2 - 1];
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let r0 = 0;
  let r1 = 0;
  for (let at = 0; at < count; at += 1) {
    const t = along[at];
    const u = 1 - t;
    const b0 = u * u * u;
    const b1 = 3 * t * u * u;
    const b2 = 3 * t * t * u;
    const b3 = t * t * t;
    const ax = start[0] * b1;
    const ay = start[1] * b1;
    const bx = end[0] * b2;
    const by = end[1] * b2;
    c00 += ax * ax + ay * ay;
    c01 += ax * bx + ay * by;
    c11 += bx * bx + by * by;
    const qx = points[at * 2] - (x0 * (b0 + b1) + x3 * (b2 + b3));
    const qy = points[at * 2 + 1] - (y0 * (b0 + b1) + y3 * (b2 + b3));
    r0 += ax * qx + ay * qy;
    r1 += bx * qx + by * qy;
  }
  const determinant = c00 * c11 - c01 * c01;
  let first = determinant ? (r0 * c11 - r1 * c01) / determinant : 0;
  let second = determinant ? (c00 * r1 - c01 * r0) / determinant : 0;
  const least = chord * 0.02;
  if (!(first > least) || !(second > least) || first + second > total) {
    first = chord / 3;
    second = chord / 3;
  }
  return [x0, y0, x0 + start[0] * first, y0 + start[1] * first, x3 + end[0] * second, y3 + end[1] * second, x3, y3];
}

function place([x0, y0, x1, y1, x2, y2, x3, y3]: readonly number[], t: number): [number, number] {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3];
}

/** One step of Newton's method towards the place on the curve that is nearest to the point. */
function nearer(curve: readonly number[], x: number, y: number, t: number): number {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = curve;
  const u = 1 - t;
  const [px, py] = place(curve, t);
  const dx = 3 * (u * u * (x1 - x0) + 2 * u * t * (x2 - x1) + t * t * (x3 - x2));
  const dy = 3 * (u * u * (y1 - y0) + 2 * u * t * (y2 - y1) + t * t * (y3 - y2));
  const ddx = 6 * (u * (x2 - 2 * x1 + x0) + t * (x3 - 2 * x2 + x1));
  const ddy = 6 * (u * (y2 - 2 * y1 + y0) + t * (y3 - 2 * y2 + y1));
  const slope = dx * dx + dy * dy + (px - x) * ddx + (py - y) * ddy;
  if (!slope) return t;
  return Math.min(1, Math.max(0, t - ((px - x) * dx + (py - y) * dy) / slope));
}

/** Curves that stay within `most` units of the polygon, and closer around a small dot. Coordinates are whole units, as in a font file. */
export function fitLoop(loop: Loop, most = 2): Contour {
  const tolerance = Math.min(most, Math.max(0.5, perimeter(loop) / 60));
  const points = evenly(loop);
  const count = points.length / 2;
  const spots = findSpots(points);
  for (const spot of spots) if (spot.corner) sharpen(points, spot.at);

  const entries: number[][] = [[points[spots[0].at * 2], points[spots[0].at * 2 + 1]]];
  spots.forEach((from, index) => {
    const to = spots[(index + 1) % spots.length];
    const length = (to.at - from.at + count) % count || count;
    const run: number[] = [];
    for (let near = 0; near <= length; near += 1) {
      // The neighbours of a corner still carry the bevel of the grid.
      if ((near === 1 && from.corner && length > 4) || (near === length - 1 && to.corner && length > 4)) continue;
      const at = ((from.at + near) % count) * 2;
      run.push(points[at], points[at + 1]);
    }
    const size = run.length / 2;
    const ahead = Math.min(2, size - 1);
    const start = from.corner ? unit(run[ahead * 2] - run[0], run[ahead * 2 + 1] - run[1]) : unit(from.tx, from.ty);
    const end = to.corner ? unit(run[(size - 1 - ahead) * 2] - run[size * 2 - 2], run[(size - 1 - ahead) * 2 + 1] - run[size * 2 - 1]) : unit(-to.tx, -to.ty);
    fitRun(run, start, end, tolerance, entries);
  });
  return tidy(entries);
}

/** The curves for several polygons. Two points with a line between them cover nothing. With a curve they do: a half moon, such as the white in a flat loop. */
export const fitLoops = (loops: readonly Loop[], most?: number): Contour[] => loops.map((loop) => fitLoop(loop, most)).filter((contour) => contour.length > 2 || contour.some((entry) => entry.length === 6));

/** Whole numbers, no points on top of each other, and no point in the middle of a straight line. */
function tidy(entries: readonly number[][]): Contour {
  const whole = entries.map((entry) => entry.map(Math.round));
  const out: number[][] = [whole[0]];
  for (const entry of whole.slice(1)) {
    const [bx, by] = out[out.length - 1].slice(-2);
    const [x, y] = entry.slice(-2);
    if (x === bx && y === by) continue;
    const before = out[out.length - 2];
    if (entry.length === 2 && before && out[out.length - 1].length === 2) {
      const [ax, ay] = before.slice(-2);
      const bend = Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / (Math.hypot(x - ax, y - ay) || 1);
      if (bend < 0.6 && (bx - ax) * (x - bx) + (by - ay) * (y - by) > 0) out.pop();
    }
    out.push(entry);
  }
  // The end meets the start: a closing line is drawn by itself.
  const [sx, sy] = out[0];
  const last = out[out.length - 1];
  if (last.length === 2 && last[0] === sx && last[1] === sy && out.length > 2) out.pop();
  return out;
}
