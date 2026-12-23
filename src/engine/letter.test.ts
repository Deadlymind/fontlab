import { expect, it } from "vitest";
import { characters } from "./characters";
import { board, flipLetter, type Letter, live, mapLetter, moveLetter, outlineOf, partAt, reink, type Stroke, within } from "./letter";
import { starter } from "./starter";
import { doubleArea, flatten } from "./vector";

const house = starter();
const ink = (letter: Letter, weight = 1) => (outlineOf(letter, weight)?.contours ?? []).reduce((sum, contour) => sum + doubleArea(flatten(contour, 3)) / 2, 0);
const contoursOf = (letter: Letter, weight = 1) => outlineOf(letter, weight)?.contours.length ?? 0;
const round = (width: number, points: readonly (readonly [x: number, y: number])[]): Stroke => ({ pen: "mono", width, angle: 0, smooth: 0, points: points.flatMap(([x, y]) => [x, y, 0.5]) });

it("has 87 different characters", () => {
  expect(characters).toHaveLength(87);
  expect(new Set(characters).size).toBe(87);
});

it("draws the whole house alphabet inside the board, with the right holes", () => {
  for (const character of characters) {
    const box = outlineOf(house[character])?.box;
    expect(box, character).toBeTruthy();
    if (!box) continue;
    expect(box.left, character).toBeGreaterThan(board.left);
    expect(box.right, character).toBeLessThan(board.right);
    expect(box.top, character).toBeLessThan(board.top);
    expect(box.bottom, character).toBeGreaterThan(board.bottom);
  }
  const loops = (text: string) => [...text].map((character) => outlineOf(house[character])?.contours.length);
  expect(loops("aAoOdepqg690")).toEqual(Array(12).fill(2));
  expect(loops("B8ij:;!?%")).toEqual([3, 3, 2, 2, 2, 2, 2, 2, 5]);
  expect(loops("cClLvsTxZ147")).toEqual(Array(12).fill(1));
});

it("leaves ink wherever a pen has touched the paper", () => {
  const tap = (pen: Stroke["pen"], width: number): Letter => [{ pen, width, angle: 0, smooth: 24, points: [500, 300, 0.5] }];
  for (const width of [8, 12, 20, 40, 92, 180]) {
    for (const pen of ["mono", "brush", "marker"] as const) expect(contoursOf(tap(pen, width)), `${pen} ${width}`).toBe(1);
    if (width >= 12) expect(ink(tap("mono", width)) / (Math.PI * (width / 2) ** 2), String(width)).toBeCloseTo(1, 1);
  }
  // The eraser leaves crumbs, and those are not ink.
  const crumb: Letter = [round(40, [[300, 300], [600, 300]]), { ...round(60, [[314, 300], [600, 300]]), erase: true }];
  expect(outlineOf(crumb)).toBeNull();
});

it("keeps an opening with one straight side", () => {
  // A flat arch over a straight line. The white between them is the piece of a circle above a straight cut.
  const radius = (200 ** 2 + 90 ** 2) / (2 * 90);
  const arch = Array.from({ length: 41 }, (_, at) => [300 + at * 10, 300 + Math.sqrt(radius ** 2 - (at * 10 - 200) ** 2) - (radius - 90)] as const);
  const outline = outlineOf([round(40, [[300, 300], [700, 300]]), round(40, arch)]);
  const [inner, cut] = [radius - 20, radius - 90 + 20];
  const white = inner ** 2 * Math.acos(cut / inner) - cut * Math.sqrt(inner ** 2 - cut ** 2);
  expect(outline?.contours).toHaveLength(2);
  expect(doubleArea(flatten(outline?.contours[1] ?? [[0, 0]], 3)) / -2 / white).toBeCloseTo(1, 1);
  expect(within((outline?.contours ?? []).map((contour) => flatten(contour)), 500, 345)).toBe(false);
});

it("gives a letter the same outline wherever it stands", () => {
  for (const character of "aW[]g%") {
    const moved = moveLetter(house[character], 7, -3);
    expect(moved, character).not.toBe(house[character]);
    // A copy that nobody has seen before is worked out from its points. As text, because 0 and -0 are the same place.
    expect(JSON.stringify(outlineOf(structuredClone(moved))?.contours), character).toBe(JSON.stringify(outlineOf(moved)?.contours));
  }
});

