// The white between letters. Each letter is looked at from the left and from
// the right, row by row, and moved until the white next to it is as large as
// everywhere else. Pairs that still stand out, such as T and o, get a
// correction of their own: that is kerning.
import type { Outline } from "./letter";
import { flatten } from "./vector";

/** Height of one row, and the lowest one, in font units. */
export const rowHeight = 20;
export const lowest = -300;
export const rowCount = 64;

/**
 * How far the ink of each row stays behind the outermost ink of the letter, on
 * each side. Infinity where a row has no ink.
 */
export type Profile = { width: number; left: Float32Array; right: Float32Array; first: number; last: number };

const profiles = new WeakMap<Outline, Profile>();
export function profileOf(outline: Outline): Profile {
  // Moved sideways, a letter still looks the same from both sides.
  if (outline.from && !outline.from.dy) return profileOf(outline.from.outline);
  const kept = profiles.get(outline);
  if (kept) return kept;
  const least = new Float32Array(rowCount).fill(Number.POSITIVE_INFINITY);
  const most = new Float32Array(rowCount).fill(Number.NEGATIVE_INFINITY);
  for (const contour of outline.contours) {
    const loop = flatten(contour, 10);
    for (let at = 0, before = loop.length - 2; at < loop.length; before = at, at += 2) {
      const [ax, ay, bx, by] = loop[before + 1] <= loop[at + 1] ? [loop[before], loop[before + 1], loop[at], loop[at + 1]] : [loop[at], loop[at + 1], loop[before], loop[before + 1]];
      const from = Math.max(0, Math.floor((ay - lowest) / rowHeight));
      const to = Math.min(rowCount - 1, Math.floor((by - lowest) / rowHeight));
      for (let row = from; row <= to; row += 1) {
        // The part of this edge that lies inside the row.
        const low = lowest + row * rowHeight;
        const rise = by - ay || 1;
        const x0 = ax + (bx - ax) * Math.min(1, Math.max(0, (low - ay) / rise));
        const x1 = by === ay ? bx : ax + (bx - ax) * Math.min(1, Math.max(0, (low + rowHeight - ay) / rise));
        least[row] = Math.min(least[row], x0, x1);
        most[row] = Math.max(most[row], x0, x1);
      }
    }
  }
  const { left, right } = outline.box;
  let first = rowCount;
  let last = -1;
  const profile = { width: right - left, left: new Float32Array(rowCount), right: new Float32Array(rowCount), first: 0, last: 0 };
  for (let row = 0; row < rowCount; row += 1) {
    profile.left[row] = least[row] - left;
    profile.right[row] = right - most[row];
    if (most[row] >= least[row]) {
      first = Math.min(first, row);
      last = row;
    }
  }
  profile.first = first;
  profile.last = last;
  profiles.set(outline, profile);
  return profile;
}

const rowOf = (y: number) => Math.floor((y - lowest) / rowHeight);
/** Where a letter mostly meets its neighbours: small letters between baseline and x-height, everything else up to the capitals. */
export type Zone = "small" | "large" | "own";
const zones: Record<Exclude<Zone, "own">, readonly [number, number]> = { small: [rowOf(0), rowOf(460)], large: [rowOf(0), rowOf(690)] };

/** As many rows above or below its zone, a letter still belongs to it. */
const beyond = 6;

/** Ink of two letters never comes nearer than this part of the space, in any direction. */
const clearance = 0.72;
/** White deeper than this no longer looks like part of the gap. */
export const depthOf = (space: number) => space * 0.7 + 90;

/** Finds the distance at which the white is as large as wanted. The white only ever grows with the distance. */
function distanceFor(white: (at: number) => number, wanted: number, low: number, high: number): number {
  let from = low;
  let to = high;
  for (let round = 0; round < 14; round += 1) {
    const middle = (from + to) / 2;
    if (white(middle) < wanted) from = middle;
    else to = middle;
  }
  return (from + to) / 2;
}

const bearings = new WeakMap<Profile, { zone: Zone; space: number; sides: readonly [number, number] }>();
/**
 * The space that a letter needs on both sides so that the white looks even:
 * the distance it would keep from a straight upright line, less the half that
 * belongs to the line. `space` is the white between two such lines.
 */
