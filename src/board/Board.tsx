"use client";
// The drawing field, used by the front page and the editor. Everything is
// measured in font units; how large the field is on screen does not matter.
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { markerTip } from "@/engine/field";
import { guides, type Letter, live, middle, outlineOf, partAt, type Stroke } from "@/engine/letter";
import type { Pen } from "@/engine/marks";
import { type Box, loopData, pathData } from "@/engine/vector";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { Wet } from "./ink";
import "./board.css";

export type Tool = "draw" | "erase" | "move";

type Props = {
  letter: Letter;
  pen: Pen;
  tool?: Tool;
  /** The part of the drawing board to show, in font units. */
  view: Box;
  /** Name for screen readers. */
  label: string;
  onStroke: (stroke: Stroke) => void;
  /** With the tool "move": the part that was touched, or -1. */
  onPick?: (part: number, more: boolean) => void;
  /** With the tool "move": Space asks for the next part. */
  onNext?: () => void;
  onMove?: (dx: number, dy: number, byKey?: boolean) => void;
  /** With the tool "move": upright lines beside the letter that can be dragged, by their place. */
  grips?: readonly number[];
  onGrip?: (which: number, dx: number) => void;
  /** SVG under and over the ink. y points down, as in every SVG: font units times -1. */
  under?: ReactNode;
  over?: ReactNode;
  children?: ReactNode;
  className?: string;
};

/** What the arrow keys do on the board, for people who come here with the keyboard. */
export const boardHelp = (tool: Tool): string =>
  tool === "move" ? t("Space picks the next stroke. Arrow keys move it, or the whole letter, with Shift in larger steps.") : t("Arrow keys move the brush. Hold Shift for larger steps. Space draws.");

const ways: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** For so many milliseconds after a pen was near, a touch is taken for the hand that holds it. */
const resting = 1500;

/** The outline of the pen's tip, standing at 0, 0. */
function tipShape({ pen, width, angle }: Pen, tool: Tool): string {
  const round = (radius: number) => `M${-radius} 0a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0Z`;
  if (pen !== "marker" || tool === "erase") return round(width / 2);
  const { long, thick } = markerTip(width);
  const turn = (-angle * Math.PI) / 180;
  const at = (x: number, y: number) => `${(x * Math.cos(turn) - y * Math.sin(turn)).toFixed(1)} ${(x * Math.sin(turn) + y * Math.cos(turn)).toFixed(1)}`;
  return `M${at(-long, -thick)}L${at(long, -thick)}A${thick} ${thick} 0 0 1 ${at(long, thick)}L${at(-long, thick)}A${thick} ${thick} 0 0 1 ${at(-long, -thick)}Z`;
}