it("moves a letter, but never over the edge of the board", () => {
  const moved = moveLetter(house.a, 40, -10);
  expect((outlineOf(moved)?.box.left ?? 0) - (outlineOf(house.a)?.box.left ?? 0)).toBeCloseTo(40, -0.5);
  expect(moveLetter(house.a, 900, 0)).toBe(house.a);
  expect(moveLetter(house.a, 0, -400)).toBe(house.a);
  expect(moveLetter([], 5, 5)).toEqual([]);
});

it("turns a letter over and back", () => {
  for (const axis of ["x", "y"] as const) {
    const once = flipLetter(house.R, axis);
    expect(Math.abs(ink(once) / ink(house.R) - 1)).toBeLessThan(0.01);
    const [before, after] = [house.R, once].map((letter) => outlineOf(letter)?.box ?? board);
    expect(Math.abs(after.right - after.left - before.right + before.left)).toBeLessThan(2);
    expect(Math.abs(after.top - after.bottom - before.top + before.bottom)).toBeLessThan(2);
    const twice = flipLetter(once, axis);
    const first = house.R[0] as Stroke;
    const second = twice[0] as Stroke;
    first.points.forEach((value, at) => {
      expect(Math.abs(second.points[at] - value)).toBeLessThan(3);
    });
    expect(second.angle).toBe(first.angle);
  }
});

it("makes a letter lighter and bolder without changing its height", () => {
  const box = (weight: number) => outlineOf(house.n, weight)?.box ?? board;
  expect(ink(house.n, 0.6)).toBeLessThan(ink(house.n) * 0.75);
  expect(ink(house.n, 1.6)).toBeGreaterThan(ink(house.n) * 1.35);
  for (const weight of [0.6, 1.6]) {
    expect(Math.abs(box(weight).top - box(1).top)).toBeLessThan(9);
    expect(Math.abs(box(weight).bottom - box(1).bottom)).toBeLessThan(9);
  }
});

it("keeps dots, eyes and gaps in every style, also with thin and fat pens", () => {
  const written = (character: string, width: number) => reink(house[character], { pen: "mono", width });
  for (const width of [14, 20, 30]) for (const character of "ij!:") expect(contoursOf(written(character, width), 0.62), `light ${character} ${width}`).toBe(contoursOf(house[character]));
  for (const width of [60, 92, 120]) for (const character of "ei=!?a8") expect(contoursOf(written(character, width), 1.5), `bold ${character} ${width}`).toBe(contoursOf(house[character]));
  expect(contoursOf(written("%", 92), 1.5)).toBe(5);
  // And it is still bolder.
  expect(ink(written("e", 92), 1.5)).toBeGreaterThan(ink(written("e", 92)) * 1.1);
});

it("does the same to traced letters", () => {
  const traced: Letter = [{ contours: outlineOf(house.n)?.contours ?? [] }];
  expect(ink(traced, 0.7)).toBeLessThan(ink(traced) * 0.85);
  expect(ink(traced, 1.5)).toBeGreaterThan(ink(traced) * 1.2);
});

it("changes the pen of a letter after it was drawn", () => {
  const round = reink(house.a, { pen: "mono", width: 40 });
  expect((round[0] as Stroke).pen).toBe("mono");
  expect(ink(round)).not.toBeCloseTo(ink(house.a), -3);
  const erased: Letter = [{ ...(house.a[0] as Stroke), erase: true }];
  expect(reink(erased, { width: 40 })).toBe(erased);
});

it("shows a stroke while it is being drawn", () => {
  const stroke: Stroke = { pen: "mono", width: 60, angle: 0, smooth: 0, points: [100, 100, 0.5, 300, 100, 0.5] };
  expect(live([], stroke)).toHaveLength(1);
  expect(live(house.l, { ...stroke, points: [400, 350, 0.5, 650, 350, 0.5], erase: true })).toHaveLength(2);
  expect(live([], { ...stroke, erase: true })).toEqual([]);
});

it("finds the stroke under a finger", () => {
  const [stem, foot] = house.A as readonly Stroke[];
  expect(partAt(house.A, foot.points[30], foot.points[31])).toBe(1);
  expect(partAt(house.A, stem.points[0], stem.points[1])).toBe(0);
  expect(partAt(house.A, board.left + 5, board.top - 5)).toBe(-1);
});

it("treats an empty letter as no ink", () => {
  expect(outlineOf([])).toBeNull();
  expect(outlineOf([{ pen: "mono", width: 60, angle: 0, smooth: 0, points: [1, 1, 1], erase: true }])).toBeNull();
  expect(mapLetter([], (x, y) => [x, y])).toEqual([]);
});
