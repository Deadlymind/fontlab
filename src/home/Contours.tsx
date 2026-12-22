"use client";
// How a pen stroke turns into the outline of a glyph, with the engine's real numbers.
import { type CSSProperties, useMemo, useState } from "react";
import { fieldOf, isStroke, type Letter, lineOf, loopsOf, outlineOf, type Stroke } from "@/engine/letter";
import { starterLetter } from "@/engine/starter";
import { type Contour, loopData, pathData } from "@/engine/vector";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useHands } from "./Hands";

/** Where each stage of the slider ends. */
const stages = [30, 58, 78, 100] as const;

/** The first `part` of all strokes together, by the number of points. */
function upTo(letter: Letter, part: number): Letter {
  const strokes = letter.filter(isStroke);
  const all = strokes.reduce((sum, stroke) => sum + lineOf(stroke).length / 3, 0);
  let left = Math.ceil(all * part);
  const out: Stroke[] = [];
  for (const stroke of strokes) {
    const line = lineOf(stroke);
    if (left <= 0) break;
    out.push(left * 3 >= line.length ? stroke : { ...stroke, smooth: 0, points: line.slice(0, Math.max(1, left) * 3) });
    left -= line.length / 3;
  }
  return out;
}

/** Straight lines from the points of a contour to the handles that bend it. */
function handles(contours: readonly Contour[]): { lines: string; ends: [number, number][]; points: [number, number][] } {
  let lines = "";
  const ends: [number, number][] = [];
  const points: [number, number][] = [];
  for (const contour of contours) {
    const last = contour[contour.length - 1];
    let [x, y] = last.slice(-2);
    contour.forEach((entry, at) => {
      const [nx, ny] = entry.slice(-2);
      if (at && entry.length === 6) {
        const [x1, y1, x2, y2] = entry;
        lines += `M${x} ${-y}L${x1} ${-y1}M${nx} ${-ny}L${x2} ${-y2}`;
        ends.push([x1, -y1], [x2, -y2]);
      }
      points.push([nx, -ny]);
      [x, y] = [nx, ny];
    });
  }
  return { lines, ends, points };
}

export function Contours() {
  useLocale();
  const { mine, drawn } = useHands();
  const [at, setAt] = useState(100);
  const facts = useMemo(() => {
    const letter = drawn ? mine : starterLetter("a");
    const field = fieldOf(letter);
    const loops = field ? loopsOf(field) : [];
    const contours = outlineOf(letter)?.contours ?? [];
    return {
      letter,
      loops,
      contours,
      ...handles(contours),
      dots: letter.filter(isStroke).flatMap((stroke) => {
        const line = lineOf(stroke);
        return Array.from({ length: line.length / 3 }, (_, index): [number, number] => [line[index * 3], -line[index * 3 + 1]]);
      }),
      box: outlineOf(letter)?.box ?? { left: 285, right: 715, bottom: 0, top: 470 },
    };
  }, [mine, drawn]);
  const stage = stages.findIndex((end) => at <= end);
  const inked = useMemo(() => {
    if (at <= stages[0] || at > stages[1]) return null;
    const field = fieldOf(upTo(facts.letter, (at - stages[0]) / (stages[1] - stages[0])));
    return field ? loopData(loopsOf(field)) : "";
  }, [at, facts]);
  const edge = useMemo(() => facts.loops.flatMap((loop) => Array.from({ length: loop.length / 2 }, (_, index): [number, number] => [loop[index * 2], -loop[index * 2 + 1]])), [facts]);
  const share = (from: number, to: number) => Math.min(1, Math.max(0, (at - from) / (to - from)));

  // A square around the letter, whatever its shape.
  const side = Math.max(facts.box.right - facts.box.left, facts.box.top - facts.box.bottom) + 110;
  const [cx, cy] = [(facts.box.left + facts.box.right) / 2, -(facts.box.top + facts.box.bottom) / 2];
  const dotsShown = facts.dots.slice(0, Math.ceil(facts.dots.length * share(0, stages[0])));
  const edgeShown = edge.slice(0, Math.ceil(edge.length * share(stages[1], stages[2])));
  const last = share(stages[2], stages[3]);
  const steps = [
    { title: plural(facts.dots.length, "Your pen leaves {count} point.", "Your pen leaves {count} points."), text: t("The wobble of a mouse or a tired hand is taken out. Corners stay corners.") },
    { title: t("The nib follows them."), text: t("Brush, marker or fine liner: the ink is only laid now, so you can change the pen after you have drawn.") },
    { title: plural(edge.length, "The edge is measured in {count} place.", "The edge is measured in {count} places."), text: t("Strokes that cross melt into one shape, so no lines show through in print.") },
    { title: plural(facts.points.length, "{count} point is enough.", "{count} points are enough."), text: t("Curves replace all the small steps. This is the outline that goes into the font file.") },
  ];
  return (
    <section className="contours">
      <div className="contours-sheet">
        <svg viewBox={`${cx - side / 2} ${cy - side / 2} ${side} ${side}`} role="img" aria-label={t("The letter a, as {stage}", { stage: steps[stage].title })}>
          <path className="contours-ink" style={{ opacity: at <= stages[0] ? 0 : at <= stages[1] ? 1 : 1 - last * 0.72 }} d={inked ?? loopData(facts.loops)} />
          {at <= stages[1] ? dotsShown.map(([x, y]) => <circle key={`${x} ${y}`} className="contours-dot" cx={x} cy={y} r={2.6} />) : null}
          {at > stages[1] && last < 1 ? <g style={{ opacity: 1 - last }}>{edgeShown.map(([x, y]) => <circle key={`${x} ${y}`} className="contours-step" cx={x} cy={y} r={1.5} />)}</g> : null}
          {last > 0 ? (
            <g style={{ opacity: last }}>
              <path className="contours-line" d={pathData(facts.contours)} />
              <path className="contours-handles" d={facts.lines} />
              {facts.ends.map(([x, y], index) => (
                <circle key={index} className="contours-end" cx={x} cy={y} r={3.4} />
              ))}
              {facts.points.map(([x, y], index) => (
                <rect key={index} className="contours-point" x={x - 5} y={y - 5} width={10} height={10} />
              ))}
            </g>
          ) : null}
        </svg>
      </div>
      <div className="contours-text">
        <h2 className="hand">From a stroke to an outline</h2>
        <input className="contours-slider" type="range" min={0} max={100} value={at} aria-label={t("Stage")} aria-valuetext={steps[stage].title} style={{ "--at": `${at}%` } as CSSProperties} onChange={(event) => setAt(Number(event.currentTarget.value))} />
        <ol className="contours-steps">
          {steps.map(({ title, text }, index) => (
            <li key={index} aria-current={index === stage ? "step" : undefined}>
              <button type="button" data-user-content="" onClick={() => setAt(stages[index])}>
                <strong>{title}</strong>
                <span>{text}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
