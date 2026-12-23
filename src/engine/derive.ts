// What can be made from the drawn characters: accented letters, quotes,
// dashes, currency signs. So 87 drawings are enough to write in many languages.
import { isStroke, type Letter, mapLetter, type Outline, outlineOf, steady } from "./letter";
import { isAbove, knownMarks, lineOfPen, type Pen, strokesOf, usualPen, written } from "./marks";
import { profileOf, rowCount } from "./spacing";
import { boxOf, type Contour, mapContour } from "./vector";

/** An outline, moved to its place in a glyph. */
export type Piece = { readonly outline: Outline; readonly dx: number; readonly dy: number };
/** `like` names the drawn letter whose width and kerning an accented letter shares. */
export type Made = { readonly pieces: readonly Piece[]; readonly like?: string };

type Letters = Readonly<Record<string, Letter>>;

// Accented letters: everything in these blocks that takes apart into a letter and marks we know.
const blocks = [[0xc0, 0x17f], [0x1a0, 0x1b0], [0x1cd, 0x1dc], [0x218, 0x21b], [0x1ea0, 0x1ef9]] as const;
const accents: [character: string, base: string, marks: string[]][] = [];
for (const [first, last] of blocks) {
  for (let code = first; code <= last; code += 1) {
    const character = String.fromCharCode(code);
    const [base, ...marks] = character.normalize("NFD");
    if (marks.length && marks.every((mark) => knownMarks.has(mark))) accents.push([character, base, marks]);
  }
}

const variants = new WeakMap<Letter, Map<string, Outline | null>>();
/** Something made from one letter, remembered as long as that letter lives. */
function variant(letter: Letter, key: string, make: () => Outline | null): Outline | null {
  let known = variants.get(letter);
  if (!known) {
    known = new Map();
    variants.set(letter, known);
  }
  const found = known.get(key);
  if (found !== undefined) return found;
  if (known.size > 60) known.clear();
  const made = make();
  known.set(key, made);
  return made;
}

const outlineFrom = (contours: readonly Contour[]): Outline | null => {
  const box = boxOf(contours);
  return box ? { contours, box } : null;
};

/** Lines of a capital letter can be this thick and it still looks like one. */
const thickest = 140;

/** Everything the recipes below need to know about a font. Which drawn characters they ask for is noted in `asked`. */
function bench(letters: Letters, weight: number, asked?: Set<string>) {
  const usual = usualPen(letters);
  const pen: Pen = { ...usual, width: Math.max(8, Math.round(usual.width * weight)) };
  const thick = lineOfPen(pen);
  const drawn = (character: string): Letter | null => {
    asked?.add(character);
    return letters[character]?.length ? letters[character] : null;
  };
  const plain = (character: string) => {
    const letter = drawn(character);
    return letter && outlineOf(letter, weight);
  };
  /** The letter in another size. The pen keeps its width, so small signs do not look thin, but a fat pen writes them finer. */
  const sized = (character: string, x: number, y = x) => {
    const letter = drawn(character);
    return letter && variant(letter, `size ${x} ${y} ${weight}`, () => {
      const move = (px: number, py: number): [number, number] => [px * x, py * y];
      const copy = mapLetter(letter, move);
      const most = copy.some(isStroke) ? (y * thickest) / lineOfPen(usual) : weight;
      return outlineOf(copy, steady(copy, Math.min(weight, most), { of: letter, move }));
    });
  };
  /** The outline moved by a rule. `mirrored` when the rule turns it over. */
  const turned = (character: string, key: string, move: (x: number, y: number, box: Outline["box"]) => [number, number], mirrored = false) => {
    const letter = drawn(character);
    const outline = plain(character);
    return letter && outline && variant(letter, `${key} ${weight}`, () => outlineFrom(outline.contours.map((contour) => mapContour(contour, (x, y) => move(x, y, outline.box), mirrored))));
  };
  /** A letter with a few more strokes of the pen, joined into one outline. */
  const crossed = (character: string, sign: "bar" | "slash" | "stem", places: (box: Outline["box"]) => [x: number, y: number, scale: number][]) => {
    const letter = drawn(character);
    const outline = plain(character);
    return letter && outline && variant(letter, `cross ${pen.pen} ${pen.width} ${pen.angle}`, () => {
      // A fat pen crosses a letter with a finer line, or it would cover what is behind.
      const fine = { ...pen, width: Math.max(8, pen.width * Math.min(1, 66 / thick)) };
      const extra = places(outline.box).flatMap(([x, y, scale]) => strokesOf(sign, fine, x, y, scale));
      return outlineOf([{ contours: outline.contours }, ...extra]);
    });
  };
  /** The letter i or j without its dot, and the dot itself. */
  const parted = (character: "i" | "j"): { stem: Outline; dot: Outline | null } | null => {
    const outline = plain(character);
    if (!outline) return null;
    const lowest = outline.contours.map((contour) => boxOf([contour])).reduce<{ bottom: number; top: number }>((low, box) => (box && box.bottom < low.bottom ? box : low), { bottom: 1e9, top: 0 });
    const isDot = (contour: Contour) => (boxOf([contour])?.bottom ?? 0) > lowest.top - 30;
    const letter = letters[character];
    const stem = variant(letter, `stem ${weight}`, () => outlineFrom(outline.contours.filter((contour) => !isDot(contour))));
    const dot = variant(letter, `dot ${weight}`, () => outlineFrom(outline.contours.filter(isDot)));
    return stem && { stem, dot };
  };
  const dot = () => parted("i")?.dot ?? plain(".") ?? written("dot", pen);
  const comma = () => plain(",") ?? written("comma", pen);
  return { pen, thick, drawn, plain, sized, turned, crossed, parted, dot, comma };
}
type Bench = ReturnType<typeof bench>;

