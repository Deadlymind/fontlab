// In a font file every glyph is one drawing. Where parts of it lie over each other, such as the two halves of æ or
// the cedilla under a ç, they melt into one shape here, as strokes of the pen do. Programs that draw only the edge
// of letters, or let something show through them, would show the parts otherwise.
import type { Piece } from "./derive";
import type { Face, Glyph } from "./face";
import { type Outline, outlineOf } from "./letter";
import { doubleArea, flatten, mapContour } from "./vector";

const inkOf = ({ contours }: Outline): number => contours.filter((contour) => doubleArea(flatten(contour)) > 0).length;

/** Do the boxes of two parts meet? */
function near(a: Piece, b: Piece): boolean {
  const [one, two] = [a.outline.box, b.outline.box];
  return one.left + a.dx <= two.right + b.dx && two.left + b.dx <= one.right + a.dx && one.bottom + a.dy <= two.top + b.dy && two.bottom + b.dy <= one.top + a.dy;
}

/** Parts whose boxes meet, directly or through another part. */
function clusters(pieces: readonly Piece[]): Piece[][] {
  const found: Piece[][] = [];
  for (const piece of pieces) {
    const joined = found.filter((cluster) => cluster.some((other) => near(piece, other)));
    for (const cluster of joined) found.splice(found.indexOf(cluster), 1);
    found.push([...joined.flat(), piece]);
  }
  return found;
}

type Known = { readonly parts: readonly Piece[]; readonly solid: Outline | null };
/** What was melted before, by the first part. Places count from there, so that a glyph with other space around it is the same. */
const known = new WeakMap<Outline, Known[]>();

/** The parts as one outline, or null when they only stand near each other. */
function solidOf(parts: readonly Piece[]): Outline | null {
  const before = known.get(parts[0].outline) ?? [];
  const same = before.find((one) => one.parts.length === parts.length && one.parts.every(({ outline, dx, dy }, at) => outline === parts[at].outline && dx === parts[at].dx && dy === parts[at].dy));
  if (same) return same.solid;
  const outline = outlineOf(parts.map((part) => ({ contours: part.outline.contours.map((contour) => mapContour(contour, (x, y) => [x + part.dx, y + part.dy])) })));
  const solid = outline && inkOf(outline) < parts.reduce((sum, part) => sum + inkOf(part.outline), 0) ? outline : null;
  known.set(parts[0].outline, [{ parts, solid }, ...before.slice(0, 11)]);
  return solid;
}

/** The same glyph without parts that overlap. Parts that only stand near each other stay as they are. */
export function melted(pieces: readonly Piece[]): readonly Piece[] {
  if (pieces.length < 2) return pieces;
  return clusters(pieces).flatMap((cluster): Piece[] => {
    if (cluster.length < 2) return cluster;
    const { dx, dy } = cluster[0];
    const outline = solidOf(cluster.map((piece) => ({ outline: piece.outline, dx: piece.dx - dx, dy: piece.dy - dy })));
    return outline ? [{ outline, dx, dy }] : cluster;
  });
}

/** The face for a file. A generator, so that a page can do the work in small slices. */
export function* melting(face: Face): Generator<void, Face> {
  const glyphs = new Map<string, Glyph>();
  for (const [character, glyph] of face.glyphs) {
    glyphs.set(character, { ...glyph, pieces: melted(glyph.pieces), forms: glyph.forms?.map((form) => ({ ...form, pieces: melted(form.pieces) })) });
    yield;
  }
  return { ...face, glyphs };
}
