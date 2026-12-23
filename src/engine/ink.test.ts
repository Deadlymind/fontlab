import { expect, it } from "vitest";
import { edges, withoutDust } from "./edge";
import { emptyField, fillContours, type Nib, step, sweep } from "./field";
import { fitLoop, fitLoops } from "./fit";
import { type Contour, doubleArea, flatten } from "./vector";

const round = (width: number): Nib => ({ pen: "mono", width, angle: 0 });
const inked = (nib: Nib, ...lines: number[][]) => {
  const field = emptyField({ left: -200, bottom: -200, right: 700, top: 700 });
  for (const line of lines) sweep(field, line, nib);
  return field;
};
const area = (loops: readonly (readonly number[])[]) => loops.reduce((sum, loop) => sum + doubleArea(loop) / 2, 0);
const areaOf = (contours: readonly Contour[]) => area(contours.map((contour) => flatten(contour, 3)));

it("draws a dot with the area of a circle", () => {
  const loops = edges(inked(round(100), [300, 300, 0.5]), step);
  expect(loops).toHaveLength(1);
  expect(area(loops)).toBeCloseTo(Math.PI * 2500, -1.5);
});

it("runs outer edges to the left and holes to the right", () => {
  const ring = Array.from({ length: 73 }, (_, at) => [300 + Math.cos((at * Math.PI) / 36) * 200, 300 + Math.sin((at * Math.PI) / 36) * 200, 0.5]).flat();
  const loops = edges(inked(round(60), ring), step);
  expect(loops.map((loop) => Math.sign(doubleArea(loop))).sort()).toEqual([-1, 1]);
  expect(area(loops) / (Math.PI * (230 ** 2 - 170 ** 2))).toBeCloseTo(1, 2);
});

it("joins crossing strokes instead of stacking them", () => {
  const loops = edges(inked(round(80), [100, 300, 0.5, 500, 300, 0.5], [300, 100, 0.5, 300, 500, 0.5]), step);
  expect(loops).toHaveLength(1);
  const arm = 400 * 80 + Math.PI * 1600;
  expect(area(loops)).toBeLessThan(2 * arm - 80 * 80 + 300);
  expect(area(loops)).toBeGreaterThan(2 * arm - 80 * 80 - 300);
});

it("cuts a stroke in two with the eraser", () => {
  const field = inked(round(80), [100, 300, 0.5, 500, 300, 0.5]);
  sweep(field, [300, 200, 0.5, 300, 400, 0.5], round(60), true);
  expect(edges(field, step)).toHaveLength(2);
});

it("gives the marker thick and thin lines", () => {
  const marker: Nib = { pen: "marker", width: 100, angle: 0 };
  const down = area(edges(inked(marker, [300, 100, 0.5, 300, 500, 0.5]), step));
  const across = area(edges(inked(marker, [100, 300, 0.5, 500, 300, 0.5]), step));
  expect(down).toBeGreaterThan(across * 2);
});

it("lets the brush leave the paper narrow", () => {
  const field = inked({ pen: "brush", width: 100, angle: 0 }, Array.from({ length: 60 }, (_, at) => [at * 8, 300, 0.7]).flat());
  const [loop] = edges(field, step);
  const height = (from: number, to: number) => {
    const ys = loop.filter((_, at) => at % 2 && loop[at - 1] > from && loop[at - 1] < to);
    return Math.max(...ys) - Math.min(...ys);
  };
  expect(height(460, 480)).toBeLessThan(height(200, 260) * 0.6);
});

it("drops dust but keeps dots", () => {
  const loops = edges(inked(round(12), [100, 100, 0.5]), step);
  expect(withoutDust(loops)).toHaveLength(0);
  expect(withoutDust(edges(inked(round(30), [100, 100, 0.5]), step))).toHaveLength(1);
});

it("fits few curves close to the edge, with points on the outermost places", () => {
  const ring = Array.from({ length: 73 }, (_, at) => [300 + Math.cos((at * Math.PI) / 36) * 240, 250 + Math.sin((at * Math.PI) / 36) * 160, 0.5]).flat();
  const loops = edges(inked(round(70), ring), step);
  const contours = loops.map((loop) => fitLoop(loop));
  for (const contour of contours) expect(contour.length).toBeLessThan(14);
  expect(areaOf(contours) / area(loops)).toBeCloseTo(1, 2);
  const outer = contours.find((contour) => areaOf([contour]) > 0) ?? [];
  const points = outer.map((entry) => entry.slice(-2));
  const right = Math.max(...points.map(([x]) => x));
  expect(right).toBeGreaterThan(572);
  expect(right).toBeLessThan(578);
  expect(contours.flat(2).every(Number.isInteger)).toBe(true);
});

it("puts a point at each end of a straight side, however long it is", () => {
  const [bar] = edges(inked(round(80), [-100, 300, 0.5, 600, 300, 0.5]), step).map((loop) => fitLoop(loop));
  const heights = bar.flatMap((entry) => entry.filter((_, at) => at % 2));
  expect([Math.min(...heights), Math.max(...heights)]).toEqual([260, 340]);
  const straight = bar.flatMap((entry, at) => (entry.length === 2 && at ? [Math.abs(entry[0] - (bar[at - 1].at(-2) ?? 0))] : []));
  expect(straight.filter((length) => length > 690)).toHaveLength(2);
});

it("keeps a shape with one straight and one round side", () => {
  const half = Array.from({ length: 61 }, (_, at) => [300 + 100 * Math.cos((at * Math.PI) / 60), 300 + 100 * Math.sin((at * Math.PI) / 60)]).flat();
  for (let x = 204; x < 400; x += 4) half.push(x, 300);
  const [moon, ...others] = fitLoops([half, [0, 0, 100, 0, 200, 0]]);
  expect(others).toEqual([]);
  expect(areaOf([moon]) / (Math.PI * 5000)).toBeCloseTo(1, 1);
});

it("keeps the corners of a square", () => {
  const square: Contour = [[100, 100], [400, 100], [400, 400], [100, 400]];
  const field = emptyField({ left: 0, bottom: 0, right: 500, top: 500 });
  fillContours(field, [square]);
  const [contour] = edges(field, step).map((loop) => fitLoop(loop));
  expect(contour).toHaveLength(4);
  expect(contour.map(([x, y]) => [Math.round(x / 100), Math.round(y / 100)]).sort()).toEqual([[1, 1], [1, 4], [4, 1], [4, 4]]);
});

it("grows and shrinks traced shapes evenly", () => {
  const square: Contour = [[100, 100], [400, 100], [400, 400], [100, 400]];
  const sized = (grow: number) => {
    const field = emptyField({ left: 0, bottom: 0, right: 500, top: 500 });
    fillContours(field, [square], grow);
    return area(edges(field, step));
  };
  expect(Math.sqrt(sized(-20))).toBeCloseTo(260, -0.5);
  expect(sized(20)).toBeGreaterThan(330 * 330);
});