export function Board({ letter, pen, tool = "draw", view, label, onStroke, onPick, onNext, onMove, grips, onGrip, under, over, children, className = "" }: Props) {
  useLocale();
  const help = useId();
  const svg = useRef<SVGSVGElement>(null);
  const dry = useRef<SVGPathElement>(null);
  const wet = useRef<SVGPathElement>(null);
  const tip = useRef<SVGPathElement>(null);
  const frame = useRef(0);
  const drawing = useRef<{ ink: Wet; pointer: number | null; finger: boolean } | null>(null);
  const moving = useRef<{ pointer: number; x: number; y: number; grip: number } | null>(null);
  const penNear = useRef(Number.NEGATIVE_INFINITY);
  // The crosshair of the arrow keys, once they are used.
  const [cursor, setCursor] = useState<{ x: number; y: number; down: boolean } | null>(null);

  const path = useMemo(() => pathData(outlineOf(letter)?.contours ?? []), [letter]);
  const nib = useMemo(() => tipShape(pen, tool), [pen, tool]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const place = (event: { clientX: number; clientY: number }) => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return null;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: within(x, view.left, view.right), y: within(-y, view.bottom, view.top) };
  };
  /** What a pointer touches with the tool "move": a part of the letter, or one of the lines beside it. */
  const touched = (at: { x: number; y: number }, finger: boolean): { part: number; grip: number } => {
    const part = partAt(letter, at.x, at.y, finger ? 34 : 14);
    // As wide as a fingertip or the tip of an arrow, whatever size the board has.
    const reach = (finger ? 22 : 8) / (svg.current?.getScreenCTM()?.a || 1);
    return { part, grip: part < 0 && grips ? grips.findIndex((x) => Math.abs(x - at.x) < reach) : -1 };
  };
  const show = () => {
    frame.current = 0;
    const now = drawing.current;
    if (!now || !wet.current || !dry.current) return;
    wet.current.setAttribute("d", now.ink.empty ? "" : loopData(live(letter, now.ink.stroke())));
    // The eraser shows the whole letter with a bite taken out of it.
    dry.current.style.visibility = tool === "erase" && !now.ink.empty ? "hidden" : "";
  };
  const later = () => {
    frame.current ||= requestAnimationFrame(show);
  };
  const wipe = () => {
    wet.current?.setAttribute("d", "");
    if (dry.current) dry.current.style.visibility = "";
  };
  const begin = (pointer: number | null, finger = false): Wet => {
    const ink = new Wet(tool === "erase" ? { ...pen, pen: "mono" } : pen, tool === "erase");
    drawing.current = { ink, pointer, finger };
    return ink;
  };
  const drop = () => {
    drawing.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    wipe();
  };
  const end = () => {
    const now = drawing.current;
    drawing.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (!now || now.ink.empty) return wipe();
    onStroke(now.ink.stroke());
    // The finished letter is on screen by the next frame. Only then does the wet ink go.
    requestAnimationFrame(wipe);
  };

  const down = (event: PointerEvent<HTMLDivElement>) => {
    const finger = event.pointerType === "touch";
    if (event.pointerType === "pen") {
      penNear.current = event.timeStamp;
      // The hand came down before its pen. What it has done so far does not count.
      if (drawing.current?.finger) drop();
      moving.current = null;
    } else if (finger && event.timeStamp - penNear.current < resting) return;
    if (event.button !== 0 || drawing.current || moving.current) return;
    const at = place(event);
    if (!at) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setCursor(null);
    if (tool === "move") {
      const { part, grip } = touched(at, finger);
      if (grip < 0) onPick?.(part, event.shiftKey);
      moving.current = { pointer: event.pointerId, ...at, grip };
      return;
    }
    begin(event.pointerId, finger).add({ ...at, time: event.timeStamp, pressure: event.pointerType === "pen" && event.pressure ? event.pressure : null });
    later();
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "pen") penNear.current = event.timeStamp;
    const at = place(event);
    if (!at) return;
    if (tip.current && event.pointerType !== "touch") {
      tip.current.setAttribute("transform", `translate(${at.x} ${-at.y})`);
      tip.current.style.visibility = tool === "move" ? "" : "visible";
    }
    const drag = moving.current;
    if (drag && drag.pointer === event.pointerId) {
      const [dx, dy] = [Math.round(at.x - drag.x), Math.round(at.y - drag.y)];
      if (!dx && !dy) return;
      moving.current = { ...drag, x: drag.x + dx, y: drag.y + dy };
      if (drag.grip < 0) onMove?.(dx, dy);
      else if (dx) onGrip?.(drag.grip, dx);
      return;
    }
    if (tool === "move" && grips) event.currentTarget.dataset.grip = String(touched(at, false).grip >= 0);
    const now = drawing.current;
    if (!now || now.pointer !== event.pointerId) return;
    // Fast hands: the browser keeps the points between two frames.
    const all = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const one of all.length ? all : [event.nativeEvent]) {
      const point = place(one);
      if (point) now.ink.add({ ...point, time: one.timeStamp, pressure: one.pointerType === "pen" && one.pressure ? one.pressure : null });
    }
    later();
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    if (moving.current?.pointer === event.pointerId) moving.current = null;
    if (drawing.current?.pointer === event.pointerId) end();
  };
  const cancel = (event: PointerEvent<HTMLDivElement>) => {
    if (moving.current?.pointer === event.pointerId) moving.current = null;
    if (drawing.current?.pointer === event.pointerId) drop();
  };

  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const way = ways[event.key];
    if (way) {
      event.preventDefault();
      if (tool === "move") {
        const step = event.shiftKey ? 40 : 10;
        onMove?.(way[0] * step, way[1] * step, true);
        return;
      }
      const step = event.shiftKey ? 80 : 20;
      const from = cursor ?? { x: within(middle, view.left, view.right), y: guides.small - 40, down: false };
      const next = { x: within(from.x + way[0] * step, view.left, view.right), y: within(from.y + way[1] * step, view.bottom, view.top), down: from.down };
      setCursor(next);
      const now = drawing.current;
      if (now && now.pointer === null) {
        now.ink.add({ ...next, time: event.timeStamp, pressure: 0.5 });
        later();
      }
      return;
    }
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (event.repeat) return;
      if (tool === "move") return onNext?.();
      const at = cursor ?? { x: within(middle, view.left, view.right), y: guides.small - 40, down: false };
      if (drawing.current) {
        end();
        setCursor({ ...at, down: false });
      } else {
        begin(null).add({ x: at.x, y: at.y, time: event.timeStamp, pressure: 0.5 });
        setCursor({ ...at, down: true });
        later();
      }
      return;
    }
    if (event.key === "Escape" && drawing.current) {
      event.preventDefault();
      drop();
      if (cursor) setCursor({ ...cursor, down: false });
    }
  };

  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys and Space draw here
    <div
      role="application"
      aria-label={label}
      aria-describedby={help}
      tabIndex={0}
      className={`board ${className}`}
      data-tool={tool}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onPointerLeave={() => {
        if (tip.current && !drawing.current) tip.current.style.visibility = "";
      }}
      onKeyDown={press}
      onBlur={() => {
        if (drawing.current?.pointer === null) end();
        setCursor(null);
      }}
    >
      <svg ref={svg} preserveAspectRatio="xMidYMid slice" viewBox={`${view.left} ${-view.top} ${view.right - view.left} ${view.top - view.bottom}`} aria-hidden="true" focusable="false">
        {under}
        <path ref={dry} className="board-ink" d={path} />
        <path ref={wet} className="board-ink" />
        {over}
        <path ref={tip} className="board-tip" d={nib} />
        {cursor ? <path className="board-cross" data-down={cursor.down} d={`M${cursor.x - 34} ${-cursor.y}h68M${cursor.x} ${-cursor.y - 34}v68`} /> : null}
      </svg>
      {children}
      <p id={help} className="board-help">
        {boardHelp(tool)}
      </p>
      <span className="sr-only" role="status">
        {cursor ? (cursor.down ? t("Pen down") : t("Pen up")) : ""}
      </span>
    </div>
  );
}
