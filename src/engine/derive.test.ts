import { expect, it } from "vitest";
import { derived, sourcesOf } from "./derive";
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

it("asks for exactly as much as each character needs", () => {
  for (const character of madeFrom(Object.keys(house))) {
    const sources = sourcesOf(character);
    // Accents all work alike, so a few of them are enough here.
    if (sources.length === 1 && character.normalize("NFD").length > 1 && !"éǖġŉď".includes(character)) continue;
    expect(madeFrom(["x", ...sources]).has(character), character).toBe(true);
    for (const left of sources) expect(madeFrom(["x", ...sources.filter((one) => one !== left)]).has(character), `${character} without ${left}`).toBe(false);
  }
});
