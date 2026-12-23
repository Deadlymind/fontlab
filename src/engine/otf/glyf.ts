// The outlines of a TrueType font: quadratic curves, ink on the right.
import { type Box, boxOfLoops, type Contour, mapContour, nothing, reversed } from "../vector";
import { Bytes } from "./bytes";
import type { FontGlyph } from "./font";

type Point = [x: number, y: number, on: boolean];

/** A cubic curve becomes as many quadratic ones as it needs to stay within 0.4 units. */
function quadratics([x0, y0]: readonly number[], [x1, y1, x2, y2, x3, y3]: readonly number[], out: Point[]): void {
  const off = (Math.sqrt(3) / 36) * Math.hypot(x3 - 3 * x2 + 3 * x1 - x0, y3 - 3 * y2 + 3 * y1 - y0);
  const parts = Math.max(1, Math.min(8, Math.ceil(Math.cbrt(off / 0.4))));
  const at = (t: number): [number, number] => {
    const u = 1 - t;
    const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3];
  };
  const slope = (t: number): [number, number] => {
    const u = 1 - t;
    return [3 * (u * u * (x1 - x0) + 2 * u * t * (x2 - x1) + t * t * (x3 - x2)), 3 * (u * u * (y1 - y0) + 2 * u * t * (y2 - y1) + t * t * (y3 - y2))];
  };
  for (let part = 0; part < parts; part += 1) {
    const from = part / parts;
    const to = (part + 1) / parts;
    const [ax, ay] = at(from);
    const [bx, by] = at(to);
    const [sx, sy] = slope(from);
    const [ex, ey] = slope(to);
    const third = (to - from) / 3;
    // The handle of the quadratic curve from both handles of this part of the cubic one.
    const cx = (3 * (ax + sx * third + bx - ex * third) - ax - bx) / 4;
    const cy = (3 * (ay + sy * third + by - ey * third) - ay - by) / 4;
    out.push([Math.round(cx), Math.round(cy), false], [Math.round(bx), Math.round(by), true]);
  }
}

function pointsOf(contour: Contour): Point[] {
  const out: Point[] = [[Math.round(contour[0][0]), Math.round(contour[0][1]), true]];
  for (let at = 1; at < contour.length; at += 1) {
    const entry = contour[at];
    if (entry.length === 2) out.push([Math.round(entry[0]), Math.round(entry[1]), true]);
    else quadratics(contour[at - 1].slice(-2), entry, out);
  }
  const last = out[out.length - 1];
  if (out.length > 1 && last[2] && last[0] === out[0][0] && last[1] === out[0][1]) out.pop();
  return out;
}

type Written = { bytes: Uint8Array; points: number; contours: number; box: Box | null };
function glyphData(glyph: FontGlyph): Written {
  const loops = glyph.pieces.flatMap(({ outline, dx, dy }) => outline.contours.map((contour) => pointsOf(reversed(mapContour(contour, (x, y) => [x + dx, y + dy]))))).filter((loop) => loop.length > 2);
  if (!loops.length) return { bytes: new Uint8Array(0), points: 0, contours: 0, box: null };
  const points = loops.flat();
  // As the format asks, around all points, also those beside a curve.
  const box = boxOfLoops([points.flatMap(([x, y]) => [x, y])]) ?? nothing;
  const out = new Bytes().u16(loops.length, box.left, box.bottom, box.right, box.top);
  let last = -1;
  for (const loop of loops) {
    last += loop.length;
    out.u16(last);
  }
  out.u16(0);
  const flags = new Bytes();
  const across = new Bytes();
  const up = new Bytes();
  let [x, y] = [0, 0];
  for (const [toX, toY, on] of points) {
    let flag = on ? 1 : 0;
    const step = (delta: number, bytes: Bytes, short: number, same: number) => {
      if (!delta) flag |= same;
      else if (Math.abs(delta) < 256) {
        flag |= short | (delta > 0 ? same : 0);
        bytes.u8(Math.abs(delta));
      } else bytes.u16(delta);
    };
    step(toX - x, across, 2, 16);
    step(toY - y, up, 4, 32);
    flags.u8(flag);
    x = toX;
    y = toY;
  }
  return { bytes: out.add(flags.done()).add(across.done()).add(up.done()).pad().done(), points: points.length, contours: loops.length, box };
}

export function glyfTables(glyphs: readonly FontGlyph[]): { glyf: Uint8Array; loca: Uint8Array; maxPoints: number; maxContours: number; boxes: (Box | null)[] } {
  const glyf = new Bytes();
  const loca = new Bytes().u32(0);
  let maxPoints = 0;
  let maxContours = 0;
  const boxes: (Box | null)[] = [];
  for (const glyph of glyphs) {
    const { bytes, points, contours, box } = glyphData(glyph);
    boxes.push(box);
    glyf.add(bytes);
    loca.u32(glyf.length);
    maxPoints = Math.max(maxPoints, points);
    maxContours = Math.max(maxContours, contours);
  }
  return { glyf: glyf.length ? glyf.done() : new Uint8Array(4), loca: loca.done(), maxPoints, maxContours, boxes };
}
