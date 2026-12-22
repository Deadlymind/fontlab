// A proof on paper: the name, all characters, the text in falling sizes, and a
// table with every glyph and the corrections between pairs.
import { type Face, kernBetween, setLine } from "./face";
import { guides } from "./letter";
import { type Page, type Painter, paper, type PaperSize } from "./paint";

const ink = "#15172B";
const blue = "#1F2BD1";
const red = "#E03A3E";
const faint = "#D9DEF2";
const point = 25.4 / 72;

/** Sets a line of text in the font and says how wide it is. With `turns` the forms of a letter take turns. */
export function paintLine(painter: Painter, face: Face, text: string, x: number, y: number, size: number, colour = ink, turns = false): number {
  const scale = size / 1000;
  const { glyphs, width } = setLine(face, text, turns);
  for (const { form, x: at } of glyphs) for (const { outline, dx, dy } of form.pieces) painter.shape(outline, x + (at + dx) * scale, y - dy * scale, size, colour);
  return width * scale;
}

/** Breaks text into lines that fit. A word that is too long on its own is broken where it has to be. */
export function wrapped(face: Face, text: string, size: number, room: number, turns = false): string[] {
  const lines: string[] = [];
  const fits = (line: string) => (setLine(face, line, turns).width * size) / 1000 <= room;
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (fits(longer)) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const character of word) {
        if (line && !fits(line + character)) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

export type ProofWords = { readonly facts: string; readonly sizes: string; readonly glyphs: string; readonly pairs: string; readonly date: string };
export type ProofInput = { readonly face: Face; readonly name: string; readonly text: string; readonly groups: readonly string[]; readonly size: PaperSize; readonly words: ProofWords };

/** Pairs that stand out most, among those people actually write. */
export function strongestPairs(face: Face, count: number): { pair: string; value: number }[] {
  const drawn = [...face.glyphs.values()].filter((glyph) => !glyph.made && /[\p{L}.,'!?-]/u.test(glyph.character)).map((glyph) => glyph.character);
  const found: { pair: string; value: number }[] = [];
  for (const first of drawn) {
    for (const second of drawn) {
      // Small letters are hardly ever followed by capitals.
      if (/\p{Ll}/u.test(first) && /\p{Lu}/u.test(second)) continue;
      if (!/\p{L}/u.test(first + second)) continue;
      const value = kernBetween(face, first, second);
      if (value) found.push({ pair: first + second, value });
    }
  }
  return found.sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || (a.pair < b.pair ? -1 : 1)).slice(0, count);
}

export function proofPages({ face, name, text, groups, size, words }: ProofInput): Page[] {
  const { width, height } = paper[size];
  const edge = 16;
  const room = width - 2 * edge;
  const foot = (painter: Painter, page: number) => {
    painter.line(edge, height - 14, width - edge, height - 14, 0.2, faint);
    painter.words(name, edge, height - 9, 3, ink);
    painter.words(String(page), width - edge, height - 9, 3, ink, "end");
  };
  const usable = (line: string) => [...line].filter((character) => face.glyphs.has(character)).join("");
  // A name in characters that nobody has drawn yet is written by the page instead.
  const title = [...name].every((character) => face.glyphs.has(character)) && name.trim() ? name : "";

  const cover: Page = {
    width,
    height,
    paint(painter) {
      const natural = setLine(face, title, true).width;
      const big = title ? Math.min(46, (room / natural) * 1000) : 14;
      const base = 24 + big * 0.7;
      painter.line(0, base, width, base, 0.25, red);
      painter.line(0, base - (guides.small / 1000) * big, width, base - (guides.small / 1000) * big, 0.15, "#F3AFB3");
      if (title) paintLine(painter, face, title, edge, base, big, blue, true);
      else painter.words(name, edge, base, 10, blue);
      painter.words(words.facts, edge, base + 13, 3.6, ink);
      painter.words(words.date, width - edge, base + 13, 3.6, ink, "end");
      let y = base + 42;
      // As large as fits between the title and the foot.
      const sets = groups.map(usable).filter(Boolean);
      const spaced = sets.map((set) => [...set].join(" "));
      let em = 24;
      const rows = () => spaced.flatMap((set) => [...wrapped(face, set, em, room), ""]);
      while (em > 6 && rows().length * em * 0.98 > height - 18 - y) em -= 0.5;
      for (const line of rows()) {
        paintLine(painter, face, line, edge, y, em);
        y += line ? em * 1.12 : em * 0.42;
      }
      foot(painter, 1);
    },
  };

  const falling: Page = {
    width,
    height,
    paint(painter) {
      painter.words(words.sizes, edge, 20, 3.6, ink);
      let y = 24;
      const line = usable(text.replace(/\s+/g, " ").trim());
      for (const points of [48, 36, 28, 22, 18, 14, 12, 10, 8]) {
        const em = points * point;
        const lines = wrapped(face, line, em, room - 14, true).slice(0, points > 20 ? 2 : 3);
        if (y + lines.length * em * 1.2 > height - 20) break;
        for (const [at, part] of lines.entries()) {
          y += em * (at ? 1.2 : 1.35);
          if (!at) painter.words(`${points} pt`, edge, y, 2.8, blue);
          paintLine(painter, face, part, edge + 14, y, em, ink, true);
        }
        y += 2;
      }
      foot(painter, 2);
    },
  };

  const all = [...face.glyphs.values()].filter((glyph) => glyph.pieces.length).sort((a, b) => (a.character.codePointAt(0) ?? 0) - (b.character.codePointAt(0) ?? 0));
  const pairs = strongestPairs(face, 48);
  const columns = 14;
  const cell = room / columns;
  const tall = 13.4;
  const perPage = Math.floor((height - 46) / tall) * columns;
  const tables: Page[] = [];
  for (let from = 0; from < all.length; from += perPage) {
    tables.push({
      width,
      height,
      paint(painter) {
        painter.words(words.glyphs, edge, 20, 3.6, ink);
        all.slice(from, from + perPage).forEach((glyph, at) => {
          const x = edge + (at % columns) * cell;
          const y = 26 + Math.floor(at / columns) * tall;
          painter.line(x, y + 8.4, x + cell - 1, y + 8.4, 0.12, "#F3AFB3");
          paintLine(painter, face, glyph.character, x + (cell - 1 - glyph.advance * 0.0085) / 2, y + 8.4, 8.5, glyph.made ? blue : ink);
          painter.words((glyph.character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0"), x + (cell - 1) / 2, y + 12.2, 1.9, "#5A5F7D", "middle");
        });
        foot(painter, 3 + from / perPage);
      },
    });
  }
  const kerning: Page = {
    width,
    height,
    paint(painter) {
      painter.words(words.pairs, edge, 20, 3.6, ink);
      const wide = room / 6;
      pairs.forEach(({ pair, value }, at) => {
        const x = edge + (at % 6) * wide;
        const y = 40 + Math.floor(at / 6) * 26;
        paintLine(painter, face, pair, x, y, 15);
        painter.words(String(value), x, y + 7.5, 2.8, blue);
      });
      foot(painter, 3 + tables.length);
    },
  };
  return [cover, falling, ...tables, ...(pairs.length ? [kerning] : [])];
}
