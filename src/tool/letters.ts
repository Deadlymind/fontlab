export const width = 96,
  height = 112,
  baseline = 88;
export const chars = [
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "abcdefghijklmnopqrstuvwxyz",
  "0123456789",
  "!?.,:;()[]=+-&@#$%/<>*'~_",
];
export type Point = [number, number];
export type Ink = Uint8Array;
export type SetOfLetters = Record<string, Ink>;
export const empty = () => new Uint8Array(width * height);
export type Bearings = Record<string, [number, number]>;
export const defaultWordSpace = 330;
export const units = 9;

// Keep the glyph available to the UI even when the language changes after export.
export class FontExportError extends Error {
  readonly glyph?: string;
  constructor(glyph?: string) {
    super(glyph
      ? `Remove small specks in ${glyph} before exporting.`
      : "Draw a character before exporting.");
    this.glyph = glyph;
  }
}

// The specimen and OpenType writer use the same rounded font units.
export function metrics(ink: Ink, space: number, sides?: [number, number]) {
  const { left, span } = measure(ink);
  const [before, after] = sides ?? [space / 2, space / 2];
  return {
    origin: left * units - Math.round(before * units),
    advance: Math.round((span + before + after) * units),
  };
}

// Reject an entire move if even one pixel would be lost.
export function transform(ink: Ink, dx: number, dy: number, flip?: "x" | "y") {
  const out = empty();
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    const col = i % width, row = Math.floor(i / width);
    const x = (flip === "x" ? width - 1 - col : col) + dx;
    const y = (flip === "y" ? height - 1 - row : row) + dy;
    if (x < 0 || y < 0 || x >= width || y >= height) return ink;
    out[y * width + x] = 1;
  }
  return out;
}

export function brush(
  ink: Ink,
  from: Point,
  to: Point,
  thickness: number,
  erase = false,
) {
  const [x, y] = from,
    [u, v] = to,
    r = thickness / 2;
  const dx = u - x,
    dy = v - y,
    count = Math.ceil(Math.hypot(dx, dy)) || 1;
  for (let t = 0; t <= count; t++) {
    const a = x + (dx * t) / count,
      b = y + (dy * t) / count;
    for (
      let j = Math.max(0, Math.floor(b - r));
      j < Math.min(height, b + r);
      j++
    ) {
      for (
        let i = Math.max(0, Math.floor(a - r));
        i < Math.min(width, a + r);
        i++
      )
        if ((i + 0.5 - a) ** 2 + (j + 0.5 - b) ** 2 <= r * r)
          ink[j * width + i] = erase ? 0 : 1;
    }
  }
}
// Trace exposed pixel edges with ink on the right, preserving holes in each character.
export function outlines(ink: Ink, smooth = true) {
  const edges = new Map<number, number[]>(),
    stride = width + 1;
  const add = (a: number, b: number) => {
    const list = edges.get(a) || [];
    list.push(b);
    edges.set(a, list);
  };
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    const x = i % width,
      p = x + Math.floor(i / width) * stride;
    if (!ink[i - width]) add(p, p + 1);
    if (x === width - 1 || !ink[i + 1]) add(p + 1, p + stride + 1);
    if (!ink[i + width]) add(p + stride + 1, p + stride);
    if (x === 0 || !ink[i - 1]) add(p + stride, p);
  }
  const parts: Point[][] = [];
  for (const first of edges.keys())
    while (edges.has(first)) {
      const points: Point[] = [];
      let p = first,
        last = 0;
      do {
        const next = edges.get(p)!;
        const right =
          last === 1
            ? stride
            : last === -1
              ? -stride
              : last === stride
                ? -1
                : 1;
        const k = Math.max(0, next.indexOf(p + right));
        const q = next.splice(k, 1)[0];
        if (!next.length) edges.delete(p);
        if (q - p !== last) points.push([p % stride, Math.floor(p / stride)]);
        last = q - p;
        p = q;
      } while (p !== first);
      if (points.length >= 3) parts.push(smooth ? soften(points) : points);
    }
  return parts;
}
function soften(points: Point[]) {
  return points.map(([x, y], i): Point => {
    const before = points[(i + points.length - 1) % points.length],
      after = points[(i + 1) % points.length];
    return [
      x + (Math.sign(after[0] - x) + Math.sign(before[0] - x)) * 0.38,
      y + (Math.sign(after[1] - y) + Math.sign(before[1] - y)) * 0.38,
    ];
  });
}
export function asPath(contours: Point[][]) {
  return contours
    .map((path) => "M" + path.map(([x, y]) => x + " " + y).join("L") + "Z")
    .join("");
}
export function measure(ink: Ink) {
  let left = width,
    right = 0;
  for (let i = 0; i < ink.length; i++)
    if (ink[i]) {
      left = Math.min(left, i % width);
      right = Math.max(right, (i % width) + 1);
    }
  return { left, right, span: Math.max(0, right - left) };
}
export function bitmap(
  data: Uint8ClampedArray,
  threshold: number,
  invert: boolean,
): Ink {
  const result = empty();
  for (let i = 0; i < result.length; i++) {
    const k = i * 4;
    const grey = 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2];
    result[i] =
      data[k + 3] > 80 && (invert ? grey >= threshold : grey < threshold)
        ? 1
        : 0;
  }
  return result;
}
export function readProject(raw: string) {
  const { letters, name, space, smooth, wordSpace = defaultWordSpace,
    bearings = {}, current = undefined } = JSON.parse(raw);
  if (
    !letters || typeof letters !== "object" || Array.isArray(letters) ||
    !bearings || typeof bearings !== "object" || Array.isArray(bearings) ||
    !Number.isInteger(wordSpace) || wordSpace < 90 || wordSpace > 900 ||
    (current !== undefined && (typeof current !== "string" ||
      current.length !== 1 || !chars.join("").includes(current))) ||
    typeof name !== "string" ||
    /[^a-zA-Z0-9 -]/.test(name) ||
    name.length > 32 ||
    !Number.isInteger(space) ||
    space < 2 ||
    space > 20 ||
    typeof smooth !== "boolean"
  )
    throw Error();
  const out: SetOfLetters = {};
  const sides: Bearings = {};
  for (const [key, pair] of Object.entries(bearings)) {
    if (key.length !== 1 || !chars.join("").includes(key) ||
      !Array.isArray(pair) || pair.length !== 2 ||
      !pair.every(n => typeof n === "number" && Number.isInteger(n * 2) && n >= 0 && n <= 24))
      throw Error();
    sides[key] = [pair[0], pair[1]];
  }
  for (const [key, str] of Object.entries(letters)) {
    if (
      key.length !== 1 ||
      !chars.join("").includes(key) ||
      typeof str !== "string" ||
      str.length !== width * height ||
      /[^01]/.test(str)
    )
      throw Error();
    if (str.includes("1"))
      out[key] = Uint8Array.from(str.split("").map(Number));
  }
  return {
    name: name as string,
    space: space as number,
    smooth: smooth as boolean,
    wordSpace: wordSpace as number,
    bearings: sides,
    current: (current ?? Array.from(chars.join("")).find(ch => out[ch]) ?? "A") as string,
    letters: out,
  };
}
