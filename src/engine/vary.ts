// No hand writes a letter twice the same. Every letter gets two more forms that
// differ a little in slant, width, height and curve. In the finished font the
// three take turns (see otf/turns.ts), so double letters do not look stamped.
import { type Outline, shifted } from "./letter";
import { boxOf, type Contour } from "./vector";

/** How many forms there are besides the drawn one. */
export const otherForms = [1, 2] as const;

/** A number between -1 and 1 that only depends on the letter, so that a letter does not jump while it is being drawn. */
const chance = (letter: number, which: number): number => {
  const value = Math.sin(letter * 12.9898 + which * 78.233) * 43758.5453;
  return 2 * (value - Math.floor(value)) - 1;
};

type Bend = {
  place: (x: number, y: number) => [number, number];
  /** How a small step (dx, dy) at x, y looks afterwards. */
  step: (x: number, y: number, dx: number, dy: number) => [number, number];
};

/** What makes one form of a letter different: a lean, another size, and two long waves that change its curves. All of it goes by the middle of the letter, not by its place on the board. */
function bend(letter: number, form: number, much: number, centre: number): Bend {
  // The two forms go opposite ways: when one leans left, is wider or stands higher, the other does not.
  const pick = (which: number) => (form === 1 ? 1 : -1) * Math.sign(chance(letter, which)) * (0.55 + 0.45 * Math.abs(chance(letter, form * 10 + which)));
  const lean = much * 0.14 * pick(1);
  const wide = 1 + much * 0.2 * pick(2);
  const high = 1 + much * 0.1 * pick(3);
  const lift = much * 24 * pick(4);
  const [across, up] = [much * 34, much * 28];
  const [phaseX, phaseY] = [pick(5) * Math.PI, pick(6) * Math.PI];
  const [longX, longY] = [150, 135];
  // Leaning turns around the middle of a small letter, so that its place on the line stays.
  const pivot = 235;
  return {
    place: (x, y) => [centre + (x - centre) * wide + lean * (y - pivot) + across * Math.sin(y / longX + phaseX), y * high + lift + up * Math.sin((x - centre) / longY + phaseY)],
    step: (x, y, dx, dy) => [dx * wide + dy * (lean + (across / longX) * Math.cos(y / longX + phaseX)), dy * high + dx * (up / longY) * Math.cos((x - centre) / longY + phaseY)],
  };
}

/** One curve follows the waves over this many units, a straight line only over so many. */
const reach = { curve: 180, line: 40 } as const;

/** Moves the points, and turns the handles with them. So a smooth curve stays smooth, and a corner a corner. Long pieces are cut and straight ones bent, or the two sides of a stem would part. */
function bent(contour: Contour, { place, step }: Bend): Contour {
  const start = contour[0];
  const out: number[][] = [place(start[0], start[1])];
  let [fromX, fromY] = start;
  const curve = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
    const [startX, startY] = place(fromX, fromY);
    const [endX, endY] = place(x, y);
    const [outX, outY] = step(fromX, fromY, x1 - fromX, y1 - fromY);
    const [inX, inY] = step(x, y, x2 - x, y2 - y);
    out.push([startX + outX, startY + outY, endX + inX, endY + inY, endX, endY]);
    [fromX, fromY] = [x, y];
  };
  // An outline closes with a straight line, which can be a long one too.
  for (const entry of [...contour.slice(1), start]) {
    const [x, y] = entry.slice(-2);
    const straight = Math.hypot(x - fromX, y - fromY);
    if (entry.length === 2 && straight <= reach.line) {
      if (entry !== start) out.push(place(x, y));
      [fromX, fromY] = [x, y];
      continue;
    }
    const third = (from: number, to: number, part: number) => from + ((to - from) * part) / 3;
    let [x1, y1, x2, y2] = entry.length === 6 ? entry : [third(fromX, x, 1), third(fromY, y, 1), third(fromX, x, 2), third(fromY, y, 2)];
    const length = entry.length === 6 ? (straight + Math.hypot(x1 - fromX, y1 - fromY) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x - x2, y - y2)) / 2 : straight;
    for (let left = Math.ceil(length / reach.curve); left > 1; left -= 1) {
      // De Casteljau: the first part of what is left, and the rest of it.
      const mix = (a: number, b: number) => a + (b - a) / left;
      const [ax, ay, bx, by, cx, cy] = [mix(fromX, x1), mix(fromY, y1), mix(x1, x2), mix(y1, y2), mix(x2, x), mix(y2, y)];
      const [dx, dy, ex, ey] = [mix(ax, bx), mix(ay, by), mix(bx, cx), mix(by, cy)];
      curve(ax, ay, dx, dy, mix(dx, ex), mix(dy, ey));
      [x1, y1, x2, y2] = [ex, ey, cx, cy];
    }
    curve(x1, y1, x2, y2, x, y);
  }
  return out;
}

const known = new WeakMap<Outline, Map<string, Outline>>();

/** Another form of a letter. `amount` says how much it differs, in per cent. The same letter always gives the same form. */
export function varied(outline: Outline, character: string, form: number, amount: number): Outline {
  // The waves go by the middle of a letter, so moving it sideways changes nothing.
  if (outline.from && !outline.from.dy) return shifted(varied(outline.from.outline, character, form, amount), outline.from.dx, 0);
  const letter = character.codePointAt(0) ?? 0;
  const key = `${letter} ${form} ${amount}`;
  const forms = known.get(outline) ?? new Map<string, Outline>();
  known.set(outline, forms);
  const kept = forms.get(key);
  if (kept) return kept;
  // While a slider is dragged there is a new amount every moment.
  if (forms.size > 12) forms.clear();
  const { left, right } = outline.box;
  const how = bend(letter, form, amount / 100, (left + right) / 2);
  const contours = outline.contours.map((contour) => bent(contour, how));
  const other = { contours, box: boxOf(contours) ?? outline.box };
  forms.set(key, other);
  return other;
}
