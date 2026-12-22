// The characters that are drawn by hand. Everything else in a finished font is made from them.

export const groups = [
  { title: "Capitals", characters: "ABCDEFGHIJKLMNOPQRSTUVWXYZ" },
  { title: "Small letters", characters: "abcdefghijklmnopqrstuvwxyz" },
  { title: "Digits", characters: "0123456789" },
  { title: "Signs", characters: "!?.,:;()[]=+-&@#$%/<>*'~_" },
] as const;

/** All 87, in the order of the character sheet. */
export const characters: readonly string[] = groups.flatMap((group) => [...group.characters]);
const known = new Set(characters);
export const isCharacter = (text: string): boolean => known.has(text);

/** The order in which letters are quickest to draw: small letters first, then what is needed less often. */
export const drawingOrder: readonly string[] = [groups[1], groups[0], groups[2], groups[3]].flatMap((group) => [...group.characters]);
