// One letter from one picture.
import { board, type Letter, middle, within } from "@/engine/letter";
import { calmed, divide, evened, type Grey, inverted, outermost, traceInk } from "@/engine/trace";
import { boxOf, type Contour, doubleArea, flatten, mapContour } from "@/engine/vector";
import { usualHeight } from "./work";

/**
 * Light writing on a dark ground? A photo taken in a dim room is dark all over as well, so only this counts: is the
 * edge of the picture darker than the lightest place close by, or lighter than the darkest?
 */
export function isTurned(picture: Grey): boolean {
  const { width, height, data } = calmed(picture, 2);
  const reach = Math.round(Math.min(width, height) * 0.4);
  const darkest = outermost({ width, height, data }, reach, 1);
  const lightest = outermost({ width, height, data }, reach, -1);
  let lean = 0;
  const ask = (at: number) => {
    lean += 2 * data[at] - darkest[at] - lightest[at];
  };
  for (let x = 0; x < width; x += 1) for (const y of [0, height - 1]) ask(y * width + x);
  for (let y = 1; y < height - 1; y += 1) for (const x of [0, width - 1]) ask(y * width + x);
  if (lean <= 0) return false;
  // A light sheet on a dark table has a dark edge too, but no writing takes that much room.
  const level = divide(data);
  let light = 0;
  for (const value of data) if (value < level) light += 1;
  return light / data.length < 0.45;
}

/** The writing in a picture, without grain and shadows. */
export const inkIn = (dark: Grey, turned: boolean): Grey => evened(calmed(turned ? inverted(dark) : dark));

/** The threshold that divides ink from paper best, in per cent. */
export const levelFor = (ink: Grey): number => Math.round(Math.min(0.9, Math.max(0.1, divide(ink.data))) * 100);

/** Leaves out what comes in from the side of the picture, such as the table or a shadow, when the writing stands free of it. */
function withoutSides(contours: Contour[], width: number, height: number): Contour[] {
  const near = 4;
  const all = contours.map((contour) => {
    const loop = flatten(contour);
    const area = doubleArea(loop) / 2;
    const box = boxOf([contour]);
    return { contour, loop, area, box, outside: box !== null && (box.left < near || box.right > width - near || box.bottom < near - height || box.top > -near) };
  });
  const out = new Set(all.filter(({ area, outside }) => area > 0 && outside));
  if (!out.size) return contours;
  // The white in it goes with it: a table all round has the whole sheet for a hole.
  const holes = all.filter(({ area }) => area < 0);
  for (const hole of holes) {
    const around = all.filter(({ loop, area }) => area > -hole.area && within([loop], hole.loop[0], hole.loop[1])).sort((a, b) => a.area - b.area);
    if (around.length && out.has(around[0])) out.add(hole);
  }
  const left = all.filter((one) => !out.has(one));
  const box = boxOf(left.map(({ contour }) => contour));
  // The dot of an i alone is not what somebody wanted.
  return box && Math.max(box.top - box.bottom, box.right - box.left) > Math.min(width, height) * 0.25 && box.top - box.bottom > height * 0.05 ? left.map(({ contour }) => contour) : contours;
}

/** Traces the writing and gives the letter the height that this character usually has. */
export function letterFrom(ink: Grey, level: number, character: string): Letter | null {
  const contours = withoutSides(traceInk(ink, level, { left: 0, top: 0, size: 2, dust: 120 }), ink.width * 2, ink.height * 2);
  const box = boxOf(contours);
  if (!box) return null;
  const { bottom, top } = usualHeight(character);
  // Wide pictures are held in by the sides of the board instead.
  const scale = Math.min((top - bottom) / Math.max(1, box.top - box.bottom), (board.right - board.left - 160) / Math.max(1, box.right - box.left));
  const across = (box.left + box.right) / 2;
  return [{ contours: contours.map((contour) => mapContour(contour, (x, y) => [Math.round((x - across) * scale + middle), Math.round((y - box.bottom) * scale + bottom)])) }];
}