type Place = { left?: number; centre?: number; right?: number; bottom?: number; middle?: number; top?: number };
/** Puts an outline somewhere by one of its edges or its middle. */
function put(outline: Outline, { left, centre, right, bottom, middle, top }: Place): Piece {
  const { box } = outline;
  const dx = left !== undefined ? left - box.left : right !== undefined ? right - box.right : centre !== undefined ? centre - (box.left + box.right) / 2 : 0;
  const dy = bottom !== undefined ? bottom - box.bottom : top !== undefined ? top - box.top : middle !== undefined ? middle - (box.bottom + box.top) / 2 : 0;
  return { outline, dx: Math.round(dx), dy: Math.round(dy) };
}
const widthOf = ({ box }: Outline) => box.right - box.left;
const heightOf = ({ box }: Outline) => box.top - box.bottom;
/** How far apart the middles of two outlines stand, one above the other: as usual, or farther when they would touch. */
const over = (a: Outline, b: Outline, usual: number) => Math.max(usual, (heightOf(a) + heightOf(b)) / 2 + 26);
/** The same outline several times in a row. */
const row = (outline: Outline | null, count: number, gap: number, place: Place = {}): Piece[] | null =>
  outline && Array.from({ length: count }, (_, at) => put(outline, { ...place, left: at * (widthOf(outline) + gap) }));
const one = (outline: Outline | null, place: Place = {}): Piece[] | null => outline && [put(outline, { left: 0, ...place })];

