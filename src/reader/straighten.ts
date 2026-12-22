import { type Plane, planeFrom } from "@/engine/sheet/plane";
import { frame, marks } from "@/engine/sheet/layout";

type Point = readonly [number, number];

/**
 * The CSS transform that lays a photographed sheet flat in a box. `corners` are the marks in the
 * photo, 0 to 1 in both directions; width and height are the size of the box on screen, which the
 * photo fills completely.
 */
export function straighten(corners: readonly Point[], width: number, height: number): string | null {
  const margin = 0.03;
  const scale = Math.min((width * (1 - 2 * margin)) / frame.width, (height * (1 - 2 * margin)) / frame.height);
  const [left, top] = [(width - frame.width * scale) / 2, (height - frame.height * scale) / 2];
  const plane = planeFrom(
    corners.map(([x, y]) => [x * width, y * height] as const),
    marks.map(([x, y]) => [left + x * scale, top + y * scale] as const),
  );
  return plane ? matrix(plane) : null;
}

/** A flat projection as a 4 by 4 matrix, column by column. */
const matrix = ([a, b, c, d, e, f, g, h, i]: Plane) => `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, i].map((value) => +(value / i).toFixed(9)).join(",")})`;
