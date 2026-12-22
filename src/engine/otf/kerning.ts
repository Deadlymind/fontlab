// The GPOS table with one feature, kern: a value for every two groups of glyphs.
import { Bytes } from "./bytes";
import type { FontGlyph } from "./font";

export function gposTable(glyphs: readonly FontGlyph[], kerns: Int16Array, groups: number): Uint8Array {
  const out = new Bytes();
  // Version 1.0, then where the lists of scripts, features and lookups begin.
  out.u16(1, 0, 10, 36, 50);
  // Two scripts that share one table, which has default settings only: feature 0.
  out.u16(2).text("DFLT").u16(14).text("latn").u16(14);
  out.u16(4, 0).u16(0, 0xffff, 1, 0);
  // One feature, which uses lookup 0.
  out.u16(1).text("kern").u16(8).u16(0, 1, 0);
  // One lookup of type 2, pairs, with one table.
  out.u16(1, 4).u16(2, 0, 1, 8);
  // Pairs of groups: how much to add to the advance of the first glyph.
  const begin = out.length;
  out.u16(2, 0, 4, 0, 0, 0, groups, groups);
  for (let at = 0; at < groups * groups; at += 1) out.u16(kerns[at]);
  const kerned = glyphs.map((glyph, id) => ({ id, group: glyph.group })).filter(({ group }) => group > 0);
  out.put16(begin + 2, out.length - begin);
  out.u16(1, kerned.length, ...kerned.map(({ id }) => id));
  // Neighbours in the same group share an entry.
  const runs: [first: number, last: number, group: number][] = [];
  for (const { id, group } of kerned) {
    const run = runs[runs.length - 1];
    if (run && run[1] === id - 1 && run[2] === group) run[1] = id;
    else runs.push([id, id, group]);
  }
  out.put16(begin + 8, out.length - begin);
  out.put16(begin + 10, out.length - begin);
  out.u16(2, runs.length, ...runs.flat());
  return out.done();
}
