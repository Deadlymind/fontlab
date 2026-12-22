// Words of the interface for PDF files and pictures, drawn by the browser, so
// that every script comes out right.
import type { DrawWords } from "@/engine/pdf";

/** The font of the page, for a canvas. */
export const pageFont = (): string => getComputedStyle(document.body).fontFamily;

export const drawWords: DrawWords = (text, pixels) => {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  const font = `500 ${pixels}px ${pageFont()}`;
  context.font = font;
  const size = context.measureText(text);
  const left = Math.ceil(size.actualBoundingBoxLeft) + 2;
  const baseline = Math.ceil(size.actualBoundingBoxAscent) + 2;
  const width = left + Math.ceil(size.actualBoundingBoxRight) + 2;
  const height = baseline + Math.ceil(size.actualBoundingBoxDescent) + 2;
  if (width < 5 || height < 5 || width > 8000) return null;
  canvas.width = width;
  canvas.height = height;
  // A new size clears everything, the font included.
  context.font = font;
  context.fillText(text, left, baseline);
  const { data } = context.getImageData(0, 0, width, height);
  const ink = new Uint8Array(width * height);
  for (let at = 0; at < ink.length; at += 1) ink[at] = data[at * 4 + 3];
  return { width, height, baseline, ink };
};
