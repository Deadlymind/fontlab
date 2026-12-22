// Straightening: what a flat sheet looks like from any angle, and back.

/** Nine numbers that take a point of one plane to a point of another. */
export type Plane = readonly number[];

/** The plane that takes four points to four others. */
export function planeFrom(from: readonly (readonly [number, number])[], to: readonly (readonly [number, number])[]): Plane | null {
  const rows: number[][] = [];
  from.forEach(([x, y], at) => {
    const [u, v] = to[at];
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  // Gaussian elimination, with the largest pivot first.
  for (let col = 0; col < 8; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < 8; row += 1) if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row;
    if (Math.abs(rows[pivot][col]) < 1e-9) return null;
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    for (let row = 0; row < 8; row += 1) {
      if (row === col) continue;
      const factor = rows[row][col] / rows[col][col];
      for (let at = col; at < 9; at += 1) rows[row][at] -= factor * rows[col][at];
    }
  }
  return [...rows.map((row, at) => row[8] / row[at]), 1];
}

export function through([a, b, c, d, e, f, g, h, i]: Plane, x: number, y: number): [number, number] {
  const w = g * x + h * y + i;
  return [(a * x + b * y + c) / w, (d * x + e * y + f) / w];
}

export function reverse([a, b, c, d, e, f, g, h, i]: Plane): Plane {
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
}
