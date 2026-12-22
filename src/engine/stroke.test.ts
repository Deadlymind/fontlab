import { expect, it } from "vitest";
import { centreLine, corners, lengthOf, pressureFrom, resample } from "./stroke";

const line = (count: number, place: (at: number) => [number, number]) => Array.from({ length: count }, (_, at) => [...place(at), 0.5]).flat();

it("puts points at equal distances and keeps both ends", () => {
  const out = resample([0, 0, 0, 3, 0, 0.1, 100, 0, 1]);
  expect(out.slice(0, 2)).toEqual([0, 0]);
  expect(out.slice(-3)).toEqual([100, 0, 1]);
  const steps = [];
  for (let at = 3; at < out.length; at += 3) steps.push(out[at] - out[at - 3]);
  expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(0.001);
});

it("keeps a dot a dot", () => {
  expect(resample([5, 5, 0.4, 5.2, 5.1, 0.4])).toEqual([5, 5, 0.4]);
  expect(centreLine([5, 5, 0.4], 30)).toEqual([5, 5, 0.4]);
});

it("finds a sharp turn and ignores a round one", () => {
  const angle = resample([0, 0, 1, 200, 0, 1, 0, 60, 1]);
  expect(corners(angle)).toHaveLength(3);
  const arc = resample(line(40, (at) => [Math.cos(at / 13) * 200, Math.sin(at / 13) * 200]));
  expect(corners(arc)).toHaveLength(2);
});

it("takes the wobble out without moving the ends", () => {
  const shaky = line(80, (at) => [at * 6, at % 2 ? 6 : -6]);
  const calm = centreLine(shaky, 30);
  const middle = calm.filter((_, at) => at % 3 === 1).slice(12, -12);
  expect(Math.max(...middle.map(Math.abs))).toBeLessThan(1);
  expect(calm.slice(0, 2)).toEqual(shaky.slice(0, 2));
  expect(calm.slice(-3, -1)).toEqual(shaky.slice(-3, -1));
  expect(lengthOf(calm)).toBeLessThan(lengthOf(shaky));
});

it("presses harder when the pen is slow", () => {
  expect(pressureFrom(1, 20, 0.5)).toBeGreaterThan(0.5);
  expect(pressureFrom(90, 16, 0.5)).toBeLessThan(0.5);
});