type Recipe = (bench: Bench) => Piece[] | null;
const quote = (count: number, open: boolean): Recipe => ({ thick, comma }) => {
  const outline = comma();
  if (!outline) return null;
  if (!open) return row(outline, count, thick * 0.7, { top: 730 });
  const { box } = outline;
  const upturned = turnedOver.get(outline) ?? outlineFrom(outline.contours.map((contour) => mapContour(contour, (x, y) => [box.left + box.right - x, box.bottom + box.top - y])));
  if (upturned) turnedOver.set(outline, upturned);
  return row(upturned, count, thick * 0.7, { top: 730 });
};
const turnedOver = new WeakMap<Outline, Outline>();
const angles = (character: "<" | ">", count: number): Recipe => ({ sized, thick }) => row(sized(character, 0.5, 0.62), count, thick * 0.5, { middle: 235 });
const dash = (stretch: number): Recipe => ({ sized }) => one(sized("-", stretch, 1));
const small = (character: string, size = 0.54): Recipe => ({ sized }) => one(sized(character, size), { top: 700 });
const fraction = (upper: string, lower: string): Recipe => ({ sized, plain, thick }) => {
  const [a, line, b] = [sized(upper, 0.5), plain("/"), sized(lower, 0.5)];
  if (!a || !line || !b) return null;
  const slash = widthOf(line) * 0.8;
  return [put(a, { left: 0, top: 700 }), put(line, { left: widthOf(a) - slash * 0.42 + thick * 0.2, middle: 330 }), put(b, { left: widthOf(a) + slash * 0.72 + thick * 0.4, bottom: -8 })];
};
/** Two letters that share a line. */
const joined = (first: string, second: string, shared = 0.9): Recipe => ({ plain, thick }) => {
  const [a, b] = [plain(first), plain(second)];
  return a && b && [put(a, { left: 0 }), put(b, { left: widthOf(a) - thick * shared })];
};
const upside = (character: string): Recipe => ({ turned }) => one(turned(character, "upside", (x, y, box) => [box.left + box.right - x, box.bottom + 470 - y]));
const inRing = (character: string): Recipe => ({ sized, thick }) => {
  const [ring, inside] = [sized("O", 1.28, 1.02), sized(character, 0.42)];
  return ring && inside && [put(ring, { left: 0, middle: 340 }), put(inside, { centre: widthOf(ring) / 2 - thick * 0.05, middle: 345 })];
};

