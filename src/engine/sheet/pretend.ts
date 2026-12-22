// Pretends to be paper, a pen and a camera: draws a filled sheet and takes a
// photo of it from an angle, in uneven light. Only the tests use this, and the
// sample photo was made with it.
import { frame } from "./layout";
import type { Outline } from "../letter";
import type { Page, Painter } from "../paint";
import { flatten, type Loop } from "../vector";
import { planeFrom, through } from "./plane";

type Picture = { width: number; height: number; data: Float32Array };

/** Paints a page into pixels, with soft edges. */
export function rasterised(page: Page, scale: number, words?: (text: string, size: number) => { loops: Loop[]; width: number }): Picture {
  const width = Math.round(page.width * scale);
  const height = Math.round(page.height * scale);
  const data = new Float32Array(width * height * 3).fill(1);
  const fill = (loops: readonly Loop[], colour: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16) / 255);
    let top = height;
    let bottom = 0;
    for (const loop of loops) {
      for (let at = 1; at < loop.length; at += 2) {
        top = Math.min(top, loop[at]);
        bottom = Math.max(bottom, loop[at]);
      }
    }
    const cover = new Float32Array(width);
    const lines = 4;
    for (let row = Math.max(0, Math.floor(top)); row <= Math.min(height - 1, bottom); row += 1) {
      cover.fill(0);
      for (let line = 0; line < lines; line += 1) {
        const y = row + (line + 0.5) / lines;
        const cuts: [number, number][] = [];
        for (const loop of loops) {
          for (let at = 0, before = loop.length - 2; at < loop.length; before = at, at += 2) {
            const [ay, by] = [loop[before + 1], loop[at + 1]];
            if ((ay <= y) !== (by <= y)) cuts.push([loop[before] + ((y - ay) / (by - ay)) * (loop[at] - loop[before]), by > ay ? 1 : -1]);
          }
        }
        cuts.sort((a, b) => a[0] - b[0]);
        let winding = 0;
        for (let at = 0; at < cuts.length - 1; at += 1) {
          winding += cuts[at][1];
          if (!winding) continue;
          const from = Math.max(0, cuts[at][0]);
          const to = Math.min(width, cuts[at + 1][0]);
          for (let x = Math.floor(from); x < to; x += 1) cover[x] += Math.max(0, Math.min(to, x + 1) - Math.max(from, x)) / lines;
        }
      }
      for (let x = 0; x < width; x += 1) {
        const share = Math.min(1, cover[x]);
        if (!share) continue;
        const at = (row * width + x) * 3;
        data[at] += (r - data[at]) * share;
        data[at + 1] += (g - data[at + 1]) * share;
        data[at + 2] += (b - data[at + 2]) * share;
      }
    }
  };
  const round = (x: number, y: number, radius: number, way = 1): Loop => Array.from({ length: 72 }, (_, at) => (at % 2 ? y + Math.sin((way * (at - 1) * Math.PI) / 36) * radius : x + Math.cos((way * at * Math.PI) / 36) * radius) * scale);
  const painter: Painter = {
    rect: (x, y, w, h, colour) => fill([[x, y, x + w, y, x + w, y + h, x, y + h].map((value) => value * scale)], colour),
    line: (x1, y1, x2, y2, thickness, colour) => {
      const length = Math.hypot(x2 - x1, y2 - y1) || 1;
      const [nx, ny] = [((y2 - y1) / length) * (thickness / 2), ((x1 - x2) / length) * (thickness / 2)];
      fill([[x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, x1 - nx, y1 - ny].map((value) => value * scale)], colour);
    },
    circle: (x, y, radius, colour, thickness) => fill(thickness ? [round(x, y, radius + thickness / 2), round(x, y, radius - thickness / 2, -1)] : [round(x, y, radius)], colour),
    shape: (outline: Outline, x, y, size, colour) => fill(outline.contours.map((contour) => flatten(contour, 14).map((value, at) => (at % 2 ? y - (value * size) / 1000 : x + (value * size) / 1000) * scale)), colour),
    words: (text, x, y, size, colour, align = "start") => {
      const set = words?.(text, size);
      if (!set) return;
      const from = x - (align === "end" ? set.width : align === "middle" ? set.width / 2 : 0);
      fill(set.loops.map((loop) => loop.map((value, at) => (at % 2 ? y - value : from + value) * scale)), colour);
    },
    width: (text, size) => words?.(text, size)?.width ?? 0,
  };
  page.paint(painter);
  return { width, height, data };
}

export type Camera = {
  readonly width: number;
  readonly height: number;
  /** Where the four corners of the frame appear in the photo. */
  readonly corners: readonly (readonly [number, number])[];
  /** Light at a place of the photo, both from 0 to 1. */
  readonly light: (x: number, y: number) => number;
  readonly grain: number;
  /** Red, green and blue of what the sheet lies on. */
  readonly table: (x: number, y: number) => readonly [number, number, number];
};

/** The photo as red, green, blue, opacity. The same input always gives the same photo. */
export function photographed(page: Page, picture: Picture, camera: Camera): Uint8ClampedArray {
  const scale = picture.width / page.width;
  const dx = (page.width - frame.width) / 2;
  const dy = (page.height - frame.height) / 2;
  const plane = planeFrom(camera.corners, [[dx, dy], [dx + frame.width, dy], [dx + frame.width, dy + frame.height], [dx, dy + frame.height]]);
  if (!plane) throw new Error("These corners do not surround a sheet.");
  const out = new Uint8ClampedArray(camera.width * camera.height * 4);
  let seed = 20_011;
  const chance = () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  for (let y = 0; y < camera.height; y += 1) {
    for (let x = 0; x < camera.width; x += 1) {
      const sum = [0, 0, 0];
      for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const [mx, my] = through(plane, x + ox, y + oy);
        if (mx < 0 || my < 0 || mx >= page.width || my >= page.height) {
          // The sheet throws a soft shadow on the table.
          const away = Math.max(-mx, -my, mx - page.width, my - page.height, 0);
          const shade = 1 - 0.32 * Math.exp(-away / 3);
          camera.table(x + ox, y + oy).forEach((value, channel) => {
            sum[channel] += value * shade;
          });
          continue;
        }
        const at = (Math.min(picture.height - 1, Math.floor(my * scale)) * picture.width + Math.min(picture.width - 1, Math.floor(mx * scale))) * 3;
        for (let channel = 0; channel < 3; channel += 1) sum[channel] += picture.data[at + channel];
      }
      const light = camera.light(x / camera.width, y / camera.height);
      const noise = (chance() + chance() - 1) * camera.grain;
      const at = (y * camera.width + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        // Ink is never quite black in a photo, and paper never quite white.
        const value = 0.1 + (sum[channel] / 4) * 0.86;
        out[at + channel] = 255 * Math.min(1, value * light * [1, 0.985, 0.955][channel] + noise);
      }
      out[at + 3] = 255;
    }
  }
  return out;
}

