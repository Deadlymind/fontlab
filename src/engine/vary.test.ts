import { expect, it } from "vitest";
import type { Piece } from "./derive";
import { cast, castFor, setLine, together, usualSpacing } from "./face";
import { outlineOf } from "./letter";
import { profileOf } from "./spacing";
import { starter } from "./starter";
import { varied } from "./vary";
import type { Contour } from "./vector";

const house = starter();
const outline = (character: string) => {
  const found = outlineOf(house[character]);
  if (!found) throw new Error(`no ${character}`);
  return found;
};
const ends = (contours: readonly Contour[]) => contours.flatMap((contour) => contour.map((entry) => entry.slice(-2)));

it("gives a letter the same other forms every time", () => {
  const a = outline("a");
  expect(varied(a, "a", 1, 40)).toBe(varied(a, "a", 1, 40));
  // A copy that has never been seen before leads to the same points.
  expect(varied({ ...a }, "a", 1, 40).contours).toEqual(varied(a, "a", 1, 40).contours);
  expect(varied(a, "a", 2, 40).contours).not.toEqual(varied(a, "a", 1, 40).contours);
});

it("changes a letter so that one can see it, but never beyond recognition", () => {
  for (const character of "aegkoTRW38") {
    const drawn = outline(character);
    for (const form of [1, 2]) {
      const [before, after] = [ends(drawn.contours), ends(varied(drawn, character, form, 40).contours)];
      expect(after).toHaveLength(before.length);
      const moved = after.map(([x, y], at) => Math.hypot(x - before[at][0], y - before[at][1]));
      expect(Math.max(...moved), character).toBeGreaterThan(12);
      expect(Math.max(...moved), character).toBeLessThan(75);
      const slight = ends(varied(drawn, character, form, 1).contours).map(([x, y], at) => Math.hypot(x - before[at][0], y - before[at][1]));
      expect(Math.max(...slight), character).toBeLessThan(2.5);
    }
  }
});

it("keeps curves smooth where they were smooth", () => {
  /** How much the direction turns at every point, in degrees. */
  const turns = (contour: Contour) =>
    contour.map((entry, at) => {
      const next = contour[(at + 1) % contour.length];
      if (entry.length !== 6 || next.length !== 6) return Number.NaN;
      const [, , x2, y2, x, y] = entry;
      const turn = Math.atan2(next[1] - y, next[0] - x) - Math.atan2(y - y2, x - x2);
      return Math.abs((((turn * 180) / Math.PI + 540) % 360) - 180);
    });
  let smooth = 0;
  for (const character of "aeosgS8") {
    const drawn = outline(character);
    const other = varied(drawn, character, 2, 80);
    drawn.contours.forEach((contour, which) => {
      const after = turns(other.contours[which]);
      turns(contour).forEach((turn, at) => {
        if (!(turn < 0.5)) return;
        smooth += 1;
        expect(after[at], `${character} ${at}`).toBeLessThan(1.5);
      });
    });
  }
  expect(smooth).toBeGreaterThan(40);
});

it("gives other forms to letters and digits, and to nothing that should look the same", () => {
  const face = cast(house);
  for (const character of "aZ7éß") expect(face.glyphs.get(character)?.forms, character).toHaveLength(2);
  for (const character of ".,-!(@ ½") expect(face.glyphs.get(character)?.forms, character).toBeUndefined();
  expect([...cast(house, { ...usualSpacing, vary: 0 }).glyphs.values()].some((glyph) => glyph.forms)).toBe(false);
  // An accented letter leans like the plain one, and its accent stays as it is.
  const [plain, accented] = ["e", "é"].map((character) => face.glyphs.get(character)?.forms?.[0]);
  expect(accented?.pieces[0].outline).toBe(plain?.pieces[0].outline);
  expect(accented?.pieces[1].outline).toBe(face.glyphs.get("é")?.pieces[1].outline);
  // It keeps its distance from the letter below it.
  const space = (pieces: readonly Piece[] = []) => pieces[1].outline.box.bottom + pieces[1].dy - pieces[0].outline.box.top - pieces[0].dy;
  expect(Math.abs(space(accented?.pieces) - space(face.glyphs.get("é")?.pieces))).toBeLessThan(1.5);
});

it("lets the forms take turns, also across one space", () => {
  const order = (text: string) => {
    const { glyphs } = setLine(castFor(text, house), text, true);
    return glyphs.map(({ glyph, form }) => (form === glyph ? 0 : 1 + (glyph.forms?.indexOf(form) ?? -1))).join("");
  };
  expect(order("aaaaa")).toBe("01201");
  expect(order("to go")).toBe("01020");
  expect(order("so  so")).toBe("010001");
  expect(order("a.a,aa")).toBe("000001");
  const face = castFor("eee", house);
  const { glyphs, width } = setLine(face, "eee", true);
  expect(new Set(glyphs.map(({ form }) => form.pieces[0].outline)).size).toBe(3);
  expect(width).toBe(glyphs[2].x + glyphs[2].form.advance);
  expect(setLine(face, "eee").glyphs.every(({ glyph, form }) => glyph === form)).toBe(true);
});

it("never lets two forms run into each other", () => {
  for (const vary of [40, 100]) {
    const face = cast(house, { ...usualSpacing, vary });
    for (const pair of ["LY", "Xt", "TA", "Ty", "r7", "dj", "wa", "f)", "AV", "oz"]) {
      const [a, b] = setLine(face, pair).glyphs;
      for (const before of [a.glyph, ...(a.glyph.forms ?? [])]) {
        for (const after of [b.glyph, ...(b.glyph.forms ?? [])]) {
          const [one, two] = [together(before.pieces), together(after.pieces)];
          const [right, left] = [profileOf(one).right, profileOf(two).left];
          const between = before.advance - one.box.right + b.kern + two.box.left;
          for (let row = 0; row < right.length; row += 1) if (Number.isFinite(right[row] + left[row])) expect(between + right[row] + left[row], `${pair} ${vary}`).toBeGreaterThan(20);
        }
      }
    }
  }
});
