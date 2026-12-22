// What a person has made: the drawn letters, their spacing, the name of the
// font. Written to a file as JSON and read back with every value checked.
import { characters } from "./characters";
import { type Spacing, usualSpacing } from "./face";
import type { PenStyle } from "./field";
import { board, isStroke, type Letter, type Part } from "./letter";
import { traceInk } from "./trace";
import type { Contour } from "./vector";

export type Project = {
  readonly name: string;
  readonly letters: Readonly<Record<string, Letter>>;
  readonly spacing: Spacing;
  /** The character on the drawing board. */
  readonly current: string;
  /** The line of text that is set in the font. */
  readonly text: string;
};

export const longestName = 40;
/** One character that a font can hold and a person can see. */
export function isDrawable(text: string): boolean {
  return [...text].length === 1 && text.normalize("NFC") === text && /^[^\p{C}\p{Z}\p{M}]$/u.test(text);
}

export const limits = { space: [0, 260], word: [60, 900], side: [-300, 600], kern: [-400, 400], vary: [0, 100], width: [8, 260], smooth: [0, 80] } as const;

const tidy = (value: number, digits: number) => Math.round(value * digits) / digits;

export function writeProject(project: Project): string {
  const letters = Object.fromEntries(
    Object.entries(project.letters).filter(([, letter]) => letter.length).map(([character, letter]) => [
      character,
      letter.map((part) => (isStroke(part) ? { ...part, points: part.points.map((value, at) => tidy(value, at % 3 === 2 ? 100 : 10)) } : { shape: part.contours.map((contour) => contour.map((entry) => entry.map((value) => tidy(value, 10)))) })),
    ]),
  );
  return JSON.stringify({ app: "fontlab", version: 2, name: project.name, current: project.current, text: project.text, spacing: project.spacing, letters });
}

export class ProjectError extends Error {}
const wrong = () => new ProjectError("This is not a FontLab project.");

type Unknown = Record<string, unknown>;
const isObject = (value: unknown): value is Unknown => typeof value === "object" && value !== null && !Array.isArray(value);
function numberIn(value: unknown, [least, most]: readonly [number, number]): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < least || value > most) throw wrong();
  return value;
}
/** Far outside the board there is nothing a pen could have reached. */
const reach = [-3000, 4000] as const;

function readPart(value: unknown): Part {
  if (!isObject(value)) throw wrong();
  if (Array.isArray(value.shape)) {
    const contours: Contour[] = value.shape.map((contour) => {
      if (!Array.isArray(contour) || contour.length < 2 || contour.length > 6000) throw wrong();
      return contour.map((entry, at) => {
        if (!Array.isArray(entry) || (entry.length !== 2 && (entry.length !== 6 || !at))) throw wrong();
        return entry.map((number) => numberIn(number, reach));
      });
    });
    if (!contours.length || contours.length > 400) throw wrong();
    return { contours };
  }
  const { pen, points } = value;
  if ((pen !== "mono" && pen !== "brush" && pen !== "marker") || !Array.isArray(points) || !points.length || points.length % 3 || points.length > 60_000) throw wrong();
  return {
    pen: pen satisfies PenStyle,
    width: numberIn(value.width, limits.width),
    angle: numberIn(value.angle, [-180, 180]),
    smooth: numberIn(value.smooth, limits.smooth),
    points: points.map((number, at) => numberIn(number, at % 3 === 2 ? [0, 1] : reach)),
    ...(value.erase === true ? { erase: true } : {}),
  };
}

function readSpacing(value: unknown): Spacing {
  if (value === undefined) return usualSpacing;
  if (!isObject(value) || !isObject(value.sides) || !isObject(value.pairs) || typeof value.even !== "boolean" || typeof value.kerning !== "boolean") throw wrong();
  const sides: Record<string, readonly [number, number]> = {};
  for (const [character, pair] of Object.entries(value.sides)) {
    if (!isDrawable(character) || !Array.isArray(pair) || pair.length !== 2) throw wrong();
    sides[character] = [numberIn(pair[0], limits.side), numberIn(pair[1], limits.side)];
  }
  const pairs: Record<string, number> = {};
  for (const [pair, kern] of Object.entries(value.pairs)) {
    if ([...pair].length !== 2) throw wrong();
    pairs[pair] = numberIn(kern, limits.kern);
  }
  return { even: value.even, space: numberIn(value.space, limits.space), word: numberIn(value.word, limits.word), kerning: value.kerning, sides, pairs, vary: value.vary === undefined ? 0 : numberIn(value.vary, limits.vary) };
}

const readName = (value: unknown): string => {
  if (typeof value !== "string" || [...value].length > longestName || /\p{Cc}/u.test(value)) throw wrong();
  return value;
};

