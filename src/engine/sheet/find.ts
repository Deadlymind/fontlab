// Finds a paper sheet in a photo: the four rings with a dot, then the strip of
// squares, which also tells which way up the sheet lies.
import { decode, marks, strip } from "./layout";
import { type Plane, planeFrom, through } from "./plane";

/** Light of every pixel, 0 to 255, top row first. */
export type Light = { readonly width: number; readonly height: number; readonly data: Uint8Array };

export function lightOf(rgba: ArrayLike<number>, width: number, height: number): Light {
  const data = new Uint8Array(width * height);
  for (let at = 0, from = 0; at < data.length; at += 1, from += 4) data[at] = (rgba[from] * 54 + rgba[from + 1] * 183 + rgba[from + 2] * 19) >> 8;
  return { width, height, data };
}

/** A smaller copy: every pixel is the mean of a square of the large one. */
export function reduced({ width, height, data }: Light, factor: number): Light {
  if (factor === 1) return { width, height, data };
  const cols = Math.floor(width / factor);
  const rows = Math.floor(height / factor);
  const out = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      let sum = 0;
      for (let y = row * factor; y < (row + 1) * factor; y += 1) for (let x = col * factor; x < (col + 1) * factor; x += 1) sum += data[y * width + x];
      out[row * cols + col] = sum / (factor * factor);
    }
  }
  return { width: cols, height: rows, data: out };
}

/** 1 where a pixel is clearly darker than its surroundings. */
function dark({ width, height, data }: Light): Uint8Array {
  const sums = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += data[y * width + x];
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row;
    }
  }
  const reach = Math.max(8, Math.round(Math.max(width, height) / 28));
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - reach) * (width + 1);
    const bottom = Math.min(height, y + reach + 1) * (width + 1);
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - reach);
      const right = Math.min(width, x + reach + 1);
      const mean = (sums[bottom + right] - sums[bottom + left] - sums[top + right] + sums[top + left]) / (((bottom - top) / (width + 1)) * (right - left));
      out[y * width + x] = data[y * width + x] < mean * 0.78 - 4 ? 1 : 0;
    }
  }
  return out;
}

type Patch = { count: number; left: number; top: number; right: number; bottom: number; x: number; y: number };

/** Dark places that hang together, corners included. */
function patches(mask: Uint8Array, width: number, height: number): Patch[] {
  const labels = new Int32Array(mask.length);
  const parent = [0];
  const root = (label: number) => {
    let at = label;
    while (parent[at] !== at) {
      parent[at] = parent[parent[at]];
      at = parent[at];
    }
    return at;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * width + x;
      if (!mask[at]) continue;
      let label = 0;
      const join = (other: number) => {
        if (!other) return;
        const found = root(other);
        if (!label) label = found;
        else if (found !== label) {
          const [low, high] = found < label ? [found, label] : [label, found];
          parent[high] = low;
          label = low;
        }
      };
      if (x) join(labels[at - 1]);
      if (y) {
        if (x) join(labels[at - width - 1]);
        join(labels[at - width]);
        if (x < width - 1) join(labels[at - width + 1]);
      }
      if (!label) {
        label = parent.length;
        parent.push(label);
      }
      labels[at] = label;
    }
  }
  const found = new Map<number, Patch>();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const label = labels[y * width + x];
      if (!label) continue;
      const name = root(label);
      const patch = found.get(name);
      if (!patch) found.set(name, { count: 1, left: x, top: y, right: x, bottom: y, x, y });
      else {
        patch.count += 1;
        patch.left = Math.min(patch.left, x);
        patch.right = Math.max(patch.right, x);
        patch.bottom = y;
        patch.x += x;
        patch.y += y;
      }
    }
  }
  return [...found.values()].filter((patch) => patch.count >= 6).map((patch) => ({ ...patch, x: patch.x / patch.count, y: patch.y / patch.count }));
}

export type Mark = { x: number; y: number; size: number };

/** Everything that looks like a ring with a dot in its middle, the best first. */
export function findMarks(light: Light): Mark[] {
  const all = patches(dark(light), light.width, light.height);
  const most = Math.max(light.width, light.height) / 6;
  const rings: (Mark & { off: number })[] = [];
  const dots = all.filter((patch) => {
    const [w, h] = [patch.right - patch.left + 1, patch.bottom - patch.top + 1];
    return w >= 3 && h >= 3 && w < most / 2 && w / h < 2.5 && h / w < 2.5 && patch.count / (w * h) > 0.55;
  });
  for (const ring of all) {
    const w = ring.right - ring.left + 1;
    const h = ring.bottom - ring.top + 1;
    if (w < 9 || h < 9 || w > most || h > most || w / h > 2.5 || h / w > 2.5) continue;
    const filled = ring.count / (w * h);
    if (filled < 0.2 || filled > 0.68) continue;
    const [cx, cy] = [(ring.left + ring.right) / 2, (ring.top + ring.bottom) / 2];
    for (const dot of dots) {
      if (dot === ring || Math.abs(dot.x - cx) > w * 0.14 || Math.abs(dot.y - cy) > h * 0.14) continue;
      const part = (dot.right - dot.left + dot.bottom - dot.top + 2) / (w + h);
      if (part < 0.18 || part > 0.6) continue;
      rings.push({ x: dot.x + 0.5, y: dot.y + 0.5, size: (w + h) / 2, off: Math.abs(part - 0.333) + Math.hypot(dot.x - cx, dot.y - cy) / w });
      break;
    }
  }
  return rings.sort((a, b) => a.off - b.off).map(({ x, y, size }) => ({ x, y, size }));
}

