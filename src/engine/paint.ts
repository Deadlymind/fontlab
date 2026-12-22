// One way to draw a page, whether it ends up in a PDF or on a canvas.
// Everything is in millimetres from the top left corner of the page.
import type { Outline } from "./letter";
import { pathData } from "./vector";

export type Painter = {
  rect(x: number, y: number, width: number, height: number, colour: string): void;
  line(x1: number, y1: number, x2: number, y2: number, thickness: number, colour: string): void;
  /** A filled circle, or a ring when a thickness is given. */
  circle(x: number, y: number, radius: number, colour: string, thickness?: number): void;
  /** An outline with its origin at x, y. \`size\` is the height of the em. */
  shape(outline: Outline, x: number, y: number, size: number, colour: string): void;
  /** Words of the interface, in any language. \`size\` is the font size, y the baseline. */
  words(text: string, x: number, y: number, size: number, colour: string, align?: "start" | "middle" | "end"): void;
  /** How wide such words get. */
  width(text: string, size: number): number;
};
export type Page = { readonly width: number; readonly height: number; readonly paint: (painter: Painter) => void };

export const paper = { a4: { width: 210, height: 297 }, letter: { width: 215.9, height: 279.4 } } as const;
export type PaperSize = keyof typeof paper;

/** The wanted font size, or less where the words would not fit into the room. */
export const fitted = (painter: Painter, text: string, size: number, room: number): number => size * Math.min(1, room / Math.max(1e-6, painter.width(text, size)));

/** Breaks text into lines that fit. A word that is too long on its own is broken where it has to be. */
export function linesOf(text: string, fits: (line: string) => boolean): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (fits(longer)) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const character of word) {
        if (line && !fits(line + character)) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function canvasPainter(context: Context, scale: number, font: string): Painter {
  return {
    rect(x, y, width, height, colour) {
      context.fillStyle = colour;
      context.fillRect(x * scale, y * scale, width * scale, height * scale);
    },
    line(x1, y1, x2, y2, thickness, colour) {
      context.strokeStyle = colour;
      context.lineWidth = thickness * scale;
      context.beginPath();
      context.moveTo(x1 * scale, y1 * scale);
      context.lineTo(x2 * scale, y2 * scale);
      context.stroke();
    },
    circle(x, y, radius, colour, thickness) {
      context.beginPath();
      context.arc(x * scale, y * scale, radius * scale, 0, Math.PI * 2);
      if (thickness) {
        context.strokeStyle = colour;
        context.lineWidth = thickness * scale;
        context.stroke();
      } else {
        context.fillStyle = colour;
        context.fill();
      }
    },
    shape(outline, x, y, size, colour) {
      context.save();
      context.translate(x * scale, y * scale);
      context.scale((size * scale) / 1000, (size * scale) / 1000);
      context.fillStyle = colour;
      context.fill(new Path2D(pathData(outline.contours)));
      context.restore();
    },
    words(text, x, y, size, colour, align = "start") {
      context.font = `${size * scale}px ${font}`;
      context.textAlign = align === "middle" ? "center" : align === "end" ? "right" : "left";
      context.textBaseline = "alphabetic";
      context.fillStyle = colour;
      context.fillText(text, x * scale, y * scale);
    },
    width(text, size) {
      context.font = `${size * scale}px ${font}`;
      return context.measureText(text).width / scale;
    },
  };
}