export function bearingsOf(profile: Profile, zone: Zone, space: number): readonly [left: number, right: number] {
  // Most letters are the same as a moment ago, when only one of them was changed.
  const kept = bearings.get(profile);
  if (kept?.zone === zone && kept.space === space) return kept.sides;
  let [from, to] = zone === "own" ? [profile.first, profile.last] : zones[zone];
  // Whoever draws beyond the lines a little still means a letter of that height. The bar of a high T counts, the top of a b does not.
  if (profile.last > to + 1 && profile.last < to + beyond) to = profile.last;
  if (profile.first < from - 1 && profile.first > from - beyond) from = profile.first;
  // A letter that hardly touches its zone, such as a tilde among capitals, is measured where it is.
  if (Math.min(to, profile.last) - Math.max(from, profile.first) < 3) [from, to] = [profile.first, profile.last];
  const depth = depthOf(space);
  const one = (side: Float32Array) => {
    const white = (at: number) => {
      let sum = 0;
      for (let row = from; row <= to; row += 1) sum += Math.min(depth, at + side[row]);
      return sum / (to - from + 1);
    };
    // Only ink within the zone keeps its distance: the tail of a j may reach under its neighbour.
    let nearest = Number.POSITIVE_INFINITY;
    for (let row = from; row <= to; row += 1) nearest = Math.min(nearest, side[row]);
    return Math.round(Math.max(-240, space * clearance - nearest, distanceFor(white, space, -400, space)) - space / 2);
  };
  const sides = [one(profile.left), one(profile.right)] as const;
  bearings.set(profile, { zone, space, sides });
  return sides;
}

/** The distance between the outermost ink of two neighbours at which their white looks even. */
export function gapOf(before: Profile, after: Profile, space: number): number {
  const from = Math.max(before.first, after.first);
  const to = Math.min(before.last, after.last);
  const { nearest } = closest(before, after, space * clearance);
  // Nothing opposite each other, such as a quote and a full stop: only keep clear.
  if (to - from < 1) return Math.max(nearest, space * 0.3 - 60);
  const depth = depthOf(space);
  let gap = distanceFor(
    (at) => {
      let sum = 0;
      for (let row = from; row <= to; row += 1) sum += Math.min(depth, at + before.right[row] + after.left[row]);
      return sum / (to - from + 1);
    },
    space,
    -400,
    space * 1.5,
  );
  gap = Math.max(gap, nearest);
  return gap;
}

/** How near the two may stand when every point of one keeps `room` from the other. */
function closest(before: Profile, after: Profile, room: number): { nearest: number } {
  const reach = Math.ceil(room / rowHeight);
  let nearest = Number.NEGATIVE_INFINITY;
  for (let row = before.first; row <= before.last; row += 1) {
    if (!Number.isFinite(before.right[row])) continue;
    for (let other = Math.max(after.first, row - reach); other <= Math.min(after.last, row + reach); other += 1) {
      if (!Number.isFinite(after.left[other])) continue;
      const apart = Math.max(0, Math.abs(row - other) - 1) * rowHeight;
      if (apart >= room) continue;
      nearest = Math.max(nearest, Math.sqrt(room * room - apart * apart) - before.right[row] - after.left[other]);
    }
  }
  return { nearest };
}

/** Corrections smaller than this are left out: nobody sees them, and the font stays small. */
export const smallest = 6;

/**
 * Deep under an overhang, such as the bar of a T, a letter looks crowded long before the white is as small as
 * elsewhere. So beyond this correction only a part of the rest is made.
 */
const deep = -90;
const gentle = (kern: number) => (kern < deep ? deep + (kern - deep) * 0.6 : kern);

/** What to add to the space between two letters, in font units. */
export function kernOf(before: Profile, after: Profile, space: number, given: number): number {
  const wanted = Math.round(gentle(gapOf(before, after, space) - given));
  return Math.abs(wanted) < smallest ? 0 : Math.max(-320, Math.min(160, wanted));
}