/** Light between pixels. */
export function lightAt({ width, height, data }: Light, x: number, y: number): number {
  const px = Math.min(width - 1.001, Math.max(0, x - 0.5));
  const py = Math.min(height - 1.001, Math.max(0, y - 0.5));
  const col = Math.floor(px);
  const row = Math.floor(py);
  const [fx, fy] = [px - col, py - row];
  const at = row * width + col;
  return (data[at] * (1 - fx) + data[at + 1] * fx) * (1 - fy) + (data[at + width] * (1 - fx) + data[at + width + 1] * fx) * fy;
}

/**
 * The middle of a dot, measured in the large picture. Only the dark patch that
 * holds the starting point counts: seen at an angle, the ring comes close.
 */
function centred(light: Light, x: number, y: number, size: number): [number, number] {
  const reach = Math.max(2, Math.ceil(size * 0.32));
  const side = 2 * reach + 1;
  const values = new Float32Array(side * side);
  let least = 255;
  let most = 0;
  for (let at = 0; at < values.length; at += 1) {
    const value = lightAt(light, x + (at % side) - reach, y + Math.floor(at / side) - reach);
    values[at] = value;
    least = Math.min(least, value);
    most = Math.max(most, value);
  }
  const middle = (least + most) / 2;
  const waiting = [reach * side + reach];
  const seen = new Uint8Array(values.length);
  seen[waiting[0]] = 1;
  let sum = 0;
  let sx = 0;
  let sy = 0;
  for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
    const weight = middle - values[at];
    if (weight <= 0) continue;
    const col = at % side;
    const row = Math.floor(at / side);
    sum += weight;
    sx += weight * (col - reach);
    sy += weight * (row - reach);
    for (const next of [col ? at - 1 : -1, col < side - 1 ? at + 1 : -1, row ? at - side : -1, row < side - 1 ? at + side : -1]) {
      if (next < 0 || seen[next]) continue;
      seen[next] = 1;
      waiting.push(next);
    }
  }
  return sum ? [x + sx / sum, y + sy / sum] : [x, y];
}

function readStrip(light: Light, plane: Plane): { characters: Set<string>; black: number } | null {
  const values: number[] = [];
  for (let at = 0; at < strip.columns * strip.rows; at += 1) {
    const x = strip.left + ((at % strip.columns) + 0.5) * strip.square;
    const y = strip.top + (Math.floor(at / strip.columns) + 0.5) * strip.square;
    let sum = 0;
    for (const [dx, dy] of [[0, 0], [-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]]) sum += lightAt(light, ...through(plane, x + dx, y + dy));
    values.push(sum / 5);
  }
  // White paper above and below, so that light falling from one side does no harm.
  const bits: number[] = [];
  const blacks: number[] = [];
  for (let at = 0; at < values.length; at += 1) {
    const x = strip.left + ((at % strip.columns) + 0.5) * strip.square;
    const white = (lightAt(light, ...through(plane, x, strip.top - 1.6)) + lightAt(light, ...through(plane, x, strip.top + strip.rows * strip.square + 1.6))) / 2;
    const share = values[at] / Math.max(1, white);
    bits.push(share < 0.62 ? 1 : 0);
    if (share < 0.62) blacks.push(share);
  }
  const characters = decode(bits);
  if (!characters) return null;
  blacks.sort((a, b) => a - b);
  return { characters, black: blacks[blacks.length >> 1] ?? 0.2 };
}

export type Sheet = {
  /** Takes millimetres of the sheet to pixels of the photo. */
  readonly plane: Plane;
  /** The middles of the four marks in the photo, clockwise from the sheet's top left. */
  readonly corners: readonly (readonly [number, number])[];
  readonly characters: ReadonlySet<string>;
  /** How much light black ink still sends back, compared with the paper: 0 to 1. */
  readonly black: number;
};

/** All ways to pick four marks that surround an area, the largest first. */
function* quarters(found: readonly Mark[]): Generator<Mark[]> {
  const some = found.slice(0, 9);
  const all: { four: Mark[]; area: number }[] = [];
  for (let a = 0; a < some.length; a += 1) {
    for (let b = a + 1; b < some.length; b += 1) {
      for (let c = b + 1; c < some.length; c += 1) {
        for (let d = c + 1; d < some.length; d += 1) {
          const four = [some[a], some[b], some[c], some[d]];
          const [cx, cy] = [four.reduce((sum, point) => sum + point.x, 0) / 4, four.reduce((sum, point) => sum + point.y, 0) / 4];
          four.sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx));
          const area = four.reduce((sum, point, at) => sum + point.x * four[(at + 1) % 4].y - four[(at + 1) % 4].x * point.y, 0) / 2;
          all.push({ four, area });
        }
      }
    }
  }
  yield* all.sort((p, q) => q.area - p.area).map(({ four }) => four);
}

export type Miss = { readonly marks: number };

/** Finds the sheet, or tells how many of its marks could be seen. */
export function findSheet(light: Light): Sheet | Miss {
  const factor = Math.max(1, Math.floor(Math.max(light.width, light.height) / 1100));
  let seen = 0;
  // A second look at another size helps with very small or very large marks.
  for (const size of factor > 1 ? [factor, Math.max(1, factor - 1), factor + 1] : [1]) {
    const found = findMarks(reduced(light, size));
    seen = Math.max(seen, Math.min(4, found.length));
    for (const four of quarters(found)) {
      const corners = four.map((point) => centred(light, point.x * size, point.y * size, point.size * size));
      for (let turn = 0; turn < 4; turn += 1) {
        const turned = corners.map((_, at) => corners[(at + turn) % 4]);
        const plane = planeFrom(marks, turned);
        const read = plane && readStrip(light, plane);
        if (plane && read) return { plane, corners: turned, ...read };
      }
    }
  }
  return { marks: seen };
}
