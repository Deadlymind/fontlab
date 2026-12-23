import { expect, it } from "vitest";
import { outlineOf } from "@/engine/letter";
import type { Grey } from "@/engine/trace";
import { inkIn, isTurned, letterFrom, levelFor } from "./single";

/** A ring on a sheet with a shadow from the left. `room` is the light of the room, and `table` how much of a dark table shows on the left. */
function photo(turned: boolean, room = 1, table = 0): Grey {
  const [width, height] = [160, 200];
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const away = Math.hypot((x - 80) * 1.2, y - 100);
      const paper = 0.92 - 0.5 * (1 - x / width);
      const light = x < table ? 0.1 : away > 50 && away < 72 ? paper * 0.3 : paper;
      data[y * width + x] = turned ? light : 1 - light * room;
    }
  }
  return { width, height, data };
}

it("traces a ring in uneven light, light on dark or dark on light, in a dark room and beside a table", () => {
  for (const [turned, room, table] of [[false, 1, 0], [true, 1, 0], [false, 0.35, 0], [false, 0.2, 0], [false, 1, 14], [false, 0.35, 14]] as const) {
    const dark = photo(turned, room, table);
    expect(isTurned(dark), String(turned)).toBe(turned);
    const ink = inkIn(dark, turned);
    const outline = outlineOf(letterFrom(ink, levelFor(ink) / 100, "o") ?? []);
    expect(outline?.contours).toHaveLength(2);
    // As high as an o usually is, and in the middle of the board.
    expect(Math.abs((outline?.box.top ?? 0) - 474)).toBeLessThan(12);
    expect(Math.abs((outline?.box.bottom ?? 99) + 4)).toBeLessThan(12);
    expect(Math.abs(((outline?.box.left ?? 0) + (outline?.box.right ?? 0)) / 2 - 500)).toBeLessThan(2);
    // The stroke is 22 of 144 pixels wide on every side, whatever the shadow does.
    const height = (outline?.box.top ?? 0) - (outline?.box.bottom ?? 0);
    const hole = outline?.contours[1].flatMap((entry) => entry.slice(-1)) ?? [];
    expect(Math.abs((Math.max(...hole) - Math.min(...hole)) / height - 100 / 144)).toBeLessThan(0.03);
  }
});

it("finds no letter on empty paper", () => {
  const empty: Grey = { width: 60, height: 60, data: Float32Array.from({ length: 3600 }, (_, at) => 0.1 + (at % 60) / 300 + ((at * 7919) % 13) / 900) };
  const ink = inkIn(empty, false);
  expect(letterFrom(ink, 0.5, "a")).toBeNull();
});
