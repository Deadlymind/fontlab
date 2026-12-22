// The white between two neighbours as a shape, the way the spacing sees it.
import { type Placed, together, zoneOf } from "./face";
import { depthOf, lowest, profileOf, rowHeight } from "./spacing";

export type White = {
  /** SVG path, y pointing down. Empty when the two have nothing opposite each other. */
  readonly path: string;
  readonly middle: number;
};

export function whiteBetween(before: Placed, after: Placed, space: number): White {
  const [a, b] = [together(before.glyph.pieces), together(after.glyph.pieces)];
  const [left, right] = [profileOf(a), profileOf(b)];
  const [end, start] = [before.x + a.box.right, after.x + b.box.left];
  const middle = (end + start) / 2;
  // Small letters meet up to the x-height, capitals over their whole height.
  const top = zoneOf(before.glyph.character) === "small" || zoneOf(after.glyph.character) === "small" ? 470 : 700;
  const from = Math.max(0, Math.round(-lowest / rowHeight), Math.min(left.first, right.first));
  const to = Math.min(Math.round((top - lowest) / rowHeight) - 1, Math.max(left.last, right.last));
  if (to < from) return { path: "", middle };
  const depth = depthOf(space) / 2 + 30;
  const one: string[] = [];
  const other: string[] = [];
  for (let row = from; row <= to; row += 1) {
    const y = -(lowest + row * rowHeight);
    const x1 = Math.round(end - Math.min(depth, left.right[row]));
    const x2 = Math.round(start + Math.min(depth, right.left[row]));
    one.push(`${x1} ${y}`, `${x1} ${y - rowHeight}`);
    other.push(`${x2} ${y}`, `${x2} ${y - rowHeight}`);
  }
  return { path: `M${one.join("L")}L${other.reverse().join("L")}Z`, middle };
}
