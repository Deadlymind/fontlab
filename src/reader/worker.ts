// Reads a photographed sheet away from the page, so that the page never waits.
import type { Letter } from "@/engine/letter";
import { findSheet, lightOf } from "@/engine/sheet/find";
import { letterIn, type ReadCell, readCells } from "@/engine/sheet/read";
import { pixelsOf } from "./pixels";

export type Told =
  /** The sheet was found. The corners are its marks in the photo, 0 to 1 in both directions. */
  | { kind: "sheet"; corners: [number, number][]; characters: string[] }
  | { kind: "cell"; cell: ReadCell; letter: Letter | null; done: number; all: number }
  | { kind: "end" }
  /** No sheet, but this many of its four marks. */
  | { kind: "miss"; marks: number }
  /** Not a picture that this browser can open. */
  | { kind: "broken" };

/** Fine enough for the smallest writing on the sheet, and quick on a phone. */
const longest = 2400;

const tell = (told: Told) => (self as unknown as { postMessage: (told: Told) => void }).postMessage(told);

self.addEventListener("message", async ({ data: photo }: MessageEvent<Blob>) => {
  const pixels = await pixelsOf(photo, longest).catch(() => null);
  if (!pixels) return tell({ kind: "broken" });
  const { width, height } = pixels;
  const light = lightOf(pixels.data, width, height);
  const sheet = findSheet(light);
  if (!("plane" in sheet)) return tell({ kind: "miss", marks: sheet.marks });
  tell({ kind: "sheet", corners: sheet.corners.map(([x, y]) => [x / width, y / height]), characters: [...sheet.characters] });
  for (const { done, all, cells } of readCells(light, sheet)) {
    const cell = cells[done - 1];
    tell({ kind: "cell", cell, letter: letterIn(cell), done, all });
  }
  tell({ kind: "end" });
});
