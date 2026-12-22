import { expect, it } from "vitest";
import { cast, casting, kernBetween, pairOf, setLine, together, usualSpacing } from "./face";
import { flipLetter, type Letter, moveLetter, outlineOf, type Stroke } from "./letter";
import { bearingsOf, gapOf, kernOf, profileOf } from "./spacing";
import { starter } from "./starter";
import { whiteBetween } from "./white";

const house = starter();
const bar = (x: number, bottom = 0, top = 460): Letter => [{ pen: "mono", width: 60, angle: 0, smooth: 0, points: [x, bottom, 0.5, x, top, 0.5] } satisfies Stroke];
const profile = (letter: Letter) => {
  const outline = outlineOf(letter);
  if (!outline) throw new Error("empty");
  return profileOf(outline);
};

it("gives two upright lines the white that was asked for, to one step of the grid", () => {
  // Long enough that its round ends lie far outside the small letters.
  const line = profile(bar(300, -120, 620));
  for (const side of bearingsOf(line, "small", 90)) expect(Math.abs(side - 45)).toBeLessThan(2);
  expect(Math.abs(gapOf(line, line, 90) - 90)).toBeLessThan(4);
  expect(kernOf(line, line, 90, 90)).toBe(0);
});

it("lets open letters stand closer", () => {
  const [left, right] = bearingsOf(profile(house.T), "large", 92);
  const [stem] = bearingsOf(profile(bar(300, -60, 760)), "large", 92);
  expect(left).toBeLessThan(stem);
  expect(right).toBeLessThan(stem);
});

it("counts the bar of a T that somebody drew too high", () => {
  const raised = moveLetter(house.T, 0, 70);
  const [, usual] = bearingsOf(profile(house.T), "large", 92);
  const [, right] = bearingsOf(profile(raised), "large", 92);
  expect(Math.abs(right - usual)).toBeLessThan(12);
  // The top of a b is no part of the row of small letters.
  expect(bearingsOf(profile(house.b), "small", 92)[1]).toBeGreaterThan(-30);
});

it("pulls T and o together and leaves n and n alone", () => {
  const face = cast(house);
  expect(kernBetween(face, "T", "o")).toBeLessThan(-100);
  expect(kernBetween(face, "V", "A")).toBeLessThan(-60);
  expect(Math.abs(kernBetween(face, "n", "o"))).toBeLessThan(40);
  expect(kernBetween(face, "T", "ö")).toBe(kernBetween(face, "T", "o"));
  expect(kernBetween(cast(house, { ...usualSpacing, kerning: false }), "T", "o")).toBe(0);
});

it("draws the white from ink to ink, also under the bar of a T", () => {
  const face = cast(house);
  for (const pair of ["To", "nn", "AV", "Ya", "LT"]) {
    const [a, b] = setLine(face, pair).glyphs;
    const before = profileOf(together(a.glyph.pieces));
    const after = profileOf(together(b.glyph.pieces));
    const [end, start] = [a.x + together(a.glyph.pieces).box.right, b.x + together(b.glyph.pieces).box.left];
    const points = [...whiteBetween(a, b, 92).path.matchAll(/(-?\d+) (-?\d+)/g)].map(([, x, y]) => [Number(x), -Number(y)] as const);
    expect(points.length, pair).toBeGreaterThan(20);
    // The way up runs along the first letter, the way down along the second.
    points.forEach(([x], at) => {
      const row = Math.floor((points[at - (at % 2)][1] + 300) / 20) - (at < points.length / 2 ? 0 : 1);
      if (at < points.length / 2) expect(x, pair).toBeGreaterThanOrEqual(Math.floor(end - before.right[row]) - 1);
      else expect(x, pair).toBeLessThanOrEqual(Math.ceil(start + after.left[row]) + 1);
    });
  }
});

it("never lets the ink of two neighbours touch", () => {
  const face = cast(house);
  for (const pair of ["gj", "fi", "To", "AV", "rf", "yg", "Ty", "ff", "LT", "f)", "(j", "P,"]) {
    const { glyphs } = setLine(face, pair);
    const [a, b] = glyphs.map(({ glyph, x }) => ({ outline: together(glyph.pieces), x }));
    const before = profileOf(a.outline);
    const after = profileOf(b.outline);
    const apart = b.x + b.outline.box.left - (a.x + a.outline.box.right);
    for (let row = 0; row < before.right.length; row += 1) {
      if (Number.isFinite(before.right[row]) && Number.isFinite(after.left[row])) expect(apart + before.right[row] + after.left[row], pair).toBeGreaterThan(30);
    }
  }
});

