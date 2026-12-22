"use client";
// The left column: what the hand holds.
import { Eraser, MousePointer2, PenLine } from "lucide-react";
import { useMemo } from "react";
import type { Tool } from "@/board/Board";
import { Dial } from "@/board/Dial";
import type { PenStyle } from "@/engine/field";
import { isStroke, outlineOf } from "@/engine/letter";
import type { Pen } from "@/engine/marks";
import { pathData } from "@/engine/vector";
import { writeWays } from "@/engine/write";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useDesk } from "./useDesk";

const tools: readonly { tool: Tool; title: string; Icon: typeof PenLine }[] = [
  { tool: "draw", title: "Draw", Icon: PenLine },
  { tool: "erase", title: "Eraser", Icon: Eraser },
  { tool: "move", title: "Select", Icon: MousePointer2 },
];
const pens: readonly { pen: PenStyle; title: string }[] = [
  { pen: "mono", title: "Fine liner" },
  { pen: "brush", title: "Brush" },
  { pen: "marker", title: "Marker" },
];

/** A line written with the real pen: thin and thick, up and down, light and heavy. */
function sampleLine(pen: Pen): string {
  const [stroke] = writeWays("40,120 180,330 300,150 380,60 470,250 570,330 640,180 720,70 830,210 960,300", { ...pen, smooth: 0 });
  const points = stroke.points.map((value, at) => (at % 3 === 2 ? 0.12 + 0.86 * Math.sin((at / stroke.points.length) * Math.PI) ** 2 : value));
  return pathData(outlineOf([{ ...stroke, points }])?.contours ?? []);
}

export function Pens() {
  useLocale();
  const { tool, setTool, pen, setPen, picked, letter, inkAll, inkLetter, work, current } = useDesk();
  const lines = useMemo(() => pens.map((one) => ({ ...one, line: sampleLine({ ...pen, pen: one.pen }) })), [pen]);
  return (
    <section className="pens" aria-label={t("Pen")} data-panel="draw">
      <fieldset className="pens-tools" aria-label={t("Tools")}>
        {tools.map(({ tool: one, title, Icon }) => (
          <button key={one} type="button" aria-pressed={tool === one} onClick={() => setTool(one)}>
            <Icon size={20} aria-hidden="true" />
            {title}
          </button>
        ))}
      </fieldset>
      <fieldset className="pens-kinds">
        <legend className="sr-only">Pen</legend>
        {lines.map(({ pen: kind, title, line }) => (
          <label key={kind}>
            <input
              type="radio"
              name="pen"
              checked={pen.pen === kind}
              onChange={() => {
                setPen({ pen: kind });
                if (tool === "erase") setTool("draw");
              }}
            />
            <svg viewBox="-40 -420 1080 460" aria-hidden="true">
              <path d={line} />
            </svg>
            <span>{title}</span>
          </label>
        ))}
      </fieldset>
      <div className="pens-dials">
        <Dial label="Width" value={pen.width} min={16} max={180} onChange={(width) => setPen({ width })} />
        <Dial label="Smoothing" value={pen.smooth} min={0} max={80} onChange={(smooth) => setPen({ smooth })} />
        {pen.pen === "marker" ? <Dial label="Angle of the edge" value={pen.angle} min={-90} max={90} onChange={(angle) => setPen({ angle })} /> : null}
      </div>
      {picked.size ? (
        <p className="small quiet">Width and pen now change the strokes you picked.</p>
      ) : letter.length && !letter.some(isStroke) ? (
        <p className="small quiet">This letter was traced, so it keeps its shape.</p>
      ) : (
        <fieldset className="pens-ink">
          <legend>Use this pen for</legend>
          <button type="button" className="btn" data-user-content="" aria-label={t("Rewrite {glyph} with this pen", { glyph: current })} disabled={!letter.length} onClick={inkLetter}>
            {current}
          </button>
          <button type="button" className="btn" disabled={!Object.values(work.letters).some((one) => one.some(isStroke))} onClick={inkAll}>
            All letters
          </button>
        </fieldset>
      )}
    </section>
  );
}
