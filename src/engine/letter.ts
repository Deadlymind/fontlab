// A letter is what was done to draw it, in order: strokes of a pen, strokes of
// an eraser, and shapes traced from a picture. Its outline follows from that,
// so the pen can still be changed after the drawing.
import { edges, withoutDust } from "./edge";
import { emptyField, type Field, fillContours, markerTip, type PenStyle, reachOf, step, sweep, tapOf } from "./field";
import { fitLoops } from "./fit";
import { centreLine } from "./stroke";
import { type Box, boxOf, boxOfLoops, type Contour, doubleArea, flatten, type Loop, mapContour, nothing, perimeter } from "./vector";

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
export type Outline = {
  readonly contours: readonly Contour[];
  readonly box: Box;
  /** The same shape before it was moved. What only depends on the shape is known from there. */
  readonly from?: { readonly outline: Outline; readonly dx: number; readonly dy: number };
};

/** The outline at another place. */
export function shifted(outline: Outline, dx: number, dy: number): Outline {
  const first = outline.from ?? { outline, dx: 0, dy: 0 };
  const from = { outline: first.outline, dx: first.dx + dx, dy: first.dy + dy };
  const { contours, box } = from.outline;
  return {
    contours: contours.map((contour) => mapContour(contour, (x, y) => [x + from.dx, y + from.dy])),
    box: { left: box.left + from.dx, bottom: box.bottom + from.dy, right: box.right + from.dx, top: box.top + from.dy },
    from,
  };
}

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

const asDrawn = (y: number) => y;
/** A fatter pen reaches further up and down: this draws the middle lines in by as much. */
function liftOf(letter: Letter, weight: number): (y: number) => number {
  if (weight === 1) return asDrawn;
  const inked = letter.filter((part) => !isStroke(part) || !part.erase);
  const lines = join(inked.map((part) => (isStroke(part) ? boxOfLine(lineOf(part), 0) : boxOf(part.contours))));
  if (!lines) return asDrawn;
  const extra = Math.max(...inked.map((part) => (isStroke(part) ? halfHeight(part) : thicknessOf(part.contours) / 2) * (weight - 1)));
  const height = lines.top - lines.bottom;
  if (height <= Math.abs(extra) * 4) return asDrawn;
  const scale = (height - 2 * extra) / height;
  return (y) => lines.bottom + extra + (y - lines.bottom) * scale;
}

/** What a traced shape has least of: its smallest spot of ink, made fatter or thinner. */
function spotOf(contours: readonly Contour[], grow: number): number {
  const areas = contours.map((contour) => doubleArea(flatten(contour)) / 2).filter((area) => area > 0);
  const radius = Math.sqrt(Math.min(...areas) / Math.PI) + grow;
  return areas.length && radius > 0 ? Math.PI * radius * radius : 0;
}

/**
 * The ink of a letter as a field. `weight` makes every line thinner or fatter while the letter keeps its height.
 * `room` is how far around the ink the distances have to be right.
 */
export function fieldOf(letter: Letter, weight = 1, room = 0): Field | null {
  const lift = liftOf(letter, weight);
  const sized = letter.map((part) => {
    if (!isStroke(part)) return { grow: (thicknessOf(part.contours) / 2) * (weight - 1), contours: lift === asDrawn ? part.contours : part.contours.map((contour) => mapContour(contour, (x, y) => [x, lift(y)])) };
    const line = lineOf(part);
    return { line: lift === asDrawn ? line : line.map((value, at) => (at % 3 === 1 ? lift(value) : value)), nib: { pen: part.pen, width: Math.max(8, part.width * (part.erase ? 1 : weight)), angle: part.angle }, erase: part.erase };
  });
  const area = join(sized.map((part) => (part.line ? (part.erase ? null : boxOfLine(part.line, reachOf(part.nib))) : grown(boxOf(part.contours), part.grow))));
  if (!area) return null;
  const field = emptyField(area, room);
  // Whatever a pen of this letter leaves is ink, even a single tap of the finest one. Crumbs that an eraser leaves are smaller.
  field.dust = Math.min(field.dust, ...sized.map((part) => (part.line ? (part.erase ? field.dust : tapOf(part.line, part.nib) / 2) : spotOf(part.contours, part.grow) / 2)));
  for (const part of sized) {
    if (part.line) sweep(field, part.line, part.nib, part.erase);
    else fillContours(field, part.contours, part.grow);
  }
  return field;
}

const grown = (box: Box | null, by: number): Box | null => (box ? { left: box.left - by, bottom: box.bottom - by, right: box.right + by, top: box.top + by } : null);

export const loopsOf = (field: Field, level = 0): Loop[] => withoutDust(edges(field, step, level), field.dust);

/** White that covers this many square units is an opening, such as the eye of an e. Less can be an accident of the pen. */
const opening = 1000;
/** Half of the white, in units, that should stay between two pieces and inside an opening. The first that the drawn letter has itself. */
const clear = [12, 7, 3, 0] as const;

const piecesIn = (field: Field | null, level = 0) => (field ? loopsOf(field, level).filter((loop) => doubleArea(loop) > 0).length : 0);

