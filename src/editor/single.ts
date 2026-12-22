// One letter from one picture.
import { board, type Letter, middle } from "@/engine/letter";
import { calmed, divide, evened, type Grey, inverted, traceInk } from "@/engine/trace";
import { boxOf, mapContour } from "@/engine/vector";
import { usualHeight } from "./work";

/** Light writing on a dark ground? Then the edge of the picture is dark all round. */
export function isTurned({ width, height, data }: Grey): boolean {
  let sum = 0;
  for (let x = 0; x < width; x += 1) sum += data[x] + data[(height - 1) * width + x];
  for (let y = 0; y < height; y += 1) sum += data[y * width] + data[y * width + width - 1];
  return sum / (2 * (width + height)) > 0.55;
}

/** The writing in a picture, without grain and shadows. */
export const inkIn = (dark: Grey, turned: boolean): Grey => evened(calmed(turned ? inverted(dark) : dark));

/** The threshold that divides ink from paper best, in per cent. */
export const levelFor = (ink: Grey): number => Math.round(Math.min(0.9, Math.max(0.1, divide(ink.data))) * 100);

/** Traces the writing and gives the letter the height that this character usually has. */
export function letterFrom(ink: Grey, level: number, character: string): Letter | null {
  const contours = traceInk(ink, level, { left: 0, top: 0, size: 2, dust: 120 });
  const box = boxOf(contours);
  if (!box) return null;
  const { bottom, top } = usualHeight(character);
  // Wide pictures are held in by the sides of the board instead.
  const scale = Math.min((top - bottom) / Math.max(1, box.top - box.bottom), (board.right - board.left - 160) / Math.max(1, box.right - box.left));
  const across = (box.left + box.right) / 2;
  return [{ contours: contours.map((contour) => mapContour(contour, (x, y) => [Math.round((x - across) * scale + middle), Math.round((y - box.bottom) * scale + bottom)])) }];
}
