import { beforeAll, expect, it } from "vitest";
import { characters } from "../characters";
import { finish } from "../face";
import { type Letter, outlineOf, reink } from "../letter";
import type { Page, Painter } from "../paint";
import { starter } from "../starter";
import { findSheet, lightOf } from "./find";
import { cellsOf, decode, encode, frame, sheetPage, writeInto } from "./layout";
import { planeFrom, reverse, through } from "./plane";
import { type Camera, photographed, rasterised } from "./pretend";
import { letterIn, readCells, readPhoto, usualLevel } from "./read";

const house = starter();
const all = new Set(characters);

function filled(chosen: ReadonlySet<string>, letters: Readonly<Record<string, Letter>>, size: "a4" | "letter" = "a4", colour = "#23306E"): Page {
  const page = sheetPage(chosen, size, { title: "", how: [], foot: "" });
  return {
    ...page,
    paint(painter) {
      page.paint(painter);
      for (const cell of cellsOf(chosen)) {
        const outline = letters[cell.character] && outlineOf(letters[cell.character]);
        if (outline) writeInto(painter, cell, outline, size, colour);
      }
    },
  };
}
const camera: Camera = {
  width: 900,
  height: 1200,
  corners: [[150, 160], [760, 128], [815, 1030], [96, 1010]],
  light: (x, y) => 1.02 - 0.3 * x - 0.15 * y,
  grain: 0.03,
  table: () => [0.4, 0.45, 0.58],
};
const look = (page: Page, more: Partial<Camera> = {}) => {
  const view = { ...camera, ...more };
  return lightOf(photographed(page, rasterised(page, 7), view), view.width, view.height);
};

let page: Page;
beforeAll(() => {
  page = filled(all, house);
});

function readAll(light: ReturnType<typeof look>): Record<string, Letter | null> {
  const sheet = findSheet(light);
  if (!("plane" in sheet)) throw new Error(`only ${sheet.marks} marks`);
  return Object.fromEntries(finish(readCells(light, sheet)).map((cell) => [cell.character, letterIn(cell)]));
}
it("keeps the words beside the title apart from it, in every language", () => {
  const how = ["Nimm einen dunklen Filzstift und schreibe so, dass alles auf der roten Linie steht.", "Fotografiere danach das ganze Blatt von oben."];
  const said: { text: string; x: number; y: number; size: number; align?: string }[] = [];
  const width = (text: string, size: number) => text.length * size * 0.55;
  const painter: Painter = { rect() {}, line() {}, circle() {}, shape() {}, width, words: (text, x, y, size, _colour, align) => void said.push({ text, x, y, size, align }) };
  sheetPage(new Set("a"), "a4", { title: "", how, foot: "" }, { width: 100, paint: () => undefined }).paint(painter);
  const beside = said.filter(({ align }) => align === "end");
  expect(beside.map(({ text }) => text).join(" ")).toBe(how.join(" "));
  expect(beside.length).toBeLessThanOrEqual(3);
  for (const { text, x, y, size } of beside) {
    expect(x - width(text, size)).toBeGreaterThan((210 - frame.width) / 2 + 3 + 100 + 5);
    // Between the black squares above and the boxes below.
    expect(y - size - (297 - frame.height) / 2).toBeGreaterThan(9.5);
    expect(y + size * 0.3 - (297 - frame.height) / 2).toBeLessThan(23.5);
  }
});

/** The largest difference in size between what was written and what was read. */
const worst = (read: Record<string, Letter | null>, written: Readonly<Record<string, Letter>> = house) =>
  Math.max(...Object.entries(read).map(([character, letter]) => {
    const found = letter && outlineOf(letter)?.box;
    const real = outlineOf(written[character])?.box;
    if (!found || !real) return Number.POSITIVE_INFINITY;
    return Math.max(Math.abs(found.top - real.top), Math.abs(found.bottom - real.bottom), Math.abs(found.right - found.left - real.right + real.left));
  }));

it("writes the characters of a sheet into the strip and reads them back", () => {
  for (const chosen of [all, new Set("abc"), new Set("~"), new Set<string>()]) expect(decode(encode(chosen))).toEqual(chosen);
  const squares = encode(new Set("Az09"));
  squares.forEach((_, at) => {
    expect(decode(squares.map((bit, place) => (place === at ? 1 - bit : bit)))).toBeNull();
  });
  expect(decode([])).toBeNull();
});

