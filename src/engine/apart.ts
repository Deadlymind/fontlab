// Keeps the other forms of two neighbours apart. The corrections between pairs
// are made for the letters as they were drawn. A form that leans more or stands
// higher could run into its neighbour, so such pairs get a little more room.
import { type Profile, rowCount } from "./spacing";

/** How far the ink of each row stays behind the left and right edge of the letter's place. */
export type Edges = { readonly left: Float32Array; readonly right: Float32Array };
export type Standing = { readonly profile: Profile; readonly left: number; readonly right: number };

/** Of several forms, in every row the one that reaches out the most. */
export function edgesOf(forms: readonly Standing[]): Edges {
  const left = new Float32Array(rowCount).fill(Number.POSITIVE_INFINITY);
  const right = new Float32Array(rowCount).fill(Number.POSITIVE_INFINITY);
  for (const form of forms) {
    for (let row = 0; row < rowCount; row += 1) {
      left[row] = Math.min(left[row], form.left + form.profile.left[row]);
      right[row] = Math.min(right[row], form.right + form.profile.right[row]);
    }
  }
  return { left, right };
}

function nearest(before: Edges, after: Edges): number {
  let least = Number.POSITIVE_INFINITY;
  for (let row = 0; row < rowCount; row += 1) least = Math.min(least, before.right[row] + after.left[row]);
  return least;
}

/** A letter as it was drawn, and all its forms together. */
export type Reach = { readonly drawn: Edges; readonly all: Edges };

/** The correction between two letters, widened until no two forms come nearer than `room`, or than the drawn letters do. */
export function apart(kern: number, before: Reach, after: Reach, room: number): number {
  const least = nearest(before.all, after.all) + kern;
  if (least >= room) return kern;
  return kern + Math.max(0, Math.ceil(Math.min(room, nearest(before.drawn, after.drawn) + kern) - least));
}