const recipes: Record<string, Recipe> = {
  '"': ({ plain, thick }) => row(plain("'"), 2, thick * 0.8),
  "`": ({ pen }) => one(written("\u0300", pen), { top: 740 }),
  "\u00B4": ({ pen }) => one(written("\u0301", pen), { top: 740 }),
  "\\": ({ turned }) => one(turned("/", "over", (x, y, box) => [box.left + box.right - x, y], true)),
  "|": ({ pen }) => one(written("|", pen)),
  "^": ({ pen }) => one(written("^", pen)),
  "{": ({ pen }) => one(written("{", pen)),
  "}": ({ pen }) => one(written("}", pen)),
  "\u00DF": ({ pen }) => one(written("\u00DF", pen)),
  "\u00A3": ({ pen }) => one(written("\u00A3", pen)),
  "\u00A7": ({ pen }) => one(written("\u00A7", pen)),
  "\u2018": quote(1, true),
  "\u2019": quote(1, false),
  "\u201A": ({ comma }) => one(comma()),
  "\u201C": quote(2, true),
  "\u201D": quote(2, false),
  "\u201E": ({ comma, thick }) => row(comma(), 2, thick * 0.7),
  "\u2039": angles("<", 1),
  "\u203A": angles(">", 1),
  "\u00AB": angles("<", 2),
  "\u00BB": angles(">", 2),
  "\u00AD": dash(1),
  "\u2010": dash(1),
  "\u2011": dash(1),
  "\u2013": dash(1.7),
  "\u2014": dash(3),
  "\u2212": dash(1.35),
  "\u2026": ({ plain, thick }) => row(plain("."), 3, thick * 1.4),
  "\u00B7": ({ plain }) => one(plain("."), { middle: 240 }),
  "\u2022": ({ dot }) => {
    const outline = dot();
    return outline && [{ outline: { contours: outline.contours.map((contour) => mapContour(contour, (x, y) => [x * 1.7, y * 1.7])), box: { left: outline.box.left * 1.7, bottom: outline.box.bottom * 1.7, right: outline.box.right * 1.7, top: outline.box.top * 1.7 } }, dx: 0, dy: Math.round(240 - ((outline.box.bottom + outline.box.top) / 2) * 1.7) }];
  },
  "\u00A1": upside("!"),
  "\u00BF": upside("?"),
  "\u00D7": ({ turned }) => one(turned("+", "aslant", (x, y, box) => {
    const [cx, cy] = [(box.left + box.right) / 2, (box.bottom + box.top) / 2];
    return [cx + (x - cx - (y - cy)) * 0.6, cy + (x - cx + y - cy) * 0.6];
  })),
  "\u00F7": ({ sized, dot }) => {
    const line = sized("-", 1.35, 1);
    const point = line && dot();
    if (!line || !point) return null;
    const apart = over(line, point, 150);
    return [put(line, { left: 0, middle: 240 }), put(point, { centre: widthOf(line) / 2, middle: 240 + apart }), put(point, { centre: widthOf(line) / 2, middle: 240 - apart })];
  },
  "\u00B1": ({ plain, sized }) => {
    const [plus, line] = [plain("+"), sized("-", 1.35, 1)];
    return plus && line && [put(plus, { left: 0, middle: 290 }), put(line, { centre: widthOf(plus) / 2, middle: 290 - over(plus, line, 250) })];
  },
  "\u00B0": ({ sized }) => one(sized("o", 0.46), { top: 700 }),
  "\u00AA": small("a", 0.62),
  "\u00BA": small("o", 0.62),
  "\u00B9": small("1"),
  "\u00B2": small("2"),
  "\u00B3": small("3"),
  "\u00BC": fraction("1", "4"),
  "\u00BD": fraction("1", "2"),
  "\u00BE": fraction("3", "4"),
  "\u20AC": ({ crossed }) => one(crossed("C", "bar", (box) => [[box.left + (box.right - box.left) * 0.32, box.bottom + (box.top - box.bottom) * 0.58, 1.25], [box.left + (box.right - box.left) * 0.3, box.bottom + (box.top - box.bottom) * 0.42, 1.2]])),
  "\u00A2": ({ crossed }) => one(crossed("c", "stem", (box) => [[(box.left + box.right) / 2, (box.bottom + box.top) / 2, 1]])),
  "\u00A5": ({ crossed }) => one(crossed("Y", "bar", (box) => [[(box.left + box.right) / 2, box.bottom + (box.top - box.bottom) * 0.4, 1.2], [(box.left + box.right) / 2, box.bottom + (box.top - box.bottom) * 0.24, 1.2]])),
  "\u00A9": inRing("C"),
  "\u00AE": inRing("R"),
  "\u2122": ({ sized, thick }) => {
    const [t, m] = [sized("T", 0.46), sized("M", 0.46)];
    return t && m && [put(t, { left: 0, top: 700 }), put(m, { left: widthOf(t) + thick * 0.4, top: 700 })];
  },
  "\u00E6": joined("a", "e"),
  "\u0153": joined("o", "e"),
  "\u00C6": joined("A", "E", 0.6),
  "\u0152": joined("O", "E"),
  "\u00F8": ({ crossed }) => one(crossed("o", "slash", (box) => [[(box.left + box.right) / 2, (box.bottom + box.top) / 2, 1.25]])),
  "\u00D8": ({ crossed }) => one(crossed("O", "slash", (box) => [[(box.left + box.right) / 2, (box.bottom + box.top) / 2, 1.75]])),
  "\u0111": ({ crossed }) => one(crossed("d", "bar", (box) => [[box.right - 90, box.top - 130, 1]])),
  "\u0110": ({ crossed }) => one(crossed("D", "bar", (box) => [[box.left + 50, (box.bottom + box.top) / 2, 1]])),
  "\u0142": ({ crossed }) => one(crossed("l", "slash", (box) => [[(box.left + box.right) / 2 - 10, (box.bottom + box.top) / 2 + 20, 0.62]])),
  "\u0141": ({ crossed }) => one(crossed("L", "slash", (box) => [[box.left + 60, (box.bottom + box.top) / 2 + 20, 0.72]])),
  "\u0131": ({ parted }) => {
    const parts = parted("i");
    return parts && one(parts.stem);
  },
};

/** The middle of a letter near its top or its bottom, where a mark belongs. */
function middleAt(outline: Outline, top: boolean): number {
  const { left, right, first, last } = profileOf(outline);
  const some = Math.max(1, Math.round((last - first) * 0.3));
  let from = Number.POSITIVE_INFINITY;
  let to = Number.NEGATIVE_INFINITY;
  for (let at = top ? last - some : first; at <= (top ? last : first + some) && at < rowCount; at += 1) {
    from = Math.min(from, outline.box.left + left[at]);
    to = Math.max(to, outline.box.right - right[at]);
  }
  return from <= to ? (from + to) / 2 : (outline.box.left + outline.box.right) / 2;
}