export function readProject(raw: string): Project {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw wrong();
  }
  if (!isObject(value) || !isObject(value.letters)) throw wrong();
  if (value.version === undefined) return readFirst(value, value.letters);
  if (value.version !== 2) throw new ProjectError("This project was made with a newer version of FontLab. Reload the page to get it.");
  const letters: Record<string, Letter> = {};
  for (const [character, parts] of Object.entries(value.letters)) {
    if (!isDrawable(character) || !Array.isArray(parts) || parts.length > 4000) throw wrong();
    if (parts.length) letters[character] = parts.map(readPart);
  }
  const { current, text } = value;
  if (typeof current !== "string" || !isDrawable(current) || typeof text !== "string" || text.length > 4000) throw wrong();
  return { name: readName(value.name), letters, spacing: readSpacing(value.spacing), current, text };
}

// The first version kept each letter as a picture of 96 × 112 dots, nine units each, with the baseline under row 88.
const old = { width: 96, height: 112, baseline: 88, unit: 9 };

function fromDots(dots: string, smooth: boolean): Letter {
  const { width, height, baseline, unit } = old;
  const ink = Float32Array.from(dots, Number);
  if (!smooth) return [{ contours: squareEdges(ink, width, height).map((loop) => loop.map(([x, y]) => [x * unit, (baseline - y) * unit])) }];
  // A light blur turns the steps between dots into slopes that curves can follow.
  const soft = new Float32Array(ink.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height) sum += ink[(y + dy) * width + x + dx] * (2 - Math.abs(dx)) * (2 - Math.abs(dy));
      soft[y * width + x] = sum / 16;
    }
  }
  const contours = traceInk({ width, height, data: soft }, 0.5, { left: 0, top: baseline * unit, size: unit, dust: 200 });
  return contours.length ? [{ contours }] : [];
}

/** The outline of single dots, corner by corner, ink on the left. */
function squareEdges(ink: Float32Array, width: number, height: number): [number, number][][] {
  const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && ink[y * width + x] > 0;
  const next = new Map<number, number[]>();
  const stride = width + 1;
  const link = (ax: number, ay: number, bx: number, by: number) => {
    const from = ay * stride + ax;
    const ends = next.get(from) ?? [];
    ends.push(by * stride + bx);
    next.set(from, ends);
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!filled(x, y)) continue;
      if (!filled(x, y - 1)) link(x + 1, y, x, y);
      if (!filled(x - 1, y)) link(x, y, x, y + 1);
      if (!filled(x, y + 1)) link(x, y + 1, x + 1, y + 1);
      if (!filled(x + 1, y)) link(x + 1, y + 1, x + 1, y);
    }
  }
  const loops: [number, number][][] = [];
  for (const first of next.keys()) {
    while (next.get(first)?.length) {
      const loop: [number, number][] = [];
      let at = first;
      let before = 0;
      do {
        const ends = next.get(at) ?? [];
        // Where two dots only touch at a corner, turn left and keep them apart.
        const left = before === -1 ? stride : before === stride ? 1 : before === 1 ? -stride : -1;
        const to = ends.splice(Math.max(0, ends.indexOf(at + left)), 1)[0];
        if (to - at !== before) loop.push([at % stride, Math.floor(at / stride)]);
        before = to - at;
        at = to;
      } while (at !== first && next.get(at)?.length);
      loops.push(loop);
    }
  }
  return loops;
}

function readFirst(value: Unknown, letters: Unknown): Project {
  const { name, space, smooth, wordSpace = 330, bearings = {}, current } = value;
  const known = new Set(characters);
  if (typeof smooth !== "boolean" || !isObject(bearings)) throw wrong();
  if (current !== undefined && (typeof current !== "string" || !known.has(current))) throw wrong();
  const sides: Record<string, readonly [number, number]> = {};
  for (const [character, pair] of Object.entries(bearings)) {
    if (!known.has(character) || !Array.isArray(pair) || pair.length !== 2) throw wrong();
    sides[character] = [numberIn(pair[0], [0, 24]) * old.unit, numberIn(pair[1], [0, 24]) * old.unit];
  }
  const drawn: Record<string, Letter> = {};
  for (const [character, dots] of Object.entries(letters)) {
    if (!known.has(character) || typeof dots !== "string" || dots.length !== old.width * old.height || /[^01]/.test(dots)) throw wrong();
    const letter = dots.includes("1") ? fromDots(dots, smooth) : [];
    if (letter.length) drawn[character] = letter;
  }
  return {
    name: readName(name),
    letters: drawn,
    spacing: { even: false, space: numberIn(space, [2, 20]) * old.unit, word: numberIn(wordSpace, [90, 900]), kerning: false, sides, pairs: {}, vary: 0 },
    current: typeof current === "string" ? current : (characters.find((character) => drawn[character]) ?? "A"),
    text: "",
  };
}

export const emptyProject = (name: string, text: string, current = "a"): Project => ({ name, letters: {}, spacing: usualSpacing, current, text });
export const hasInk = (project: Project): boolean => Object.values(project.letters).some((letter) => letter.length > 0);

/** Does a point lie on the board? */
export const onBoard = (x: number, y: number): boolean => x >= board.left && x <= board.right && y >= board.bottom && y <= board.top;
