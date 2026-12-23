// From what the hand did to the line it meant: evenly spaced points, without
// the wobble of a mouse, but with every real corner kept.

/** How far apart the points of a cleaned line are, in font units. */
export const spacing = 7;

/** Points nearer than this say nothing new. */
const tooClose = 1.5;

/** The length of a line of x, y, pressure triplets. */
export function lengthOf(line: readonly number[]): number {
  let sum = 0;
  for (let at = 3; at < line.length; at += 3) sum += Math.hypot(line[at] - line[at - 3], line[at + 1] - line[at - 2]);
  return sum;
}

/** Points at equal distances along the line, first and last included. */
export function resample(raw: readonly number[], step = spacing): number[] {
  const line = raw.slice(0, 3);
  for (let at = 3; at < raw.length; at += 3) {
    const last = line.length - 3;
    if (Math.hypot(raw[at] - line[last], raw[at + 1] - line[last + 1]) >= tooClose || at === raw.length - 3) line.push(raw[at], raw[at + 1], raw[at + 2]);
  }
  const length = lengthOf(line);
  if (length < tooClose) return line.slice(0, 3);
  const count = Math.max(1, Math.round(length / step));
  const even = length / count;
  const out = line.slice(0, 3);
  let travelled = 0;
  for (let at = 3, wanted = even; at < line.length; at += 3) {
    const part = Math.hypot(line[at] - line[at - 3], line[at + 1] - line[at - 2]);
    while (part > 0 && wanted <= travelled + part + 1e-9 && out.length < count * 3) {
      const t = (wanted - travelled) / part;
      for (let axis = 0; axis < 3; axis += 1) out.push(line[at - 3 + axis] + (line[at + axis] - line[at - 3 + axis]) * t);
      wanted += even;
    }
    travelled += part;
  }
  out.push(...line.slice(-3));
  return out;
}

/** Turns that differ by less than this, in radians, count as equal: the same corner may not come out differently because the letter moved. */
const alike = 1e-6;
/** Where the line turns sharply on purpose. Indexes of points, ends included. */
export function corners(line: readonly number[], reach = 4, sharp = 0.96): number[] {
  const count = line.length / 3;
  const turn = (index: number) => {
    if (index < 2 || index > count - 3) return 0;
    const back = Math.max(0, index - reach) * 3;
    const ahead = Math.min(count - 1, index + reach) * 3;
    const at = index * 3;
    const before = Math.atan2(line[at + 1] - line[back + 1], line[at] - line[back]);
    const after = Math.atan2(line[ahead + 1] - line[at + 1], line[ahead] - line[at]);
    const angle = Math.abs(after - before);
    return angle > Math.PI ? 2 * Math.PI - angle : angle;
  };
  const found = [0];
  for (let index = 2; index < count - 2; index += 1) {
    const here = turn(index);
    if (here < sharp) continue;
    let best = true;
    for (let near = -reach; near <= reach && best; near += 1) {
      const other = turn(index + near);
      best = other < here - alike || (other < here + alike && near >= 0);
    }
    if (best) found.push(index);
  }
  if (count > 1) found.push(count - 1);
  return found;
}

/**
 * The line the pen should follow. `smooth` is how much wobble to take out, in
 * font units: about 0 (as drawn) to 60 (long, calm curves).
 */
export function centreLine(raw: readonly number[], smooth: number): number[] {
  const line = resample(raw);
  const count = line.length / 3;
  if (count < 4 || smooth <= 0) return line;
  const out = [...line];
  const spread = smooth / spacing;
  const stops = corners(line);
  for (let part = 1; part < stops.length; part += 1) {
    const first = stops[part - 1];
    const last = stops[part];
    for (let index = first + 1; index < last; index += 1) {
      // The window gets narrower towards an end or a corner, so those stay where they are.
      const room = Math.min(index - first, last - index);
      const reach = Math.min(room, Math.ceil(spread * 2.5));
      const width = Math.min(spread, reach / 2.5 + 0.3);
      let weights = 0;
      const sums = [0, 0, 0];
      for (let near = -reach; near <= reach; near += 1) {
        const weight = Math.exp((-near * near) / (2 * width * width));
        weights += weight;
        for (let axis = 0; axis < 3; axis += 1) sums[axis] += line[(index + near) * 3 + axis] * weight;
      }
      for (let axis = 0; axis < 3; axis += 1) out[index * 3 + axis] = sums[axis] / weights;
    }
  }
  return out;
}

/**
 * How hard a pen without a pressure sensor seems to press: slow is heavy,
 * fast is light. Distance in font units, time in milliseconds.
 */
export function pressureFrom(distance: number, time: number, before: number): number {
  const speed = distance / Math.max(1, time);
  const wanted = Math.min(1, Math.max(0.15, 1.05 - speed * 0.22));
  return before + (wanted - before) * 0.25;
}
