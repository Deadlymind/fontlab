import { expect, it } from "vitest";
import { covers, formsOfA } from "./covers";

it("knows which texts the house hand can write", () => {
  for (const text of ["Größe: 5 °C, §3", "Ça va? « Où ? »", "Zażółć gęślą jaźń", "¿Qué número es el 1.º?", "Ağır İş", "Tiếng Việt", "20 % – 30 ¢…", "one\u00A0two\u202Fthree\nfour"]) expect(covers(text), text).toBe(true);
  // One character that the font lacks would stand there in another typeface.
  for (const text of ["Þór", "Привет", "日本語", "ħ", "50 µm", "a→b", "ẞ"]) expect(covers(text), text).toBe(false);
});

it("finds an a with every accent that the font has", () => {
  for (const letter of "áàâäãåāăąảạấ") expect(letter.replace(formsOfA, ""), letter).toBe("");
});
