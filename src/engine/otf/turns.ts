// The GSUB table with one feature, calt: the three forms of a letter take turns.
// The first letter of a word has the first form. After a first form comes a
// second one, after a second a third, and then the first again. A single space
// does not start the row anew.
import { Bytes } from "./bytes";

const coverage = (glyphs: readonly number[]) => new Bytes().u16(1, glyphs.length, ...glyphs).done();

/** `forms` are the glyphs of the first, second and third form, letter by letter in the same order. */
export function gsubTable(forms: readonly [readonly number[], readonly number[], readonly number[]], space: number): Uint8Array {
  const [first, second, third] = forms;
  // What stands before a letter, nearest glyph first, and which lookup then replaces that letter.
  const rules: readonly (readonly [before: readonly (readonly number[])[], lookup: number])[] = [
    [[first], 1],
    [[second], 2],
    ...(space ? ([[[[space], first], 1], [[[space], second], 2]] as const) : []),
  ];

  // Lookup 0 only decides. It has type 6: replace depending on what stands around.
  const chain = new Bytes().u16(6, 0, rules.length);
  const offsets = chain.length;
  chain.u16(...rules.map(() => 0));
  rules.forEach(([before, lookup], at) => {
    const begin = chain.length;
    chain.put16(offsets + at * 2, begin);
    chain.u16(3, before.length, ...before.map(() => 0), 1, 0, 0, 1, 0, lookup);
    [...before, first].forEach((glyphs, which) => {
      // The place for the letter itself follows after its own number.
      chain.put16(begin + 4 + which * 2 + (which === before.length ? 2 : 0), chain.length - begin);
      chain.add(coverage(glyphs));
    });
  });

  // Lookups 1 and 2 have type 1: one glyph for another.
  const swap = (to: readonly number[]) => new Bytes().u16(1, 0, 1, 8).u16(2, 6 + to.length * 2, to.length, ...to).add(coverage(first)).done();
  const lookups = [chain.done(), swap(second), swap(third)];

  const out = new Bytes();
  // Version 1.0, then where the lists of scripts, features and lookups begin.
  out.u16(1, 0, 10, 36, 50);
  // Two scripts that share one table, which has default settings only: feature 0.
  out.u16(2).text("DFLT").u16(14).text("latn").u16(14);
  out.u16(4, 0).u16(0, 0xffff, 1, 0);
  // One feature, which starts lookup 0.
  out.u16(1).text("calt").u16(8).u16(0, 1, 0);
  let at = 2 + lookups.length * 2;
  out.u16(lookups.length);
  for (const lookup of lookups) {
    out.u16(at);
    at += lookup.length;
  }
  for (const lookup of lookups) out.add(lookup);
  return out.done();
}