it("keeps all boxes inside the frame, apart from each other", () => {
  const cells = cellsOf(all);
  expect(cells).toHaveLength(87);
  for (const { left, top } of cells) {
    expect(left).toBeGreaterThan(0);
    expect(left + 20.4).toBeLessThan(frame.width);
    expect(top + 17.5).toBeLessThan(245);
  }
  expect(cellsOf(new Set("ba")).map((cell) => cell.character)).toEqual(["a", "b"]);
});

it("straightens and bends back", () => {
  const plane = planeFrom([[0, 0], [100, 0], [100, 50], [0, 50]], [[10, 12], [300, 40], [280, 260], [30, 200]]);
  if (!plane) throw new Error("no plane");
  const [x, y] = through(plane, 100, 50);
  expect(x).toBeCloseTo(280, 6);
  expect(y).toBeCloseTo(260, 6);
  const [u, v] = through(reverse(plane), ...through(plane, 33, 21));
  expect(u).toBeCloseTo(33, 6);
  expect(v).toBeCloseTo(21, 6);
  expect(planeFrom([[0, 0], [1, 1], [2, 2], [3, 3]], [[0, 0], [1, 0], [1, 1], [0, 1]])).toBeNull();
});

it("reads every letter from a slanted photo", () => {
  expect(worst(readAll(look(page)))).toBeLessThan(20);
});

it("reads a sheet that lies on its side or upside down, even when it looks squeezed", () => {
  for (const turn of [1, 2]) {
    const corners = camera.corners.map((_, at) => camera.corners[(at + turn) % 4]);
    // On its side, this photo has 2.4 pixels per millimetre from top to bottom: 30 units are one of them.
    expect(worst(readAll(look(page, { corners })))).toBeLessThan(30);
  }
});

it("is not confused by a hard shadow or a dark room", () => {
  expect(worst(readAll(look(page, { light: (x, y) => (x + y * 0.4 > 0.75 ? 0.5 : 1) * camera.light(x, y) })))).toBeLessThan(20);
  expect(worst(readAll(look(page, { light: (x, y) => 0.35 * camera.light(x, y) })))).toBeLessThan(24);
});

it("reads faint pencil, and pens that are nearly as light as the printed lines", () => {
  const some = new Set("aeghoqsxABGKRSW0258i.=&@%");
  const thin = Object.fromEntries([...some].map((character) => [character, reink(house[character], { pen: "mono", width: 24 })]));
  const dark = { light: (x: number, y: number) => 0.35 * camera.light(x, y) };
  for (const [colour, more, pale] of [["#A8A8A8", {}, true], ["#A8A8A8", dark, true], ["#C83030", {}, true], ["#23306E", dark, false]] as const) {
    const view = { ...camera, ...more };
    const sheet = filled(some, thin, "a4", colour);
    const photo = photographed(sheet, rasterised(sheet, 7), view);
    const light = lightOf(photo, view.width, view.height);
    const found = findSheet(light);
    if (!("plane" in found)) throw new Error(`only ${found.marks} marks`);
    const read: Record<string, Letter | null> = {};
    let level = 0;
    for (const step of readPhoto(photo, light, found)) {
      if (step.kind === "cell") read[step.cell.character] = step.letter;
      else if (step.kind === "end") level = step.level;
    }
    expect(level < usualLevel, colour).toBe(pale);
    expect(Object.keys(read)).toHaveLength(25);
    // The thin lines are hardly two pixels wide in this photo.
    expect(worst(read, thin), colour).toBeLessThan(48);
  }
}, 60_000);

it("knows a sheet with only some characters, and which boxes are empty", () => {
  const some = new Set("abcxyz");
  const read = readAll(look(filled(some, { a: house.a, c: house.c, z: house.z }, "letter")));
  expect(Object.keys(read)).toEqual([..."abcxyz"]);
  expect(Object.entries(read).filter(([, letter]) => letter).map(([character]) => character)).toEqual(["a", "c", "z"]);
});

it("says how many marks it saw when a corner is missing", () => {
  const light = look(page, { corners: camera.corners.map(([x, y]) => [x + 260, y]) });
  const sheet = findSheet(light);
  expect("marks" in sheet && sheet.marks).toBe(2);
  const blank = findSheet({ width: 300, height: 200, data: new Uint8Array(60_000).fill(200) });
  expect(blank).toEqual({ marks: 0 });
});
