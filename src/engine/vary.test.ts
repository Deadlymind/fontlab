import { expect, it } from "vitest";
import type { Piece } from "./derive";
import { cast, castFor, setLine, together, usualSpacing } from "./face";
import { outlineOf, reink } from "./letter";
import { profileOf } from "./spacing";
import { starter } from "./starter";
import { varied } from "./vary";
import { type Contour, flatten } from "./vector";

const house = starter();
const outline = (character: string) => {
  const found = outlineOf(house[character]);
  if (!found) throw new Error(`no ${character}`);
  return found;
};
/** How far the edges of one drawing are from those of another at the most. */
function away(from: readonly Contour[], to: readonly Contour[]): number {
  const sides = to.flatMap((contour) => {
    const loop = flatten(contour, 4);
    return Array.from({ length: loop.length / 2 }, (_, at) => [...loop.slice(at * 2, at * 2 + 2), ...(at * 2 + 2 < loop.length ? loop.slice(at * 2 + 2, at * 2 + 4) : loop.slice(0, 2))]);
  });
  let most = 0;
  for (const loop of from.map((contour) => flatten(contour, 12))) {
    for (let at = 0; at < loop.length; at += 2) {
      let near = Number.POSITIVE_INFINITY;
      for (const [ax, ay, bx, by] of sides) {
        const [dx, dy] = [bx - ax, by - ay];
        const t = dx || dy ? Math.max(0, Math.min(1, ((loop[at] - ax) * dx + (loop[at + 1] - ay) * dy) / (dx * dx + dy * dy))) : 0;
        near = Math.min(near, Math.hypot(loop[at] - ax - dx * t, loop[at + 1] - ay - dy * t));
      }
      most = Math.max(most, near);
    }
  }
  return most;
}
/** How much the direction turns at every point of an outline, in degrees. */
const turns = (contour: Contour): number[] =>
  contour.flatMap((entry, at) => {
    const [x, y] = entry.slice(-2);
    const before = at && entry.length === 6 ? entry.slice(2, 4) : (contour[(at || contour.length) - 1] ?? []).slice(-2);
    const next = contour[at + 1];
    const after = next ? next.slice(0, 2) : contour[0];
    if (Math.hypot(x - before[0], y - before[1]) < 0.01 || Math.hypot(x - after[0], y - after[1]) < 0.01) return [];
    const turn = Math.atan2(after[1] - y, after[0] - x) - Math.atan2(y - before[1], x - before[0]);
    return Math.abs((((turn * 180) / Math.PI + 540) % 360) - 180);
  });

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
      const moved = away(varied(drawn, character, form, 40).contours, drawn.contours);
      expect(moved, character).toBeGreaterThan(12);
      expect(moved, character).toBeLessThan(75);
      expect(away(varied(drawn, character, form, 1).contours, drawn.contours), character).toBeLessThan(2.5);
    }
  }
});

it("keeps curves smooth where they were smooth, and corners where they were", () => {
  for (const character of "aeosgS8kT") {
    const drawn = outline(character).contours.flatMap(turns);
    for (const form of [1, 2]) {
      const other = varied(outline(character), character, form, 80).contours.flatMap(turns);
      // Long pieces are cut, so that both sides of a stem follow the same wave.
      expect(other.length, character).toBeGreaterThan(drawn.length);
      const [corners, edgy] = [20, 4].map((least) => [drawn, other].map((all) => all.filter((turn) => turn > least).length));
      expect(corners[1], `corners of ${character}`).toBe(corners[0]);
      expect(edgy[1], `edges in ${character}`).toBeLessThanOrEqual(edgy[0] + 2);
    }
  }
});

it("gives forms that never cross themselves, at any strength and with any pen", () => {
  const crossings = (contours: readonly Contour[]) => {
    const sides = contours.flatMap((contour, which) => {
      const loop = flatten(contour, 12);
      const count = loop.length / 2;
      return Array.from({ length: count }, (_, at) => ({ a: loop.slice(at * 2, at * 2 + 2), b: loop.slice(((at + 1) % count) * 2, ((at + 1) % count) * 2 + 2), at, count, which }));
    });
    const side = ([px, py]: number[], [qx, qy]: number[], [x, y]: number[]) => Math.sign((qx - px) * (y - py) - (qy - py) * (x - px));
    let found = 0;
    sides.forEach((one, first) => {
      for (const two of sides.slice(first + 1)) {
        if (one.which === two.which && ((one.at + 1) % one.count === two.at || (two.at + 1) % two.count === one.at)) continue;
        if (Math.max(one.a[0], one.b[0]) < Math.min(two.a[0], two.b[0]) || Math.max(two.a[0], two.b[0]) < Math.min(one.a[0], one.b[0])) continue;
        if (side(one.a, one.b, two.a) * side(one.a, one.b, two.b) < 0 && side(two.a, two.b, one.a) * side(two.a, two.b, one.b) < 0) found += 1;
      }
    });
    return found;
  };
  for (const width of [20, 60]) {
    for (const character of "aegkRW38f") {
      const drawn = outlineOf(reink(house[character], { pen: width === 20 ? "mono" : "brush", width }));
      if (!drawn) throw new Error(`no ${character}`);
      for (const [form, amount] of [[0, 0], [1, 40], [2, 100]]) expect(crossings(form ? varied(drawn, character, form, amount).contours : drawn.contours), `${character} ${width} ${amount}`).toBe(0);
    }
  }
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
