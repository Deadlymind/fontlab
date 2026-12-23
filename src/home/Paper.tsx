"use client";
// The bundled photo of a filled sheet, read by the same reader that the editor uses.
import { FileDown, ScanText } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { casting, usualSpacing } from "@/engine/face";
import { characters } from "@/engine/characters";
import { quickTyping } from "@/engine/fontfile";
import { board, guides, type Letter, outlineOf } from "@/engine/letter";
import { inSlices } from "@/engine/slices";
import { pathData } from "@/engine/vector";
import { sample } from "@/hand/covers";
import { families, install, uninstall } from "@/hand/install";
import { locale, plural, t } from "@/i18n";
import { type FoundSheet, readSheet, samplePhoto } from "@/reader/read";
import { straighten } from "@/reader/straighten";
import { openWith } from "@/site/handover";
import { useLocale } from "@/use-locale";

type Letters = Readonly<Record<string, Letter>>;

const Box = memo(function Box({ character, letter }: { character: string; letter?: Letter }) {
  const outline = letter ? outlineOf(letter) : null;
  return (
    <svg viewBox={`${board.left} ${-board.top} ${board.right - board.left} ${board.top - board.bottom}`} className="sheet-box" aria-hidden="true">
      <path className="sheet-guide" d={`M${board.left} ${-guides.small}H${board.right}M${board.left} ${-guides.capital}H${board.right}`} />
      <path className="sheet-base" d={`M${board.left} 0H${board.right}`} />
      {outline ? (
        <path className="sheet-ink" d={pathData(outline.contours)} />
      ) : (
        <text x={500} y={180} textAnchor="middle">
          {character}
        </text>
      )}
    </svg>
  );
});

export function Paper() {
  useLocale();
  const figure = useRef<HTMLDivElement>(null);
  const work = useRef<AbortController>(undefined);
  const [sheet, setSheet] = useState<FoundSheet | null>(null);
  const [flat, setFlat] = useState<string | null>(null);
  const [letters, setLetters] = useState<Letters>({});
  const [state, setState] = useState<{ kind: "ready" | "failed" } | { kind: "reading"; done: number; all: number } | { kind: "read"; seconds: string }>({ kind: "ready" });
  useEffect(
    () => () => {
      work.current?.abort();
      uninstall(families.paper);
    },
    [],
  );
  // The flat sheet is measured in pixels, so it follows the size of the window.
  useEffect(() => {
    const box = figure.current;
    if (!box || !sheet) return;
    const fit = () => setFlat(straighten(sheet.corners, box.clientWidth, box.clientHeight));
    const watcher = new ResizeObserver(fit);
    watcher.observe(box);
    return () => watcher.disconnect();
  }, [sheet]);

  const read = async () => {
    work.current?.abort();
    const stop = new AbortController();
    work.current = stop;
    setLetters({});
    setSheet(null);
    setFlat(null);
    setState({ kind: "reading", done: 0, all: characters.length });
    const began = performance.now();
    try {
      const photo = await (await fetch(samplePhoto, { signal: stop.signal })).blob();
      const found: Record<string, Letter> = {};
      await readSheet(photo, {
        signal: stop.signal,
        onSheet: setSheet,
        onLetter: ({ cell, letter }, done, all) => {
          if (letter) found[cell.character] = letter;
          setLetters({ ...found });
          setState({ kind: "reading", done, all });
        },
      });
      const seconds = new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format((performance.now() - began) / 1000);
      const face = await inSlices(casting(found, usualSpacing), { signal: stop.signal, budget: 10 });
      await install(families.paper, await inSlices(quickTyping(face, families.paper), { signal: stop.signal, budget: 10 }), stop.signal);
      setState({ kind: "read", seconds });
    } catch {
      if (!stop.signal.aborted) setState({ kind: "failed" });
    }
  };

  const count = Object.keys(letters).length;
  return (
    <section className="paper">
      <div className="paper-photo">
        <div ref={figure} className="paper-frame">
          <div className="paper-flat" data-flat={flat !== null} style={flat ? { transform: flat } : undefined}>
            <img src={samplePhoto} alt="A paper sheet on a table, seen from an angle. Each of its 87 boxes holds one handwritten character." width={1320} height={1720} loading="lazy" decoding="async" />
            {sheet ? (
              <svg viewBox="0 0 1320 1720" aria-hidden="true">
                {sheet.corners.map(([x, y]) => (
                  <circle key={`${x} ${y}`} cx={x * 1320} cy={y * 1720} r={31} />
                ))}
              </svg>
            ) : null}
          </div>
        </div>
      </div>
      <div className="paper-text">
        <h2 className="hand">Rather write on paper?</h2>
        <p>Print the sheet, fill the boxes with a felt pen and take a photo. FontLab finds the four marks, lays the sheet flat and traces every letter.</p>
        <div className="paper-tools">
          <button type="button" className="btn" onClick={() => void read()} disabled={state.kind === "reading"}>
            <ScanText size={20} aria-hidden="true" />
            Read this photo
          </button>
          <a className="plain" href="/editor/#paper">
            <FileDown size={20} aria-hidden="true" />
            Get the empty sheet
          </a>
          <p role="status" className="small">
            {state.kind === "reading"
              ? t("Reading: {done} of {all}", { done: state.done, all: state.all })
              : state.kind === "read"
                ? plural(count, "{count} character read in {seconds} seconds.", "{count} characters read in {seconds} seconds.", { seconds: state.seconds })
                : state.kind === "failed"
                  ? t("The photo could not be read. Check your connection and try again.")
                  : ""}
          </p>
        </div>
        <div className="sheet" translate="no" data-user-content="">
          {characters.map((character) => (
            <Box key={character} character={character} letter={letters[character]} />
          ))}
        </div>
        {state.kind === "read" ? (
          <div className="paper-result">
            <p className="paper-line" lang="en" translate="no">
              {sample("This line was a sheet of paper a moment ago.")}
            </p>
            <button type="button" className="btn" onClick={() => void openWith({ letters, name: t("Paper Round") }, "/editor/")}>
              Open this font in the editor
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
