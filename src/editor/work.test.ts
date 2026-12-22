import { expect, it } from "vitest";
import { characters } from "@/engine/characters";
import type { Stroke } from "@/engine/letter";
import { starter } from "@/engine/starter";
import { allCharacters, changedLetter, drawnCount, isDrawn, missingIn, ownWork, sampleWork, spacedText, usualHeight, withLetter, withLetters, without, withPair, withPen, withSides, withSpacing } from "./work";

const house = starter();
const sample = sampleWork("Sample", "Hello");
const own = ownWork("Mine", "Hello");

it("counts what is drawn", () => {
  expect(drawnCount(sample)).toBe(87);
  expect(drawnCount(own)).toBe(0);
  const erased = [{ ...(house.a[0] as Stroke), erase: true }];
  expect(isDrawn(erased)).toBe(false);
  expect(drawnCount(withLetter(own, "a", erased))).toBe(0);
});

it("puts letters in and takes them out", () => {
  const one = withLetter(own, "a", house.a);
  expect(one.letters.a).toBe(house.a);
  expect(withLetter(one, "a", house.a)).toBe(one);
  expect(withLetter(one, "a", []).letters).toEqual({});
  expect(drawnCount(withLetters(one, { b: house.b, c: house.c }))).toBe(3);
});

it("keeps an added character in the list while it is empty", () => {
  const more = withLetter(withLetter(own, "ß", []), "é", house.e);
  expect(allCharacters(more).slice(87)).toEqual(["ß", "é"]);
  expect(allCharacters(own)).toBe(characters);
  expect(allCharacters(without(more, "ß")).slice(87)).toEqual(["é"]);
});

it("shows only true neighbours for spacing, and drawn letters alone when none meet", () => {
  const known = new Set(["b", "x", " ", "o"]);
  expect(spacedText("box, box", known, ["b", "o", "x"])).toBe("box box");
  expect(spacedText("bax ob", known, ["b", "o", "x"])).toBe("b x ob");
  expect(spacedText("a big axe", known, ["b", "x"])).toBe("bxbxbx");
  expect(spacedText("a cat", new Set(["a"]), ["a"])).toBe("aaa");
  expect(spacedText("a cat", new Set(), [])).toBe("");
});

it("sets and resets spacing by hand", () => {
  const set = withPair(withSides(own, "a", [10, 20]), "AV", -40);
  expect(set.spacing).toMatchObject({ sides: { a: [10, 20] }, pairs: { AV: -40 } });
  expect(withSides(set, "a", null).spacing.sides).toEqual({});
  expect(withPair(set, "AV", null).spacing.pairs).toEqual({});
  expect(withSpacing(set, { space: 50 }).spacing.pairs).toEqual({ AV: -40 });
});

it("gives all letters another pen", () => {
  const round = withPen(sample, { pen: "mono", width: 40 });
  expect(Object.values(round.letters).every((letter) => (letter[0] as Stroke).pen === "mono" && (letter[0] as Stroke).width === 40)).toBe(true);
});

it("knows which single letter an undo has changed", () => {
  expect(changedLetter(sample, withLetter(sample, "k", []))).toBe("k");
  expect(changedLetter(sample, withPen(sample, { width: 30 }))).toBeNull();
  expect(changedLetter(sample, withSpacing(sample, { space: 1 }))).toBeNull();
});

it("finds what a text still needs", () => {
  expect(missingIn("Aha, a baa", new Set("Aa,"))).toEqual(["h", "b"]);
  expect(missingIn(" \n", new Set())).toEqual([]);
});

it("knows how high a character usually is", () => {
  expect(usualHeight("p").bottom).toBeLessThan(-100);
  expect(usualHeight("é").top).toBe(usualHeight("e").top);
  expect(usualHeight("Ж")).toEqual({ bottom: 0, top: 700 });
  expect(usualHeight("ж")).toEqual({ bottom: 0, top: 470 });
});
