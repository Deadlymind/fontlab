// The page's side of the reader.
import type { Letter } from "@/engine/letter";
import type { ReadCell } from "@/engine/sheet/read";
import type { Told } from "./worker";

/** A filled sheet that comes with the app. Pretend paper, pen and camera made it: see src/engine/sheet/pretend.ts. */
export const samplePhoto = "/samples/filled-sheet.jpg";

export type FoundSheet = { readonly corners: readonly (readonly [number, number])[]; readonly characters: readonly string[] };
export type ReadLetter = { readonly cell: ReadCell; readonly letter: Letter | null };

/** Why a photo could not be read. `marks` is how many corner marks were seen, or null when it is not a picture. */
export class NoSheet extends Error {
  constructor(readonly marks: number | null) {
    super("No sheet in this picture");
  }
}

type Options = {
  signal?: AbortSignal;
  onSheet?: (sheet: FoundSheet) => void;
  onLetter?: (letter: ReadLetter, done: number, all: number) => void;
  /** Pale writing is looked at twice. */
  onAgain?: (done: number, all: number) => void;
};
/** `level` is how dark ink had to be on this sheet: less when the writing is pale. */
export type SheetRead = { readonly sheet: FoundSheet; readonly letters: readonly ReadLetter[]; readonly level: number };

export function readSheet(photo: Blob, { signal, onSheet, onLetter, onAgain }: Options = {}): Promise<SheetRead> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    let sheet: FoundSheet = { corners: [], characters: [] };
    const letters = new Map<string, ReadLetter>();
    const stop = () => settle(() => reject(signal?.reason));
    const settle = (answer: () => void) => {
      signal?.removeEventListener("abort", stop);
      worker.terminate();
      answer();
    };
    signal?.addEventListener("abort", stop, { once: true });
    worker.onerror = (event) => settle(() => reject(new Error(event.message || "The reader could not start.")));
    worker.onmessage = ({ data: told }: MessageEvent<Told>) => {
      if (told.kind === "sheet") {
        sheet = told;
        onSheet?.(sheet);
      } else if (told.kind === "cell") {
        const read = { cell: told.cell, letter: told.letter };
        letters.set(told.cell.character, read);
        onLetter?.(read, told.done, told.all);
      } else if (told.kind === "again") onAgain?.(told.done, told.all);
      else if (told.kind === "end") settle(() => resolve({ sheet, letters: [...letters.values()], level: told.level }));
      else settle(() => reject(new NoSheet(told.kind === "miss" ? told.marks : null)));
    };
    if (signal?.aborted) stop();
    else worker.postMessage(photo);
  });
}
