// A letter is what was done to draw it, in order: strokes of a pen, strokes of
// an eraser, and shapes traced from a picture. Its outline follows from that,
// so the pen can still be changed after the drawing.
import { edges, withoutDust } from "./edge";
import { emptyField, type Field, fillContours, markerTip, type PenStyle, reachOf, step, sweep } from "./field";
import { fitLoop } from "./fit";
import { centreLine } from "./stroke";
import { type Box, boxOf, type Contour, doubleArea, flatten, type Loop, mapContour, perimeter } from "./vector";

export type Stroke = {
  readonly pen: PenStyle;
  /** Width of the line in font units. */
  readonly width: number;
  /** Angle of the marker's edge, in degrees from the baseline. */
  readonly angle: number;
  /** How much wobble to take out, in font units. */
  readonly smooth: number;
  /** x, y and pressure (0 to 1) of every point, as the hand made them. */
  readonly points: readonly number[];
  /** Takes ink away instead of laying it. */
  readonly erase?: boolean;
};
export type Shape = { readonly contours: readonly Contour[] };
export type Part = Stroke | Shape;
export type Letter = readonly Part[];
export type Outline = { readonly contours: readonly Contour[]; readonly box: Box };

export const isStroke = (part: Part): part is Stroke => "points" in part;

/** What the drawing board shows, in font units. Ink stays inside. */
export const board: Box = { left: -200, bottom: -300, right: 1200, top: 900 };
/** Where the middle of a letter usually stands. */
export const middle = 500;

/** Heights of the guide lines. */
export const guides = { ascender: 760, capital: 700, small: 470, base: 0, descender: -230 } as const;

const cleaned = new WeakMap<Stroke, number[]>();
/** The cleaned middle line of a stroke. */
export function lineOf(stroke: Stroke): number[] {
  let line = cleaned.get(stroke);
  if (!line) {
    line = stroke.points.length >= 3 ? centreLine(stroke.points, stroke.smooth) : [];
    cleaned.set(stroke, line);
  }
  return line;
}

function join(boxes: readonly (Box | null)[]): Box | null {
  let all: Box | null = null;
  for (const box of boxes) {
    if (!box) continue;
    all = all ? { left: Math.min(all.left, box.left), bottom: Math.min(all.bottom, box.bottom), right: Math.max(all.right, box.right), top: Math.max(all.top, box.top) } : box;
  }
  return all;
}

function boxOfLine(line: readonly number[], reach: number): Box | null {
  if (!line.length) return null;
  const box = { left: line[0], right: line[0], bottom: line[1], top: line[1] };
  for (let at = 3; at < line.length; at += 3) {
    box.left = Math.min(box.left, line[at]);
    box.right = Math.max(box.right, line[at]);
    box.bottom = Math.min(box.bottom, line[at + 1]);
    box.top = Math.max(box.top, line[at + 1]);
  }
  return { left: box.left - reach, right: box.right + reach, bottom: box.bottom - reach, top: box.top + reach };
}

/** Half the height that the pen itself adds above and below its middle line. */
function halfHeight({ pen, width, angle }: Stroke): number {
  if (pen !== "marker") return width / 2;
  const tip = markerTip(width);
  return Math.abs(Math.sin((angle * Math.PI) / 180)) * tip.long + tip.thick;
}

/** How thick the lines of a traced shape are, roughly: its area spread along half its edge. */
export function thicknessOf(contours: readonly Contour[]): number {
  let area = 0;
  let edge = 0;
  for (const contour of contours) {
    const loop = flatten(contour);
    area += doubleArea(loop) / 2;
    edge += perimeter(loop);
  }
  return edge ? Math.max(0, (2 * area) / edge) : 0;
}

/** The ink of a letter as a field. `weight` makes every line thinner or fatter while the letter keeps its height. */
export function fieldOf(letter: Letter, weight = 1): Field | null {
  const inked = letter.filter((part) => !isStroke(part) || !part.erase);
  const lines = join(inked.map((part) => (isStroke(part) ? boxOfLine(lineOf(part), 0) : boxOf(part.contours))));
  if (!lines) return null;

  // A fatter pen reaches further up and down: draw the middle line in by as much.
  const extra = weight === 1 ? 0 : Math.max(...inked.map((part) => (isStroke(part) ? halfHeight(part) : thicknessOf(part.contours) / 2) * (weight - 1)));
  const height = lines.top - lines.bottom;
  const scale = height > Math.abs(extra) * 4 ? (height - 2 * extra) / height : 1;
  const lift = (y: number) => (scale === 1 ? y : lines.bottom + extra + (y - lines.bottom) * scale);

  const sized = letter.map((part) => {
    if (!isStroke(part)) return { grow: (thicknessOf(part.contours) / 2) * (weight - 1), contours: weight === 1 ? part.contours : part.contours.map((contour) => mapContour(contour, (x, y) => [x, lift(y)])) };
    const line = lineOf(part);
    return { line: scale === 1 ? line : line.map((value, at) => (at % 3 === 1 ? lift(value) : value)), nib: { pen: part.pen, width: Math.max(8, part.width * (part.erase ? 1 : weight)), angle: part.angle }, erase: part.erase };
  });
  const area = join(sized.map((part) => (part.line ? (part.erase ? null : boxOfLine(part.line, reachOf(part.nib))) : grown(boxOf(part.contours), part.grow))));
  if (!area) return null;
  const field = emptyField(area);
  for (const part of sized) {
    if (part.line) sweep(field, part.line, part.nib, part.erase);
    else fillContours(field, part.contours, part.grow);
  }
  return field;
}

