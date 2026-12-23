// Accents and a few signs that nobody draws by hand here. They are written
// with the pen of the font, so they match whatever has been drawn.
import { isStroke, type Letter, type Outline, outlineOf, type Stroke, thicknessOf } from "./letter";
import { markerTip } from "./field";
import { writeWays } from "./write";

export type Pen = Pick<Stroke, "pen" | "width" | "angle" | "smooth">;

/** The pen that wrote most of a font. For traced letters, a round one as thick as their lines. */
export function usualPen(letters: Readonly<Record<string, Letter>>): Pen {
  const strokes: Stroke[] = [];
  const shapes: number[] = [];
  for (const letter of Object.values(letters)) {
    for (const part of letter) {
      if (!isStroke(part)) shapes.push(thicknessOf(part.contours));
      else if (!part.erase) strokes.push(part);
    }
  }
  const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
  // Steps of four units: one more letter should not redraw every accent.
  const calm = (value: number) => Math.max(12, Math.round(value / 4) * 4);
  if (shapes.length > strokes.length / 2 || !strokes.length) return { pen: "mono", width: calm(shapes.length ? middle(shapes) : 70), angle: 38, smooth: 10 };
  const styles = strokes.map((stroke) => stroke.pen);
  const pen = middle(styles.map((style) => ["mono", "brush", "marker"].indexOf(style)));
  const same = strokes.filter((stroke) => stroke.pen === (["mono", "brush", "marker"] as const)[pen]);
  return { pen: (["mono", "brush", "marker"] as const)[pen], width: calm(middle(same.map((stroke) => stroke.width))), angle: Math.round(middle(same.map((stroke) => stroke.angle))), smooth: 10 };
}

/** How thick a line of this pen looks. */
export const lineOfPen = ({ pen, width }: Pen) => (pen === "marker" ? markerTip(width).thick * 2 + markerTip(width).long * 0.9 : pen === "brush" ? width * 0.8 : width);

/** x runs from the middle of the letter, y from the lowest point of an accent (or down from the letter for the last ones). */
const above: Record<string, string> = {
  "\u0300": "-70,120 55,10",
  "\u0301": "-45,10 80,120",
  "\u0302": "-95,14 4,112! 100,14",
  "\u0303": "-112,40 -58,92 4,66 62,40 118,92",
  "\u0304": "-96,50 96,54",
  "\u0306": "-88,104 -46,30 44,28 92,104",
  "\u0309": "-46,104 6,134 46,96 20,60 2,14",
  "\u030A": "18,152 -52,112 -52,48 4,10 60,48 58,114 10,154 -30,138",
  "\u030B": "-104,10 -14,120 / 26,10 116,120",
  "\u030C": "-95,112 4,14! 100,112",
};
const below: Record<string, string> = {
  "\u0327": "14,30 2,-34 56,-62 40,-122 -44,-136",
  "\u0328": "30,30 -26,-40 -8,-112 64,-116",
};
/** U+0307 and U+0308 are dots above, U+0323 a dot below, U+0326 a comma below, U+031B a horn. */
export const knownMarks = new Set([...Object.keys(above), ...Object.keys(below), "\u0307", "\u0308", "\u0323", "\u0326", "\u031B"]);
export const isAbove = (mark: string) => !(mark in below) && mark !== "\u0323" && mark !== "\u0326";

const signs: Record<string, string> = {
  dot: "-18,18 18,-18",
  comma: "0,46 26,-2 8,-60 -36,-116",
  horn: "-10,-30 46,0 64,62 34,112",
  bar: "-120,0 120,4",
  slash: "-150,-170 170,190",
  stem: "22,330 -18,-330",
  "|": "100,770 96,300 90,-170",
  "^": "60,470 190,664! 320,470",
  "{": "230,740 130,690 140,480 60,310! 150,140 110,-60 220,-120",
  "}": "60,740 160,690 150,480 230,310! 140,140 180,-60 70,-120",
  "\u00DF": "88,34 104,400 130,640 230,720 330,660 320,550 220,440 250,350 370,260 380,130 290,34 180,44",
  "\u00A7": "345,630 245,712 140,640 165,545 290,455 368,350 300,250 / 185,475 108,375 175,280 305,185 345,85 245,-8 125,62",
  "\u00A3": "400,560 340,650 230,650 180,560 200,380 180,160 80,46! 240,34 410,60 / 70,340 210,344 340,348",
};

const kept = new Map<string, Outline | null>();
/** A mark or sign, written with this pen. Accents get a lighter one, or they would outshout their letter. */
export function written(name: string, usual: Pen): Outline | null {
  const pen = name in signs ? usual : { ...usual, width: Math.round(usual.width * 0.78) };
  const key = [name, pen.pen, pen.width, pen.angle].join(" ");
  const found = kept.get(key);
  if (found !== undefined) return found;
  if (kept.size > 400) kept.clear();
  const outline = outlineOf(writeWays(signs[name] ?? above[name] ?? below[name], pen));
  kept.set(key, outline);
  return outline;
}

/** Strokes of a sign as parts, to add them to a letter. */
export const strokesOf = (name: string, pen: Pen, dx: number, dy: number, scale = 1): Letter => writeWays(signs[name], pen, (x, y) => [x * scale + dx, y * scale + dy]);
