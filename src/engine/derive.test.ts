import { expect, it } from "vitest";
import { characters } from "./characters";
import { canMake, derived, type Made, sourcesOf } from "./derive";
import { reink } from "./letter";
import { starter } from "./starter";

const house = starter();
const madeFrom = (drawn: readonly string[]) => new Set([...derived(Object.fromEntries(drawn.map((character) => [character, house[character]])))].map(([character]) => character));

it("names the letters that somebody has to draw for a character", () => {
  expect(sourcesOf("Ä")).toEqual(["A"]);
  expect(sourcesOf("ế")).toEqual(["e"]);
  expect(sourcesOf("œ")).toEqual(["o", "e"]);
  expect(sourcesOf("½")).toEqual(["1", "/", "2"]);
  expect(sourcesOf("÷")).toEqual(["-"]);
  // The pen writes these by itself, and nothing else leads to an omega.
  expect(sourcesOf("“")).toEqual([]);
  expect(sourcesOf("ß")).toEqual([]);
  expect(sourcesOf("Ω")).toEqual(["Ω"]);
});

it("knows what it can make and what not", () => {
  const made = madeFrom(Object.keys(house));
  for (let code = 0x21; code < 0x2130; code += 1) {
    const character = String.fromCodePoint(code);
    if (!characters.includes(character)) expect(canMake(character), `${code.toString(16)} ${character}`).toBe(made.has(character));
  }
  // An Icelandic þ would need a drawing of its own.
  expect([..."§¢ªºéẞþŋµ"].map(canMake)).toEqual([true, true, true, true, true, false, false, false, false]);
});

it("keeps small and crossed signs open, however fat the pen", () => {
  const whites = ({ pieces }: Made) => pieces.reduce((sum, { outline }) => sum + outline.contours.length - 1, 0);
  for (const width of [30, 92, 150]) {
    const letters = Object.fromEntries(Object.entries(house).map(([character, letter]) => [character, reink(letter, { pen: "mono", width })]));
    const all = new Map(derived(letters));
    for (const [character, least] of Object.entries({ "°": 1, ª: 1, º: 1, ø: 2, Ø: 2, "®": 2, "§": 1 })) {
      const made = all.get(character);
      expect(made && whites(made), `${character} ${width}`).toBeGreaterThanOrEqual(least);
    }
    // The dots of ÷ stay away from its line.
    const [line, above, below] = (all.get("÷")?.pieces ?? []).map(({ outline: { box }, dy }) => [box.bottom + dy, box.top + dy]);
    expect(above[0] - line[1], String(width)).toBeGreaterThan(20);
    expect(line[0] - below[1], String(width)).toBeGreaterThan(20);
  }
});

it("asks for exactly as much as each character needs", () => {
  for (const character of madeFrom(Object.keys(house))) {
    const sources = sourcesOf(character);
    // Accents all work alike, so a few of them are enough here.
    if (sources.length === 1 && character.normalize("NFD").length > 1 && !"éǖġŉď".includes(character)) continue;
    expect(madeFrom(["x", ...sources]).has(character), character).toBe(true);
    for (const left of sources) expect(madeFrom(["x", ...sources.filter((one) => one !== left)]).has(character), `${character} without ${left}`).toBe(false);
  }
});