function accent(kit: Bench, base: string, marks: readonly string[]): Made | null {
  const parts = base === "i" || base === "j" ? kit.parted(base) : null;
  const outline = parts && marks.some(isAbove) ? parts.stem : kit.plain(base);
  if (!outline) return null;
  const pieces: Piece[] = [{ outline, dx: 0, dy: 0 }];
  const { box } = outline;
  const tall = box.top > 600;
  const gap = tall ? 26 : 44;
  let top = box.top + gap;
  const middle = middleAt(outline, true);
  for (const mark of marks) {
    // In Czech and Slovak a tall letter gets a small stroke at its side, and in Latvian a comma sits below.
    if (mark === "\u030C" && "dtlL".includes(base)) {
      const stroke = kit.plain("'") ?? written("comma", kit.pen);
      if (!stroke) return null;
      pieces.push(put(stroke, { left: box.right + (base === "L" ? -120 : 14), top: Math.max(box.top, 700) + 10 }));
      return { pieces };
    }
    const latvian = mark === "\u0327" && "gklnrGKLNR".includes(base);
    if (mark === "\u0326" || latvian) {
      const comma = kit.comma();
      if (!comma) return null;
      if (base === "g") pieces.push(put(comma, { centre: middle + 20, bottom: top }));
      else pieces.push(put(comma, { centre: middleAt(outline, false), top: box.bottom - 40 }));
    } else if (mark === "\u0323") {
      const dot = kit.dot();
      if (!dot) return null;
      pieces.push(put(dot, { centre: middleAt(outline, false), top: box.bottom - 50 }));
    } else if (mark === "\u0307" || mark === "\u0308") {
      const dot = kit.dot();
      if (!dot) return null;
      const apart = mark === "\u0307" ? 0 : widthOf(dot) / 2 + Math.max(24, kit.thick * 0.45);
      pieces.push(put(dot, { centre: middle - apart, bottom: top }));
      if (apart) pieces.push(put(dot, { centre: middle + apart, bottom: top }));
      top += dot.box.top - dot.box.bottom + 24;
    } else {
      const outlineOfMark = written(mark === "\u031B" ? "horn" : mark, kit.pen);
      if (!outlineOfMark) return null;
      if (mark === "\u031B") pieces.push({ outline: outlineOfMark, dx: Math.round(box.right - 34), dy: Math.round(box.top - 30) });
      else if (isAbove(mark)) {
        pieces.push({ outline: outlineOfMark, dx: Math.round(middle), dy: Math.round(top - outlineOfMark.box.bottom) });
        top += outlineOfMark.box.top - outlineOfMark.box.bottom + 24;
      } else pieces.push({ outline: outlineOfMark, dx: Math.round(middleAt(outline, false)), dy: Math.round(box.bottom) });
    }
  }
  return { pieces, like: base };
}

/** Can this character be made, once the letters behind it are drawn? */
export const canMake = (character: string): boolean => character in recipes || accents.some(([made]) => made === character);

/**
 * What somebody has to draw to get a character: A for Ä, a and e for æ. Nothing for what the pen writes
 * by itself, such as quotes, and the character itself where there is no other way.
 */
export function sourcesOf(character: string): readonly string[] {
  const accented = accents.find(([made]) => made === character);
  if (accented) return [accented[1]];
  const recipe = recipes[character];
  if (!recipe) return [character];
  // On an empty bench a recipe asks for what it needs, and fails.
  const asked = new Set<string>();
  return recipe(bench({}, 1, asked)) ? [] : [...asked];
}

/** Makes one character after the other. Characters that somebody drew are left out. */
export function* derived(letters: Letters, weight = 1): Generator<readonly [character: string, made: Made]> {
  const kit = bench(letters, weight);
  for (const [character, recipe] of Object.entries(recipes)) {
    if (kit.drawn(character)) continue;
    const pieces = recipe(kit);
    if (pieces?.length) yield [character, { pieces }];
  }
  for (const [character, base, marks] of accents) {
    if (kit.drawn(character) || !kit.drawn(base)) continue;
    const made = accent(kit, base, marks);
    if (made) yield [character, made];
  }
}
