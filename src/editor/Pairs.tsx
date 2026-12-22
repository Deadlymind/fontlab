"use client";
// The sample text with the white between its letters. Every white can be dragged.
import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { type Face, type Glyph, kernBetween, pairOf, setLine, together } from "@/engine/face";
import { limits } from "@/engine/project";
import { wrapped } from "@/engine/proof";
import { pathData } from "@/engine/vector";
import { whiteBetween } from "@/engine/white";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useDesk } from "./useDesk";
import { isDrawn, spacedText, withPair } from "./work";

const within = (value: number) => Math.min(limits.kern[1], Math.max(limits.kern[0], Math.round(value)));
export const signed = (value: number) => (value > 0 ? `+${value}` : String(value).replace("-", "\u2212"));

export function Pairs({ face, size, picked, onPick }: { face: Face; size: number; picked: string | null; onPick: (pair: string) => void }) {
  useLocale();
  const { work, change } = useDesk();
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; pair: string; x: number; from: number } | null>(null);
  const [room, setRoom] = useState(900);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const watcher = new ResizeObserver(([{ contentRect }]) => setRoom(contentRect.width));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);

  const lines = useMemo(() => {
    const paths = new Map<Glyph, string>();
    const pathOf = (glyph: Glyph) => {
      const path = paths.get(glyph) ?? pathData(together(glyph.pieces).contours);
      paths.set(glyph, path);
      return path;
    };
    return wrapped(face, spacedText(work.text, face.glyphs, Object.keys(work.letters).filter((character) => isDrawn(work.letters[character]))), size, room)
      .filter(Boolean)
      .map((line) => {
        const { glyphs, width } = setLine(face, line);
        const middles = glyphs.map(({ glyph, x }) => x + glyph.advance / 2);
        return {
          line,
          width,
          letters: glyphs.map(({ glyph, x }) => ({ x, path: pathOf(glyph) })),
          pairs: glyphs.slice(1).flatMap((after, at) => {
            const before = glyphs[at];
            const pair = pairOf(face, before.glyph.character, after.glyph.character);
            if (!pair) return [];
            return [{ at, pair, shown: before.glyph.character + after.glyph.character, kern: after.kern, white: whiteBetween(before, after, work.spacing.space), from: middles[at], to: middles[at + 1] }];
          }),
        };
      });
  }, [face, work.text, work.letters, work.spacing.space, size, room]);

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
  const down = (event: PointerEvent<SVGRectElement>, pair: string) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, pair, x: event.clientX, from: kernNow(pair) };
    onPick(pair);
  };
  const move = (event: PointerEvent<SVGRectElement>) => {
    const now = drag.current;
    if (now?.pointer !== event.pointerId) return;
    const by = ((event.clientX - now.x) / size) * 1000;
    if (Math.abs(event.clientX - now.x) > 2) set(now.pair, now.from + by);
  };
  const up = (event: PointerEvent<SVGRectElement>) => {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  };

  return (
    <div ref={box} className="pairs" translate="no" data-user-content="">
      {lines.map(({ line, width, letters, pairs }, row) => (
        // biome-ignore lint/a11y/noSvgWithoutTitle: the sliders inside have their own names
        <svg key={`${row} ${line}`} viewBox={`0 -800 ${Math.max(1, width)} 1080`} style={{ width: `${(width / 1000) * size}px`, height: `${size * 1.08}px` }}>
          {pairs.map(({ at, pair, white, kern }) => (
            <path key={at} className="pairs-white" d={white.path} data-moved={kern !== 0} data-own={pair in work.spacing.pairs} data-picked={pair === picked} />
          ))}
          {letters.map(({ path, x }, at) => (
            <path key={at} className="pairs-ink" d={path} transform={`translate(${x} 0)`} />
          ))}
          {pairs.map(({ at, pair, shown, kern, from, to }) => (
            <rect
              key={at}
              className="pairs-hold"
              x={from}
              y={-800}
              width={Math.max(1, to - from)}
              height={1080}
              role="slider"
              tabIndex={0}
              aria-label={t("Space between {first} and {second}", { first: [...shown][0], second: [...shown][1] })}
              aria-valuemin={limits.kern[0]}
              aria-valuemax={limits.kern[1]}
              aria-valuenow={kern}
              onFocus={() => onPick(pair)}
              onKeyDown={(event) => press(event, pair)}
              onPointerDown={(event) => down(event, pair)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
            />
          ))}
        </svg>
      ))}
    </div>
  );
}
