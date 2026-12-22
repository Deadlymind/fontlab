import { expect, it } from "vitest";
import { inSlices, unlessStopped } from "./slices";

function* counting(to: number): Generator<number, string> {
  for (let at = 1; at <= to; at += 1) {
    const until = performance.now() + 1;
    while (performance.now() < until);
    yield at;
  }
  return "done";
}

it("runs to the end and reports on the way", async () => {
  const steps: number[] = [];
  expect(await inSlices(counting(20), { budget: 3, onStep: (step) => steps.push(step) })).toBe("done");
  expect(steps.length).toBeGreaterThan(2);
  expect(steps.length).toBeLessThan(20);
  expect(steps).toEqual([...steps].sort((a, b) => a - b));
});

it("stops when it is told to", async () => {
  const stop = new AbortController();
  let last = 0;
  const work = inSlices(counting(500), {
    budget: 2,
    signal: stop.signal,
    onStep: (step) => {
      last = step;
      if (step > 5) stop.abort();
    },
  });
  const error = await work.then(() => null, (reason: unknown) => reason);
  expect(error instanceof DOMException && error.name).toBe("AbortError");
  expect(last).toBeLessThan(40);
  expect(() => unlessStopped(error)).not.toThrow();
  expect(() => unlessStopped(new Error("other"))).toThrow("other");
});
