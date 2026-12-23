import { expect, it } from "vitest";
import { characters } from "@/engine/characters";
import type { Stroke } from "@/engine/letter";
import { starter } from "@/engine/starter";
import { allCharacters, changedLetter, drawnCount, isDrawn, missingIn, nextAfter, orNothing, ownWork, sampleWork, shelved, spacedText, usualHeight, withLetter, withLetters, without, withPair, withPen, withSides, withSpacing } from "./work";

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

it("counts a letter that the eraser took away as empty", () => {
  const wiped = [...house.l, { ...(house.l[0] as Stroke), pen: "mono" as const, width: 200, erase: true }];
  expect(orNothing(wiped)).toEqual([]);
  expect(orNothing(house.l)).toBe(house.l);
});

it("leads to the letter that the text needs next, then through the rest of the sheet", () => {
  const { a, b, e, l, o } = house;
  expect(nextAfter("b", { a, b }, ["H", "e", "l", "o"])).toBe("e");
  expect(nextAfter("e", { a, b, e }, ["H", "l", "o"])).toBe("l");
  // Capitals come after the small letters, and after the end it begins again.
  expect(nextAfter("o", { a, b, e, l, o }, ["H"])).toBe("H");
  expect(nextAfter("H", { a, b }, ["e"])).toBe("e");
  expect(nextAfter("a", { a, b }, [])).toBe("c");
  // A character that is not on the sheet comes when the text has it.
  expect(nextAfter("b", { a, b }, ["ж"])).toBe("ж");
  expect(nextAfter("a", house, [])).toBeNull();
});

it("keeps the last five fonts that made room for another one", () => {
  const kept = Array.from({ length: 7 }, (_, at) => ({ work: ownWork(`Font ${at}`, "") }));
  const names = (shelf: typeof kept) => shelf.map(({ work }) => work.name.slice(-1)).join("");
  const shelf = kept.reduce<typeof kept>((all, one) => shelved(all, one), []);
  expect(names(shelf)).toBe("65432");
  expect(names(shelved(shelf, shelf[2]))).toBe("46532");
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
  // Accented letters come from plain ones, and the pen writes quotes by itself.
  expect(missingIn("Ärger “für” Zoë, ½", new Set("rgfZo,"))).toEqual(["A", "e", "u", "1", "/", "2"]);
  // Accents on their own, joiners and marks for the direction of writing are nothing that anybody could draw.
  expect(missingIn("e\u0301 \u{1F469}\u200D\u{1F4BB} \u200F\uFE0F漢", new Set("e"))).toEqual(["\u{1F469}", "\u{1F4BB}", "漢"]);
});

it("knows how high a character usually is", () => {
  expect(usualHeight("p").bottom).toBeLessThan(-100);
  expect(usualHeight("é").top).toBe(usualHeight("e").top);
  expect(usualHeight("Ж")).toEqual({ bottom: 0, top: 700 });
  expect(usualHeight("ж")).toEqual({ bottom: 0, top: 470 });
});
