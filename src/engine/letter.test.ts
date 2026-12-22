import { expect, it } from "vitest";
import { characters, isCharacter } from "./characters";
import { board, flipLetter, type Letter, live, mapLetter, moveLetter, outlineOf, partAt, reink, type Stroke } from "./letter";
import { starter } from "./starter";
import { doubleArea, flatten } from "./vector";

const house = starter();
const ink = (letter: Letter, weight = 1) => (outlineOf(letter, weight)?.contours ?? []).reduce((sum, contour) => sum + doubleArea(flatten(contour)) / 2, 0);

it("has 87 different characters", () => {
  expect(characters).toHaveLength(87);
  expect(new Set(characters).size).toBe(87);
  expect(isCharacter("a")).toBe(true);
  expect(isCharacter("é")).toBe(false);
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
    expect(ink(once)).toBeCloseTo(ink(house.R), -3);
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
