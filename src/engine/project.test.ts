import { expect, it } from "vitest";
import { usualSpacing } from "./face";
import { outlineOf } from "./letter";
import { emptyProject, hasInk, isDrawable, type Project, readProject, writeProject } from "./project";
import { starter } from "./starter";
import { doubleArea, flatten } from "./vector";

const { a, b } = starter();
const project: Project = {
  name: "Zoë’s hand",
  letters: { a, b: [...b, { contours: outlineOf(a)?.contours ?? [] }] },
  spacing: { ...usualSpacing, space: 70, sides: { a: [10, 20.5] }, pairs: { ab: -30 } },
  current: "b",
  text: "Ab ovo",
};

it("reads back exactly what it wrote", () => {
  expect(readProject(writeProject(project))).toEqual(project);
  expect(hasInk(project)).toBe(true);
  expect(hasInk(emptyProject("One", ""))).toBe(false);
});

it("leaves the letters of older projects as they were drawn", () => {
  const { vary: _vary, ...spacing } = usualSpacing;
  expect(readProject(JSON.stringify({ ...JSON.parse(writeProject(project)), spacing })).spacing.vary).toBe(0);
});

it("leaves empty letters out", () => {
  expect(readProject(writeProject({ ...project, letters: { a, b: [] } })).letters).toEqual({ a });
});

it("refuses what is not a project, and says so", () => {
  const raw = JSON.parse(writeProject(project));
  for (const change of [
    { letters: [] }, { letters: { ab: raw.letters.a } }, { letters: { a: [{ ...raw.letters.a[0], points: [1, 2] }] } },
    { letters: { a: [{ ...raw.letters.a[0], points: [1, "2", 0.5] }] } }, { letters: { a: [{ ...raw.letters.a[0], pen: "quill" }] } },
    { letters: { a: [{ ...raw.letters.a[0], width: 1e9 }] } }, { letters: { a: [{ shape: [[[1, 2, 3]]] }] } }, { letters: { a: [{ shape: [] }] } },
    { name: 5 }, { name: "x".repeat(41) }, { current: "ab" }, { current: " " }, { text: null },
    { spacing: { ...usualSpacing, space: -1 } }, { spacing: { ...usualSpacing, sides: { a: [1] } } }, { spacing: { ...usualSpacing, pairs: { AV: "far" } } }, { spacing: { ...usualSpacing, vary: 101 } }, { spacing: 7 },
  ]) expect(() => readProject(JSON.stringify({ ...raw, ...change })), JSON.stringify(change).slice(0, 80)).toThrow("not a FontLab project");
  for (const text of ["", "{}", "[]", "null", "GIF89a"]) expect(() => readProject(text)).toThrow("not a FontLab project");
  expect(() => readProject(JSON.stringify({ ...raw, version: 3 }))).toThrow("newer version");
});

// The first version kept every letter as 96 × 112 dots.
const dots = (ink: (x: number, y: number) => boolean) => Array.from({ length: 96 * 112 }, (_, at) => (ink(at % 96, Math.floor(at / 96)) ? "1" : "0")).join("");
const block = dots((x, y) => x >= 20 && x < 50 && y >= 18 && y < 88 && !(x >= 30 && x < 40 && y >= 40 && y < 60));
const old = { name: "One", letters: { B: block }, space: 7, smooth: false };

it("still opens projects of the first version", () => {
  const read = readProject(JSON.stringify({ ...old, current: "b", wordSpace: 720, bearings: { b: [0.5, 24] } }));
  expect(read).toMatchObject({ name: "One", current: "b" });
  expect(read.spacing).toEqual({ even: false, kerning: false, space: 63, word: 720, sides: { b: [4.5, 216] }, pairs: {}, vary: 0 });
  const outline = outlineOf(read.letters.B);
  expect(outline?.box).toEqual({ left: 180, bottom: 0, right: 450, top: 630 });
  expect(outline?.contours.map((contour) => doubleArea(flatten(contour)) / 2)).toEqual([270 * 630, -90 * 180]);
  expect(readProject(JSON.stringify(old))).toMatchObject({ current: "B" });
  expect(readProject(JSON.stringify(old)).spacing.word).toBe(330);
});

it("rounds the steps of old letters when they were meant to be smooth", () => {
  const slope = dots((x, y) => y >= 20 && y < 88 && x >= 60 - y / 2 && x < 75 - y / 2);
  const smooth = readProject(JSON.stringify({ ...old, letters: { l: slope }, smooth: true }));
  const rough = readProject(JSON.stringify({ ...old, letters: { l: slope } }));
  const points = (read: Project) => outlineOf(read.letters.l)?.contours.flat().length ?? 0;
  expect(points(smooth)).toBeLessThan(points(rough) / 4);
});

it("refuses damaged projects of the first version", () => {
  for (const change of [{ letters: true }, { letters: { A: "01" } }, { letters: { A: block.replace("1", "2") } }, { letters: { AB: block } }, { current: "BA" }, { wordSpace: -1 }, { wordSpace: "330" }, { bearings: [] }, { bearings: { A: [0, 25] } }, { bearings: { A: [false, 4] } }, { space: 21 }, { smooth: 1 }])
    expect(() => readProject(JSON.stringify({ ...old, ...change })), JSON.stringify(change).slice(0, 60)).toThrow();
});

it("knows which characters can be drawn", () => {
  expect(["a", "é", "ß", "あ", "€", "😀"].map(isDrawable)).toEqual(Array(6).fill(true));
  expect(["", "ab", " ", "\n", "\u0301", "\u200B", "e\u0301"].map(isDrawable)).toEqual(Array(7).fill(false));
});
