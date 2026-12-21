import { expect, it } from "vitest";
import { parse } from "opentype.js";
import { starter } from "./sample";
import { brush, empty, measure, outlines, readProject } from "./letters";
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