const grown = (box: Box | null, by: number): Box | null => (box ? { left: box.left - by, bottom: box.bottom - by, right: box.right + by, top: box.top + by } : null);

export const loopsOf = (field: Field): Loop[] => withoutDust(edges(field, step));

const known = new WeakMap<Letter, Map<number, Outline | null>>();

/** The outline of a letter, or null when nothing is drawn. Remembered for as long as the letter lives. */
export function outlineOf(letter: Letter, weight = 1): Outline | null {
  let kept = known.get(letter);
  if (!kept) {
    kept = new Map();
    known.set(letter, kept);
  }
  const found = kept.get(weight);
  if (found !== undefined) return found;
  const outline = build(letter, weight);
  // A slider that runs through every weight should not fill the memory.
  if (kept.size > 6) kept.clear();
  kept.set(weight, outline);
  return outline;
}

function build(letter: Letter, weight: number): Outline | null {
  let contours: readonly Contour[];
  const only = letter[0];
  if (letter.length === 1 && !isStroke(only) && weight === 1) contours = only.contours;
  else {
    const field = fieldOf(letter, weight);
    contours = field ? loopsOf(field).map((loop) => fitLoop(loop)).filter((contour) => contour.length > 2) : [];
  }
  const box = boxOf(contours);
  return box ? { contours, box } : null;
}

/** The polygons of a letter with one more stroke, for the moment while it is being drawn. */
export function live(letter: Letter, stroke: Stroke): Loop[] {
  if (!stroke.erase) {
    const field = fieldOf([stroke]);
    return field ? loopsOf(field) : [];
  }
  const field = fieldOf(letter);
  if (!field) return [];
  sweep(field, lineOf(stroke), stroke, true);
  return loopsOf(field);
}

// Changes

export function mapLetter(letter: Letter, move: (x: number, y: number) => [number, number], mirror?: "x" | "y", only?: ReadonlySet<number>): Letter {
  return letter.map((part, index) => {
    if (only && !only.has(index)) return part;
    if (!isStroke(part)) return { contours: part.contours.map((contour) => mapContour(contour, move, mirror !== undefined)) };
    const points: number[] = [];
    for (let at = 0; at < part.points.length; at += 3) points.push(...move(part.points[at], part.points[at + 1]), part.points[at + 2]);
    return { ...part, points, angle: mirror ? turned(mirror === "x" ? 180 - part.angle : -part.angle) : part.angle };
  });
}
/** An edge looks the same after half a turn. */
const turned = (angle: number) => (((angle + 90) % 180) + 180) % 180 - 90;

/** Moves a letter, or some of its parts. Returns the same letter when ink would leave the board. */
export function moveLetter(letter: Letter, dx: number, dy: number, only?: ReadonlySet<number>): Letter {
  const box = inkBox(only ? letter.filter((_, index) => only.has(index)) : letter);
  if (!box || (!dx && !dy)) return letter;
  const out = (dx < 0 && box.left + dx < board.left) || (dx > 0 && box.right + dx > board.right) || (dy < 0 && box.bottom + dy < board.bottom) || (dy > 0 && box.top + dy > board.top);
  return out ? letter : mapLetter(letter, (x, y) => [x + dx, y + dy], undefined, only);
}

/** Turns a letter over around its own middle. */
export function flipLetter(letter: Letter, axis: "x" | "y"): Letter {
  const box = inkBox(letter);
  if (!box) return letter;
  return mapLetter(letter, axis === "x" ? (x, y) => [box.left + box.right - x, y] : (x, y) => [x, box.bottom + box.top - y], axis);
}

const inkBox = (letter: Letter): Box | null => outlineOf(letter)?.box ?? null;

/** Gives every pen stroke another pen. Erased places and traced shapes stay as they are. */
export function reink(letter: Letter, pen: Partial<Pick<Stroke, "pen" | "width" | "angle" | "smooth">>): Letter {
  if (!letter.some((part) => isStroke(part) && !part.erase)) return letter;
  return letter.map((part) => (isStroke(part) && !part.erase ? { ...part, ...pen } : part));
}

/** The topmost part at a place, for picking it up. */
export function partAt(letter: Letter, x: number, y: number, slack = 14): number {
  for (let index = letter.length - 1; index >= 0; index -= 1) {
    const part = letter[index];
    if (isStroke(part)) {
      const line = lineOf(part);
      const reach = part.erase ? slack : part.width / 2 + slack;
      for (let at = 0; at < line.length; at += 3) if (Math.hypot(line[at] - x, line[at + 1] - y) <= reach) return index;
    } else if (inside(part.contours, x, y)) return index;
  }
  return -1;
}

function inside(contours: readonly Contour[], x: number, y: number): boolean {
  let winding = 0;
  for (const contour of contours) {
    const loop = flatten(contour);
    for (let at = 0, before = loop.length - 2; at < loop.length; before = at, at += 2) {
      const ay = loop[before + 1];
      const by = loop[at + 1];
      if ((ay <= y) === (by <= y)) continue;
      const cut = loop[before] + ((y - ay) / (by - ay)) * (loop[at] - loop[before]);
      if (cut > x) winding += by > ay ? 1 : -1;
    }
  }
  return winding !== 0;
}
