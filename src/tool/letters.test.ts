import { expect, it } from "vitest";
import { parse } from "opentype.js";
import { starter } from "./sample";
import { brush, empty, measure, metrics, outlines, readProject, transform, width, height } from "./letters";
import { compile } from "./opentype";
it("keeps closed counters distinct", () => {
  const letters = starter();
  expect(outlines(letters.A)).toHaveLength(2);
  expect(outlines(letters.B)).toHaveLength(3);
});
it("bounds the eraser at the drawing edge", () => {
  const pixels = empty();
  brush(pixels, [0, 0], [10, 10], 5);
  expect(measure(pixels).span).toBeGreaterThan(0);
  brush(pixels, [0, 0], [10, 10], 5, true);
  expect(measure(pixels).span).toBe(0);
});
it("rejects malformed project input", () =>
  expect(() => readProject('{"letters":{"A":"000"}}')).toThrow());
it("round trips a valid font with a space and mapped characters", () => {
  const bytes = compile("Test", starter(), 8, true);
  const font = parse(bytes);
  expect(font.charToGlyphIndex(" ")).toBeGreaterThan(0);
  expect(font.charToGlyphIndex("A")).toBeGreaterThan(0);
  expect(font.charToGlyphIndex("0")).toBeGreaterThan(0);
  expect(font.charToGlyphIndex("a")).toBe(0);
});
it("mirrors and moves pixels without clipping or modifying the source", () => {
  const ink = empty();
  ink[0] = 1;
  expect(transform(ink, -1, 0)).toBe(ink);
  expect(transform(ink, 0, -1)).toBe(ink);
  const moved = transform(ink, 3, 5);
  expect(moved[width * 5 + 3]).toBe(1);
  expect(ink[0]).toBe(1);
  expect(ink[width * 5 + 3]).toBe(0);
  expect(transform(ink, 0, 0, "x")[width - 1]).toBe(1);
  expect(transform(ink, 0, 0, "y")[width * (height - 1)]).toBe(1);
  for (const axis of ["x", "y"] as const)
    expect(transform(transform(moved, 0, 0, axis), 0, 0, axis)).toEqual(moved);
});
it("loads legacy saves and validates new spacing and character data", () => {
  const raw = { name: "One", letters: { B: starter().B.join("") }, space: 7, smooth: false };
  expect(readProject(JSON.stringify(raw))).toMatchObject({ current: "B", wordSpace: 330, bearings: {} });
  const custom = { current: "b", wordSpace: 720, bearings: { b: [0.5, 24] } };
  expect(readProject(JSON.stringify({ ...raw, ...custom }))).toMatchObject(custom);
  for (const malformed of [
    { letters: [] }, { letters: true }, { letters: "A" }, { current: "BA" },
    { wordSpace: -1 }, { wordSpace: "330" }, { bearings: [] },
    { bearings: { A: [4, 3.3] } }, { bearings: { A: [0, 25] } },
    { bearings: { A: [4] } }, { bearings: { A: [false, 4] } },
  ]) expect(() => readProject(JSON.stringify({ ...raw, ...malformed }))).toThrow();
});
it("writes independent side bearings and word space to the actual OTF", () => {
  const { A, B } = starter();
  const font = parse(compile("Side Test", { A, B }, 8, false, { A: [3, 14] }, 510));
  expect(font.charToGlyph(" ").advanceWidth).toBe(510);
  expect(font.charToGlyph("A").advanceWidth).toBe((measure(A).span + 17) * 9);
  expect(font.charToGlyph("A").getBoundingBox().x1).toBe(27);
  expect(font.charToGlyph("B").advanceWidth).toBe(metrics(B, 8).advance);
  expect(font.charToGlyph("B").getBoundingBox().x1).toBe(36);
});
it("rejects an empty font or noisy trace without overwriting its pixels", () => {
  expect(() => compile("Empty", {}, 8, false)).toThrow(/Draw/);
  const noise = empty();
  for (let i = 0; i < noise.length; i += 2)
    if (Math.floor(i / width) % 2 === 0) noise[i] = 1;
  const saved = noise.slice();
  expect(() => compile("Noise", { B: noise }, 8, false)).toThrow(/specks in B/);
  expect(noise).toEqual(saved);
});
