// Long work in short slices, so that the page keeps answering while it runs.

/** Lets the browser paint and take input before the next slice. */
export const breathe = (): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(0);
  });

type Options<Step> = {
  /** Called after every slice with the latest step. */
  onStep?: (step: Step) => void;
  signal?: AbortSignal;
  /** Milliseconds in one go. */
  budget?: number;
};

/** Runs a generator to its end. Rejects with an AbortError once the signal says stop. */
export async function inSlices<Step, Result>(work: Generator<Step, Result>, { onStep, signal, budget = 8 }: Options<Step> = {}): Promise<Result> {
  for (;;) {
    signal?.throwIfAborted();
    const until = performance.now() + budget;
    let step = work.next();
    while (!step.done && performance.now() < until) step = work.next();
    if (step.done) return step.value;
    onStep?.(step.value);
    await breathe();
  }
}

/** Swallows only the error of work that was stopped on purpose. */
export function unlessStopped(error: unknown): void {
  if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
}
