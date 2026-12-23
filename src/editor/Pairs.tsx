"use client";
// The sample text with the white between its letters. Every white can be dragged.
import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Face, type Glyph, kernBetween, pairOf, type Placed, setLine, together } from "@/engine/face";
import { limits } from "@/engine/project";
import { wrapped } from "@/engine/proof";
import { pathData } from "@/engine/vector";
import { whiteBetween } from "@/engine/white";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useDesk } from "./useDesk";
import { isDrawn, spacedText, withPair } from "./work";

/** A line of text reaches this far above its red line, and the next one follows after this much, in font units. */
const above = 800;
const tall = 1080;
/** So many lines above and below the ones in sight are there too, for the Tab key and for a quick thumb. */
const spare = 2;

const within = (value: number) => Math.min(limits.kern[1], Math.max(limits.kern[0], Math.round(value)));
export const signed = (value: number) => (value > 0 ? `+${value}` : String(value).replace("-", "\u2212"));

export function Pairs({ face, size, picked, onPick }: { face: Face; size: number; picked: string | null; onPick: (pair: string) => void }) {
  useLocale();
  const { work, change } = useDesk();
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; pair: string; x: number; from: number } | null>(null);
  const [room, setRoom] = useState(900);
  // Only the lines in sight are on the page: a long text has thousands of letters.
  const [[from, to], setSight] = useState<readonly [number, number]>([0, 6]);
  /** The white that somebody holds or has reached with the keyboard. It stays, wherever the page is scrolled to. */
  const [held, hold] = useState<number | null>(null);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const watcher = new ResizeObserver(([{ contentRect }]) => setRoom(contentRect.width));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);
  useLayoutEffect(() => {
    const element = box.current;
    const frame = element?.parentElement;
    if (!element || !frame) return;
    const line = (tall / 1000) * size;
    const look = () => {
      const { top } = element.getBoundingClientRect();
      const band = frame.getBoundingClientRect();
      const first = Math.max(0, Math.floor((Math.max(0, band.top) - top) / line) - spare);
      const last = Math.max(first, Math.ceil((Math.min(window.innerHeight, band.bottom) - top) / line) + spare);
      setSight((now) => (now[0] === first && now[1] === last ? now : [first, last]));
    };
    look();
    const watcher = new ResizeObserver(look);
    watcher.observe(element);
    watcher.observe(frame);
    // The band scrolls, and on a phone the page does too.
    window.addEventListener("scroll", look, { capture: true, passive: true });
    return () => {
      watcher.disconnect();
      window.removeEventListener("scroll", look, { capture: true });
    };
  }, [size]);

  // Every letter has a number that does not depend on where the lines break. So the white that somebody
  // holds or has reached with the keyboard stays the same element when its word moves to the next line.
  const { standing, wide, high } = useMemo(() => {
    const lines = wrapped(face, spacedText(work.text, face.glyphs, Object.keys(work.letters).filter((character) => isDrawn(work.letters[character]))), size, room)
      .filter(Boolean)
      .map((line) => setLine(face, line));
    return {
      standing: lines
        .flatMap(({ glyphs }, row) => glyphs.map((placed, at) => ({ placed, after: glyphs.at(at + 1), row })))
        .filter(({ placed }) => placed.glyph.character !== " ")
        .map((one, number) => ({ ...one, number })),
      wide: Math.max(1, ...lines.map(({ width }) => width)),
      high: Math.max(1, lines.length) * tall,
    };
  }, [face, work.text, work.letters, size, room]);
  const { letters, pairs } = useMemo(() => {
    const paths = new Map<Glyph, string>();
    const pathOf = (glyph: Glyph) => {
      const path = paths.get(glyph) ?? pathData(together(glyph.pieces).contours);
      paths.set(glyph, path);
      return path;
    };
    // Seen from the letter before it, a pair looks the same wherever it stands.
    const whites = new Map<string, string>();
    const whiteOf = (before: Placed, after: Placed) => {
      const name = `${before.glyph.character}${after.glyph.character}${after.kern}`;
      const path = whites.get(name) ?? whiteBetween({ ...before, x: 0 }, { ...after, x: after.x - before.x }, work.spacing.space).path;
      whites.set(name, path);
      return path;
    };
    const seen = standing.filter(({ row, number }) => (row >= from && row <= to) || number === held);
    return {
      letters: seen.map(({ placed, row, number }) => ({ number, x: placed.x, y: row * tall, path: pathOf(placed.glyph) })),
      pairs: seen.flatMap(({ placed, after, row, number }) => {
        const pair = after ? pairOf(face, placed.glyph.character, after.glyph.character) : null;
        if (!after || !pair) return [];
        const start = placed.x + placed.glyph.advance / 2;
        return [{ number, pair, shown: placed.glyph.character + after.glyph.character, kern: after.kern, white: whiteOf(placed, after), x: placed.x, y: row * tall, start, end: after.x + after.glyph.advance / 2 }];
      }),
    };
  }, [face, standing, work.spacing.space, from, to, held]);

  const set = (pair: string, value: number) => change((now) => withPair(now, pair, within(value)), `pair ${pair}`);
  const kernNow = (pair: string) => {
    const [first, second] = [...pair];
    return work.spacing.pairs[pair] ?? kernBetween(face, first, second);
  };
  const press = (event: KeyboardEvent, pair: string) => {
    const by = event.shiftKey ? 20 : 4;
    const way = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
    if (way) set(pair, kernNow(pair) + way * by);
    else if (event.key === "Delete" || event.key === "Backspace") change((now) => withPair(now, pair, null));
    else return;
    event.preventDefault();
    onPick(pair);
  };
  const down = (event: PointerEvent<SVGRectElement>, pair: string, number: number) => {
    if (event.button !== 0) return;
    hold(number);
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, pair, x: event.clientX, from: kernNow(pair) };
    onPick(pair);
  };
  const move = (event: PointerEvent<SVGRectElement>) => {
    const now = drag.current;
    if (now?.pointer !== event.pointerId || !event.buttons) return;
    const by = ((event.clientX - now.x) / size) * 1000;
    if (Math.abs(event.clientX - now.x) > 2) set(now.pair, now.from + by);
  };
  const up = (event: PointerEvent<SVGRectElement>) => {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  };

  return (
    <div ref={box} className="pairs" translate="no" data-user-content="">
      {/* biome-ignore lint/a11y/noSvgWithoutTitle: the sliders inside have their own names */}
      <svg viewBox={`0 ${-above} ${wide} ${high}`} style={{ width: `${(wide / 1000) * size}px`, height: `${(high / 1000) * size}px` }}>
        {pairs.map(({ number, pair, white, kern, x, y }) => (
          <path key={number} className="pairs-white" d={white} transform={`translate(${x} ${y})`} data-moved={kern !== 0} data-own={pair in work.spacing.pairs} data-picked={pair === picked} />
        ))}
        {letters.map(({ number, path, x, y }) => (
          <path key={number} className="pairs-ink" d={path} transform={`translate(${x} ${y})`} />
        ))}
        {pairs.map(({ number, pair, shown, kern, start, end, y }) => (
          <rect
            key={number}
            className="pairs-hold"
            x={start}
            y={y - above}
            width={Math.max(1, end - start)}
            height={tall}
            role="slider"
            tabIndex={0}
            aria-label={t("Space between {first} and {second}", { first: [...shown][0], second: [...shown][1] })}
            aria-valuemin={limits.kern[0]}
            aria-valuemax={limits.kern[1]}
            aria-valuenow={kern}
            onFocus={() => {
              hold(number);
              onPick(pair);
            }}
            onKeyDown={(event) => press(event, pair)}
            onPointerDown={(event) => down(event, pair, number)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          />
        ))}
      </svg>
    </div>
  );
}
