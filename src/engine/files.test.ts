import { expect, it } from "vitest";
import { cast } from "./face";
import { crc32, zipped } from "./pack";
import type { Painter } from "./paint";
import { pdfFile } from "./pdf";
import { proofPages, strongestPairs, wrapped } from "./proof";
import { starter } from "./starter";
import { calmed, darkness, divide, inverted, traceInk } from "./trace";
import { doubleArea, flatten } from "./vector";

const text = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
const face = cast(starter());

it("writes a PDF whose table of contents points at its parts", async () => {
  const words = { facts: "87 characters", sizes: "Sizes", glyphs: "Glyphs", pairs: "Pairs", date: "Today (now)" };
  const pages = proofPages({ face, name: "House Hand", text: "Quick quail", groups: ["ABC", "abc"], size: "a4", words });
  const file = text(await pdfFile(pages, { title: "Zoë’s proof", date: new Date(0) }));
  expect(file.startsWith("%PDF-1.4")).toBe(true);
  expect(file.trimEnd().endsWith("%%EOF")).toBe(true);
  const start = Number(/startxref\n(\d+)/.exec(file)?.[1]);
  expect(file.slice(start, start + 4)).toBe("xref");
  const places = file.slice(start).match(/^\d{10} 00000 n /gm) ?? [];
  places.forEach((line, at) => {
    const place = Number(line.slice(0, 10));
    expect(file.slice(place, place + 12).startsWith(`${at + 1} 0 obj`)).toBe(true);
  });
  expect(file.match(/\/Type \/Page /g)).toHaveLength(pages.length);
  expect(file).toContain("<FEFF005a006f00eb2019");
});

it("draws words that Helvetica does not have as a picture", async () => {
  const asked: string[] = [];
  const page = { width: 100, height: 100, paint: (painter: Painter) => {
    painter.words("Plain", 10, 10, 4, "#000000");
    painter.words("Żółw", 10, 20, 4, "#1F2BD1");
    painter.words("Żółw", 10, 30, 4, "#1F2BD1");
  } };
  const pages = [page];
  const file = text(await pdfFile(pages, { title: "Words", words: (word) => {
    asked.push(word);
    return { width: 4, height: 2, baseline: 2, ink: new Uint8Array(8).fill(255) };
  } }));
  expect(asked).toEqual(["Żółw"]);
  expect(file).toContain("/SMask");
});

it("breaks lines where they are full, and long words where it must", () => {
  const lines = wrapped(face, "one two three\nfour", 10, 24);
  expect(lines.join(" ").split(/\s+/)).toEqual(["one", "two", "three", "four"]);
  expect(lines.length).toBeGreaterThan(2);
  expect(wrapped(face, "Donaudampfschiff", 10, 20).join("")).toBe("Donaudampfschiff");
});

it("lists the pairs with the largest corrections first", () => {
  const pairs = strongestPairs(face, 10);
  expect(pairs).toHaveLength(10);
  expect(Math.abs(pairs[0].value)).toBeGreaterThanOrEqual(Math.abs(pairs[9].value));
  expect(pairs.every(({ pair }) => pair.length === 2)).toBe(true);
});

it("packs files into a ZIP", async () => {
  expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  const files = [{ name: "a.txt", bytes: new TextEncoder().encode("hello ".repeat(50)) }, { name: "ü.txt", bytes: new Uint8Array(0) }];
  const zip = await zipped(files, new Date(2026, 0, 2, 3, 4, 6));
  const view = new DataView(zip.buffer);
  expect(view.getUint32(0, true)).toBe(0x04034b50);
  const packed = view.getUint32(18, true);
  const open = await new Response(new Blob([zip.slice(30 + 5, 30 + 5 + packed)]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  expect(open).toBe("hello ".repeat(50));
  const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  expect(view.getUint16(end + 10, true)).toBe(2);
  expect(view.getUint32(view.getUint32(end + 16, true), true)).toBe(0x02014b50);
});

it("traces a dark disc on light paper", () => {
  const size = 80;
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let at = 0; at < size * size; at += 1) {
    const away = Math.hypot((at % size) - 40, Math.floor(at / size) - 40);
    rgba.set([...Array(3).fill(away < 20 ? 40 : 220), 255], at * 4);
  }
  const grey = darkness(rgba, size, size);
  const level = divide(grey.data);
  expect(level).toBeGreaterThan(0.2);
  expect(level).toBeLessThan(0.8);
  const [disc, ...others] = traceInk(calmed(grey), level, { left: 0, top: 800, size: 10 });
  expect(others).toHaveLength(0);
  expect(doubleArea(flatten(disc)) / 2 / (Math.PI * 200 ** 2)).toBeCloseTo(1, 1);
  const high = Math.max(...disc.map((entry) => entry[entry.length - 1]));
  expect(Math.abs(high - 595)).toBeLessThan(12);
  expect(traceInk(inverted(grey), 1 - level, { left: 0, top: 800, size: 10 })).toHaveLength(2);
});

it("sees nothing where a picture is transparent", () => {
  expect(Math.max(...darkness(new Uint8ClampedArray(16), 2, 2).data)).toBe(0);
});