it("makes accented letters, quotes and signs from what was drawn", () => {
  const face = cast(house);
  for (const character of "äöüßéèêçñåøłŻżőğışŞİ“”‘’„«»–—…¿¡€£¥½×÷°\\|{}\"^`ấỡÆœ") expect(face.glyphs.has(character), character).toBe(true);
  expect(face.glyphs.get("é")?.advance).toBe(face.glyphs.get("e")?.advance);
  expect(face.glyphs.get("é")?.made).toBe(true);
  expect(face.glyphs.get("e")?.made).toBe(false);
  // An accent replaces the dot of an i.
  expect(together(face.glyphs.get("í")?.pieces ?? []).contours).toHaveLength(2);
  expect([...face.glyphs.values()].filter((glyph) => !glyph.made)).toHaveLength(87);
});

it("makes nothing from nothing, and only what it can from one letter", () => {
  expect([...cast({}).glyphs.keys()].sort()).toEqual([" ", "\u00A0", "\u202F"]);
  const face = cast({ a: house.a });
  expect(face.glyphs.has("à")).toBe(true);
  expect(face.glyphs.has("é")).toBe(false);
  expect(face.glyphs.has("“")).toBe(true);
});

it("prefers a drawn letter over a made one", () => {
  const own = cast({ ...house, é: house.o });
  expect(own.glyphs.get("é")?.made).toBe(false);
  expect(own.glyphs.get("é")?.advance).not.toBe(own.glyphs.get("e")?.advance);
});

it("pauses after every character, drawn or made, so that the page stays quick while it casts", () => {
  const work = casting(house, usualSpacing);
  let pauses = 0;
  while (!work.next().done) pauses += 1;
  expect(pauses).toBeGreaterThan(cast(house).glyphs.size);
});

it("gives the same font whether it starts afresh or from the last one", () => {
  const first = cast(house);
  const letters = { ...house, a: flipLetter(house.a, "x"), T: house.I };
  delete (letters as Record<string, Letter>).q;
  const quick = cast(letters, usualSpacing, 1, first);
  const fresh = cast(letters);
  expect(quick.groups).toBe(fresh.groups);
  expect([...quick.kerns]).toEqual([...fresh.kerns]);
  expect([...quick.glyphs.values()].map(({ character, advance, group }) => [character, advance, group])).toEqual([...fresh.glyphs.values()].map(({ character, advance, group }) => [character, advance, group]));
});

it("follows spacing that was set by hand", () => {
  const spacing = { ...usualSpacing, sides: { a: [10, 90] as const }, pairs: { AV: 33 }, word: 400 };
  const face = cast(house, spacing);
  const box = outlineOf(house.a)?.box;
  expect(face.glyphs.get("a")?.advance).toBe(Math.round((box?.right ?? 0) - (box?.left ?? 0)) + 100);
  expect(face.glyphs.get("ä")?.advance).toBe(face.glyphs.get("a")?.advance);
  expect(kernBetween(face, "A", "V")).toBe(33);
  expect(kernBetween(face, "A", "W")).toBe(kernBetween(cast(house), "A", "W"));
  expect(face.glyphs.get(" ")?.advance).toBe(400);
  expect(together(face.glyphs.get("a")?.pieces ?? []).box.left).toBeCloseTo(10, 0);
});

it("gives every letter the same margins when asked to", () => {
  const face = cast(house, { ...usualSpacing, even: false, space: 80, kerning: false });
  for (const character of "oTL.") expect(together(face.glyphs.get(character)?.pieces ?? []).box.left).toBeCloseTo(40, 0);
});

it("sets a line with its corrections and skips what is missing", () => {
  const face = cast(house);
  const line = setLine(face, "Toあo");
  expect(line.glyphs).toHaveLength(3);
  expect(line.glyphs[1].kern).toBe(kernBetween(face, "T", "o"));
  expect(line.glyphs[2].kern).toBe(0);
  expect(line.width).toBe((face.glyphs.get("T")?.advance ?? 0) + 2 * (face.glyphs.get("o")?.advance ?? 0) + kernBetween(face, "T", "o"));
});

it("keeps a correction of é under e, and none for signs that stand alone", () => {
  const face = cast(house);
  expect(pairOf(face, "T", "é")).toBe("Te");
  expect(pairOf(face, "Ä", "V")).toBe("AV");
  expect(pairOf(face, "T", "©")).toBeNull();
  expect(pairOf(face, "T", "\u4E00")).toBeNull();
  expect(kernBetween(cast(house, { ...usualSpacing, pairs: { Te: -7 } }), "Ť", "é")).toBe(-7);
});
