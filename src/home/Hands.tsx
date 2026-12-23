"use client";
// What the front page knows about the visitor's letter. It turns the drawn a
// into a font and swaps it into every line that is set in the hand.
import { createContext, type ReactNode, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { casting, type Face, usualSpacing } from "@/engine/face";
import { quickTyping } from "@/engine/fontfile";
import { type Letter, outlineOf } from "@/engine/letter";
import { inSlices, unlessStopped } from "@/engine/slices";
import { starter } from "@/engine/starter";
import { formsOfA } from "@/hand/covers";
import { families, install, uninstall } from "@/hand/install";
import { useHistory } from "@/kit";
import { useLocale } from "@/use-locale";

type Hands = {
  /** The drawn a. Empty while it is missing. */
  readonly mine: Letter;
  readonly drawn: boolean;
  /** How many letters on the page come from it. */
  readonly count: number;
  readonly change: (next: Letter) => void;
  readonly undo: () => void;
  readonly canUndo: boolean;
  /** The house alphabet with the visitor's a, or without any. It follows a moment later, so that no pen has to wait. */
  readonly letters: Readonly<Record<string, Letter>>;
};
const Context = createContext<Hands | null>(null);

export function useHands(): Hands {
  const hands = useContext(Context);
  if (!hands) throw new Error("useHands needs <HandsProvider>");
  return hands;
}

const none: Letter = [];
const highlight = "mine";

/** Every a in the texts that are set in the hand. */
function places(root: HTMLElement): { element: HTMLElement; ranges: Range[] }[] {
  return [...root.querySelectorAll<HTMLElement>(".hand")].flatMap((element) => {
    const ranges: Range[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const found of (node.nodeValue ?? "").matchAll(formsOfA)) {
        const range = document.createRange();
        range.setStart(node, found.index);
        range.setEnd(node, found.index + found[0].length);
        ranges.push(range);
      }
    }
    // Lines for other screen sizes and for screen readers do not count.
    return ranges.length && element.getClientRects().length ? [{ element, ranges }] : [];
  });
}

export function HandsProvider({ children }: { children: ReactNode }) {
  const lang = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const { value: mine, set, undo, canUndo } = useHistory<Letter>(none);
  const [count, setCount] = useState(0);
  const last = useRef<Face>(undefined);
  const drawn = useMemo(() => outlineOf(mine) !== null, [mine]);
  const letters = useMemo(() => {
    const { a, ...others } = starter();
    return drawn ? { ...others, a: mine } : others;
  }, [mine, drawn]);
  const calm = useDeferredValue(letters);

  // The other 86 letters are ready before the visitor has finished the first one.
  useEffect(() => {
    const stop = new AbortController();
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 400));
    idle(() => {
      if (stop.signal.aborted) return;
      inSlices(casting(starter(), usualSpacing), { signal: stop.signal, budget: 5 })
        .then((face) => {
          last.current ??= face;
        })
        .catch(unlessStopped);
    });
    return () => stop.abort();
  }, []);

  /** Colours the new letters, nearest first when `slowly`. */
  const reveal = useCallback((slowly: boolean) => {
    const page = root.current;
    if (!page) return () => undefined;
    const found = places(page);
    setCount(found.reduce((sum, { ranges }) => sum + ranges.length, 0));
    const marks = typeof Highlight === "undefined" ? null : new Highlight();
    if (marks) CSS.highlights.set(highlight, marks);
    const calm = !slowly || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timers = found.map(({ element, ranges }, at) =>
      window.setTimeout(
        () => {
          element.dataset.own = "";
          for (const range of ranges) marks?.add(range);
        },
        calm ? 0 : Math.min(at * 70, 700),
      ),
    );
    return () => timers.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    const page = root.current;
    if (!page) return;
    if (!drawn) {
      uninstall(families.own);
      for (const element of page.querySelectorAll<HTMLElement>("[data-own]")) delete element.dataset.own;
      if (typeof Highlight !== "undefined") CSS.highlights.delete(highlight);
      setCount(0);
      return;
    }
    const stop = new AbortController();
    let quit: () => void = () => undefined;
    const first = !page.querySelector("[data-own]");
    inSlices(casting(letters, usualSpacing, 1, last.current), { signal: stop.signal, budget: 12 })
      .then(async (face) => {
        last.current = face;
        await install(families.own, await inSlices(quickTyping(face, families.own), { signal: stop.signal, budget: 12 }), stop.signal);
        quit = reveal(first);
      })
      .catch(unlessStopped);
    return () => {
      stop.abort();
      quit();
    };
  }, [letters, drawn, reveal]);

  // Another language brings other texts, a moment after it was chosen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the language is what changes the texts
  useEffect(() => {
    if (!drawn) return;
    const timer = window.setTimeout(() => reveal(false), 300);
    return () => clearTimeout(timer);
  }, [lang, reveal]);

  const value = useMemo<Hands>(() => ({ mine, drawn, count, change: (next) => set(next), undo, canUndo, letters: calm }), [mine, drawn, count, set, undo, canUndo, calm]);
  return (
    <Context value={value}>
      <div ref={root} className="home">
        {children}
      </div>
    </Context>
  );
}