/** For every node, how many steps of the grid the ink is away, roughly. */
function depthsOf({ cols, rows, data }: Field): Float32Array {
  const depths = Float32Array.from(data, (distance) => (distance < 0 ? 0 : cols + rows));
  const nearer = (at: number, other: number, cost: number) => {
    if (depths[other] + cost < depths[at]) depths[at] = depths[other] + cost;
  };
  // Once down the page and once up again: every node learns from the neighbours that were visited before it.
  for (const way of [1, -1]) {
    for (let count = 0, at = way > 0 ? 0 : cols * rows - 1; count < cols * rows; count += 1, at += way) {
      const col = at % cols;
      const row = (at - col) / cols;
      const above = way > 0 ? row > 0 : row < rows - 1;
      if (way > 0 ? col > 0 : col < cols - 1) nearer(at, at - way, 1);
      if (!above) continue;
      nearer(at, at - way * cols, 1);
      if (col > 0) nearer(at, at - way * cols - 1, Math.SQRT2);
      if (col < cols - 1) nearer(at, at - way * cols + 1, Math.SQRT2);
    }
  }
  return depths;
}

/** The place in every opening that is farthest from the ink. */
function eyesOf(field: Field | null): [x: number, y: number][] {
  const loops = field ? loopsOf(field).filter((loop) => doubleArea(loop) / 2 <= -opening) : [];
  if (!field || !loops.length) return [];
  const { left, bottom, cols } = field;
  const depths = depthsOf(field);
  return loops.map((loop) => {
    const box = boxOfLoops([loop]) ?? nothing;
    let deepest = 0;
    let eye: [number, number] = [(box.left + box.right) / 2, (box.bottom + box.top) / 2];
    for (let row = Math.floor((box.bottom - bottom) / step); row <= (box.top - bottom) / step; row += 1) {
      for (let col = Math.floor((box.left - left) / step); col <= (box.right - left) / step; col += 1) {
        const depth = depths[row * cols + col];
        if (depth <= deepest || !within([loop], left + col * step, bottom + row * step)) continue;
        deepest = depth;
        eye = [left + col * step, bottom + row * step];
      }
    }
    return eye;
  });
}

/** How far the ink is from a place, give or take one step of the grid. */
function awayFrom({ left, bottom, cols, rows, data }: Field, x: number, y: number): number {
  const [col, row] = [Math.round((x - left) / step), Math.round((y - bottom) / step)];
  let most = Number.NEGATIVE_INFINITY;
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (col + dx >= 0 && col + dx < cols && row + dy >= 0 && row + dy < rows) most = Math.max(most, data[(row + dy) * cols + col + dx]);
  return most;
}

/**
 * Fatter lines close the eye of an e and glue the two strokes of a = together, and a small copy of a letter fills up
 * in the same way. Thinner lines of a traced letter break where they were thin before. This finds the weight nearest to
 * the wanted one at which a letter keeps the pieces and openings that it was drawn with. `copy` says how a place in the
 * drawn letter moved when the letter is a small copy of it.
 */
export function steady(letter: Letter, weight: number, copy?: { readonly of: Letter; readonly move: (x: number, y: number) => [number, number] }): number {
  if (weight === 1 && !copy) return weight;
  const drawn = fieldOf(copy?.of ?? letter);
  const pieces = piecesIn(drawn);
  if (weight < 1 && !copy) {
    if (letter.every(isStroke)) return weight;
    const whole = (at: number) => piecesIn(fieldOf(letter, at)) === pieces;
    return whole(weight) ? weight : nearest(weight, 1, whole);
  }
  const eyes = eyesOf(drawn).map(([x, y]) => (copy ? copy.move(x, y) : [x, y]));
  const open = (at: number, half: number) => {
    const field = fieldOf(letter, at, clear[0]);
    const lift = liftOf(letter, at);
    return field !== null && piecesIn(field, half) >= pieces && eyes.every(([x, y]) => awayFrom(field, x, lift(y)) > half);
  };
  if (open(weight, clear[0])) return weight;
  const least = copy ? weight * 0.45 : 1;
  const half = clear.find((one) => open(least, one));
  return half === undefined ? least : nearest(weight, least, (at) => open(at, half));
}

/** The number nearest to `from` that still passes, on the way to `to`, which does. */
function nearest(from: number, to: number, passes: (at: number) => boolean): number {
  let [bad, good] = [from, to];
  for (let round = 0; round < 5; round += 1) {
    const middle = (bad + good) / 2;
    if (passes(middle)) good = middle;
    else bad = middle;
  }
  return good;
}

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
    const field = fieldOf(letter, steady(letter, weight));
    contours = field ? fitLoops(loopsOf(field)) : [];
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
  if ((dx < 0 && box.left + dx < board.left) || (dx > 0 && box.right + dx > board.right) || (dy < 0 && box.bottom + dy < board.bottom) || (dy > 0 && box.top + dy > board.top)) return letter;
  const moved = mapLetter(letter, (x, y) => [x + dx, y + dy], undefined, only);
  // A whole letter takes its outline along, so that nothing has to be drawn anew while it moves.
  const outline = (only && only.size < letter.length) || !Number.isInteger(dx) || !Number.isInteger(dy) ? null : outlineOf(letter);
  if (outline) known.set(moved, new Map([[1, shifted(outline, dx, dy)]]));
  return moved;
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
    } else if (within(part.contours.map((contour) => flatten(contour)), x, y)) return index;
  }
  return -1;
}

export function within(loops: readonly Loop[], x: number, y: number): boolean {
  let winding = 0;
  for (const loop of loops) {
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
