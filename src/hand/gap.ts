import type { Letter } from "@/engine/letter";

/** An empty box as high as a small letter: the place of a letter that nobody has drawn yet. */
const [left, right, top, line] = [290, 710, 470, 30];
export const gap: Letter = [
  {
    contours: [
      [[left, 0], [right, 0], [right, top], [left, top]],
      [[left + line, line], [left + line, top - line], [right - line, top - line], [right - line, line]],
    ],
  },
];
