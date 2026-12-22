// Turns what a mouse, a finger, a pen or the arrow keys do into one stroke.
import type { Pen } from "@/engine/marks";
import { pressureFrom } from "@/engine/stroke";
import type { Stroke } from "@/engine/letter";

type Sample = { x: number; y: number; time: number; pressure: number | null };

/** Collects the points of a stroke while it is being drawn. Coordinates are font units. */
export class Wet {
  private points: number[] = [];
  private last: Sample | null = null;
  constructor(
    private readonly pen: Pen,
    private readonly erase: boolean,
  ) {}

  /** `pressure` is null for hands without a pressure sensor: then the speed stands in for it. */
  add(sample: Sample): void {
    const before = this.last;
    if (before && Math.hypot(sample.x - before.x, sample.y - before.y) < 0.6) return;
    const past = this.points.at(-1) ?? 0.5;
    const pressure = sample.pressure ?? (before ? pressureFrom(Math.hypot(sample.x - before.x, sample.y - before.y), Math.max(1, sample.time - before.time), past) : 0.5);
    this.points.push(sample.x, sample.y, Math.min(1, Math.max(0, pressure)));
    this.last = sample;
  }

  get empty(): boolean {
    return !this.points.length;
  }

  /** The stroke so far. A new object every time, because lines are remembered by stroke. */
  stroke(): Stroke {
    return { ...this.pen, points: this.points.map((value, at) => Math.round(value * (at % 3 === 2 ? 100 : 10)) / (at % 3 === 2 ? 100 : 10)), ...(this.erase ? { erase: true } : {}) };
  }
}
