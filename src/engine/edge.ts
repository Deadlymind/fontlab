// Reads the edge out of a field: closed polygons, ink on the left, so outer
// edges run counter-clockwise and holes clockwise.
import { doubleArea, type Loop } from "./vector";

type Grid = { left: number; bottom: number; cols: number; rows: number; data: ArrayLike<number> };

/**
 * Marching squares. Values below `level` are ink. `size` is the distance
 * between nodes. The nodes on the border of the grid have to be outside.
 */
export function edges({ left, bottom, cols, rows, data }: Grid, size: number, level = 0): number[][] {
  // Every crossing of a grid line belongs to two squares: it ends a piece in one and begins one in the other.
  const next = new Int32Array(cols * rows * 2).fill(-1);
  const starts: number[] = [];
  for (let row = 0; row < rows - 1; row += 1) {
    for (let col = 0; col < cols - 1; col += 1) {
      const at = row * cols + col;
      const a = data[at] < level;
      const b = data[at + 1] < level;
      const c = data[at + cols + 1] < level;
      const d = data[at + cols] < level;
      const kind = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
      if (kind === 0 || kind === 15) continue;
      const south = at * 2;
      const east = (at + 1) * 2 + 1;
      const north = (at + cols) * 2;
      const west = at * 2 + 1;
      const link = (from: number, to: number) => {
        next[from] = to;
        starts.push(from);
      };
      switch (kind) {
        case 1: link(south, west); break;
        case 2: link(east, south); break;
        case 3: link(east, west); break;
        case 4: link(north, east); break;
        case 6: link(north, south); break;
        case 7: link(north, west); break;
        case 8: link(west, north); break;
        case 9: link(south, north); break;
        case 11: link(east, north); break;
        case 12: link(west, east); break;
        case 13: link(south, east); break;
        case 14: link(west, south); break;
        default: {
          // Two opposite corners: the middle decides whether they touch.
          const joined = (data[at] + data[at + 1] + data[at + cols] + data[at + cols + 1]) / 4 < level;
          if (kind === 5) {
            if (joined) {
              link(south, east);
              link(north, west);
            } else {
              link(south, west);
              link(north, east);
            }
          } else if (joined) {
            link(west, south);
            link(east, north);
          } else {
            link(east, south);
            link(west, north);
          }
        }
      }
    }
  }
  const loops: number[][] = [];
  for (const first of starts) {
    if (next[first] < 0) continue;
    const loop: number[] = [];
    let crossing = first;
    while (next[crossing] >= 0) {
      const at = crossing >> 1;
      const col = at % cols;
      const row = (at - col) / cols;
      const upwards = crossing & 1;
      const from = data[at];
      const to = data[upwards ? at + cols : at + 1];
      const t = (level - from) / (to - from);
      loop.push(left + (col + (upwards ? 0 : t)) * size, bottom + (row + (upwards ? t : 0)) * size);
      const following = next[crossing];
      next[crossing] = -1;
      crossing = following;
    }
    if (loop.length >= 6) loops.push(loop);
  }
  return loops;
}

/** Drops dust: outer edges and holes that enclose less than so many square units. */
export function withoutDust(loops: readonly Loop[], ink = 260, hole = 160): Loop[] {
  return loops.filter((loop) => {
    const area = doubleArea(loop) / 2;
    return area >= ink || area <= -hole;
  });
}
