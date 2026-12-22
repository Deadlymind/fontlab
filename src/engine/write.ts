// Letters written down as text: each number pair is a place the pen passes
// through, "!" is a sharp turn and "/" lifts the pen.
import type { Stroke } from "./letter";

type Pen = Pick<Stroke, "pen" | "width" | "angle" | "smooth">;
type Point = readonly [number, number];

/** A calm curve through all points (centripetal Catmull-Rom), as closely spaced points. */
function through(points: readonly Point[]): Point[] {
  if (points.length < 3) return [...points];
  const beyond = (from: Point, around: Point): Point => [2 * around[0] - from[0], 2 * around[1] - from[1]];
  const all = [beyond(points[1], points[0]), ...points, beyond(points[points.length - 2], points[points.length - 1])];
  const apart = (a: Point, b: Point) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1;
  const out: Point[] = [];
  for (let at = 1; at < all.length - 2; at += 1) {
    const [a, b, c, d] = all.slice(at - 1, at + 3);
    const t1 = apart(a, b);
    const t2 = t1 + apart(b, c);
    const t3 = t2 + apart(c, d);
    const steps = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 14));
    for (let step = at === 1 ? 0 : 1; step <= steps; step += 1) {
      const t = t1 + ((t2 - t1) * step) / steps;
      const mix = (p: Point, q: Point, from: number, to: number): Point => {
        const k = (t - from) / (to - from);
        return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
      };
      const second = mix(b, c, t1, t2);
      out.push(mix(mix(mix(a, b, 0, t1), second, 0, t2), mix(second, mix(c, d, t2, t3), t1, t3), t1, t2));
    }
  }
  return out;
}

const tenth = (value: number) => Math.round(value * 10) / 10;

export function writeWays(ways: string, pen: Pen, move: (x: number, y: number) => Point = (x, y) => [x, y]): Stroke[] {
  return ways.split("/").filter((way) => way.trim()).map((way) => {
    const points: number[] = [];
    let run: Point[] = [];
    const pairs = way.trim().split(/\s+/);
    pairs.forEach((pair, index) => {
      const [x, y] = pair.replace("!", "").split(",").map(Number);
      const place = move(x, y);
      run.push(place);
      if (!pair.endsWith("!") && index < pairs.length - 1) return;
      for (const [px, py] of through(run)) points.push(tenth(px), tenth(py), 0.6);
      run = [place];
    });
    return { pen: pen.pen, width: pen.width, angle: pen.angle, smooth: pen.smooth, points };
  });
}
