// The paper sheet: where everything stands, in millimetres from the top left
// corner of a frame that fits on A4 and on Letter paper alike.
import { characters } from "../characters";
import { board, guides, type Outline } from "../letter";
import { fitted, linesOf, type Page, type Painter, paper, type PaperSize } from "../paint";

export const frame = { width: 186, height: 255 } as const;
/** Centres of the four corner marks, clockwise from the top left: a ring with a dot. */
export const marks: readonly (readonly [number, number])[] = [[5, 5], [181, 5], [181, 250], [5, 250]];
const mark = { outer: 4.5, ring: 1.6, dot: 1.5 } as const;

/** Black and white squares between the upper marks say which characters are on the sheet. */
export const strip = { left: 25.8, top: 2.6, square: 2.4, columns: 56, rows: 2 } as const;
const version = 1;

const grid = { left: 3, top: 24, columns: 8, width: 22.5, height: 20 } as const;
/** The writing box inside its cell. It shows the same area as the drawing board. */
export const writing = { left: 1.05, top: 2.4, width: 20.4, height: 17.5 } as const;
export const unit = writing.height / (board.top - board.bottom);

export type Cell = { readonly character: string; readonly left: number; readonly top: number };
/** The writing boxes for these characters, in the order of the character set. */
export function cellsOf(chosen: ReadonlySet<string>): Cell[] {
  return characters.filter((character) => chosen.has(character)).map((character, at) => ({
    character,
    left: grid.left + (at % grid.columns) * grid.width + writing.left,
    top: grid.top + Math.floor(at / grid.columns) * grid.height + writing.top,
  }));
}

function check(bits: readonly number[]): number {
  let rest = 0xffff;
  for (const bit of bits) {
    const top = ((rest >> 15) & 1) ^ bit;
    rest = (rest << 1) & 0xffff;
    if (top) rest ^= 0x1021;
  }
  return rest;
}
const bitsOf = (value: number, count: number) => Array.from({ length: count }, (_, at) => (value >> (count - 1 - at)) & 1);

/** Turns over about half of the squares, so that a full sheet does not get one long black bar. */
const mixed = (bits: readonly number[]) => bits.map((bit, at) => bit ^ (((at * at * 7 + at * 3) % 11) & 1));

/** The squares of the strip, row by row: version, one bit for each character, checksum. */
export function encode(chosen: ReadonlySet<string>): number[] {
  const bits = [...bitsOf(version, 4), ...characters.map((character) => (chosen.has(character) ? 1 : 0)), 0, 1, 0, 1, 1];
  return mixed([...bits, ...bitsOf(check(bits), 16)]);
}
/** Which characters the sheet has, or null when the squares make no sense. */
export function decode(squares: readonly number[]): Set<string> | null {
  const bits = mixed(squares);
  const body = bits.slice(0, -16);
  if (bits.length !== strip.columns * strip.rows || check(body) !== bits.slice(-16).reduce((value, bit) => value * 2 + bit, 0)) return null;
  if (body.slice(0, 4).reduce((value, bit) => value * 2 + bit, 0) !== version) return null;
  return new Set(characters.filter((_, at) => body[at + 4]));
}

export type SheetWords = { title: string; how: readonly string[]; foot: string };
/** A title that is drawn, not written. */
export type SheetTitle = { readonly width: number; readonly paint: (painter: Painter, x: number, y: number) => void };

/** What a title may take of the line, and what has to stay free beside it. */
export const longestTitle = 100;
const between = 8;

/** The words beside the title, in three lines at most: smaller where a language needs more room. */
function beside(painter: Painter, words: readonly string[], room: number): { size: number; lines: string[] } {
  for (let size = 3.1; ; size -= 0.1) {
    const lines = words.flatMap((text) => linesOf(text, (line) => painter.width(line, size) <= room));
    if (lines.length <= 3 || size < 2) return { size, lines };
  }
}

const colours = { ink: "#15172B", label: "#1F2BD1", box: "#C3CDF5", guide: "#CBD4F7", base: "#F3AFB3" } as const;

/** The empty sheet, ready to print. `title` draws the title in a hand of its own. */
export function sheetPage(chosen: ReadonlySet<string>, size: PaperSize, words: SheetWords, title?: SheetTitle): Page {
  const { width, height } = paper[size];
  const dx = (width - frame.width) / 2;
  const dy = (height - frame.height) / 2;
  return {
    width,
    height,
    paint(painter) {
      painter.rect(0, 0, width, height, "#FFFFFF");
      for (const [x, y] of marks) {
        painter.circle(x + dx, y + dy, mark.outer - mark.ring / 2, colours.ink, mark.ring);
        painter.circle(x + dx, y + dy, mark.dot, colours.ink);
      }
      encode(chosen).forEach((bit, at) => {
        if (bit) painter.rect(dx + strip.left + (at % strip.columns) * strip.square, dy + strip.top + Math.floor(at / strip.columns) * strip.square, strip.square, strip.square, colours.ink);
      });
      const large = fitted(painter, words.title, 5, longestTitle);
      if (title) title.paint(painter, dx + 3, dy + 17.4);
      else painter.words(words.title, dx + 3, dy + 17.4, large, colours.ink);
      const { size: small, lines } = beside(painter, words.how, frame.width - 6 - between - (title?.width ?? painter.width(words.title, large)));
      lines.forEach((line, at) => {
        painter.words(line, dx + frame.width - 3, dy + 17.6 + (at - (lines.length - 1) / 2) * small * 1.3, small, colours.ink, "end");
      });
      painter.words(words.foot, dx + frame.width / 2, dy + 251, 3, colours.ink, "middle");
      for (const { character, left, top } of cellsOf(chosen)) {
        const x = left + dx;
        const y = top + dy;
        const level = (value: number) => y + (board.top - value) * unit;
        painter.words(character, x, y - 0.6, 2.5, colours.label);
        painter.line(x, level(guides.small), x + writing.width, level(guides.small), 0.15, colours.guide);
        painter.line(x, level(guides.capital), x + writing.width, level(guides.capital), 0.15, colours.guide);
        painter.line(x, level(guides.base), x + writing.width, level(guides.base), 0.25, colours.base);
        painter.line(x, y, x + writing.width, y, 0.15, colours.box);
        painter.line(x, y + writing.height, x + writing.width, y + writing.height, 0.15, colours.box);
        painter.line(x, y, x, y + writing.height, 0.15, colours.box);
        painter.line(x + writing.width, y, x + writing.width, y + writing.height, 0.15, colours.box);
      }
    },
  };
}

/** Where an outline has to stand to fill its box as if somebody had written it there. For the sample. */
export function writeInto(painter: Painter, cell: Cell, outline: Outline, size: PaperSize, colour: string): void {
  const dx = (paper[size].width - frame.width) / 2;
  const dy = (paper[size].height - frame.height) / 2;
  painter.shape(outline, cell.left + dx - board.left * unit, cell.top + dy + board.top * unit, 1000 * unit, colour);
}
