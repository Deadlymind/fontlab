"use client";
// From the desk to paper and back: the empty sheet, the photo, and a look at what was read.
import { Camera, FileDown, ImageDown, Images } from "lucide-react";
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Dial } from "@/board/Dial";
import { characters } from "@/engine/characters";
import { board, guides, type Letter, outlineOf } from "@/engine/letter";
import type { PaperSize } from "@/engine/paint";
import { letterIn, usualLevel } from "@/engine/sheet/read";
import { inSlices, unlessStopped } from "@/engine/slices";
import { pathData } from "@/engine/vector";
import { plural, t } from "@/i18n";
import { save, toast } from "@/kit";
import { type FoundSheet, NoSheet, type ReadLetter, readSheet, samplePhoto } from "@/reader/read";
import { useLocale } from "@/use-locale";
import { emptySheet, paintPage, sheetFile, usualPaper } from "./exports";
import { Modal } from "./Modal";
import { useDesk } from "./useDesk";
import { drawnCount, isDrawn } from "./work";

const pictures = "image/png,image/jpeg,image/webp,image/*";

type Reading =
  | { kind: "ready" }
  | { kind: "reading"; done: number; all: number; again?: boolean }
  | { kind: "failed"; marks: number | null }
  | { kind: "read"; letters: readonly ReadLetter[]; level: number; sample: boolean };

export function PaperDialog({ photo, onClose, onSingle }: { photo: File | null; onClose: () => void; onSingle: (file: File) => void }) {
  useLocale();
  const desk = useDesk();
  const [state, setState] = useState<Reading>({ kind: "ready" });
  const [shown, setShown] = useState<{ url: string; file: File; sheet: FoundSheet | null } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const work = useRef<AbortController>(undefined);
  const address = useRef<string>(undefined);

  const read = async (file: File, sample = false) => {
    work.current?.abort();
    const stop = new AbortController();
    work.current = stop;
    if (address.current) URL.revokeObjectURL(address.current);
    address.current = URL.createObjectURL(file);
    const seen = { url: address.current, file };
    setShown({ ...seen, sheet: null });
    setState({ kind: "reading", done: 0, all: 0 });
    try {
      const { letters, level } = await readSheet(file, {
        signal: stop.signal,
        onSheet: (sheet) => setShown({ ...seen, sheet }),
        onLetter: (_letter, done, all) => setState({ kind: "reading", done, all }),
        onAgain: (done, all) => setState({ kind: "reading", done, all, again: true }),
      });
      setState({ kind: "read", letters, level, sample });
    } catch (error) {
      if (!stop.signal.aborted) setState({ kind: "failed", marks: error instanceof NoSheet ? error.marks : null });
    }
  };
  const readSample = async () => {
    work.current?.abort();
    const stop = new AbortController();
    work.current = stop;
    try {
      const answer = await fetch(samplePhoto, { signal: stop.signal });
      if (!answer.ok) throw new Error(`The sample answered with ${answer.status}.`);
      const picture = await answer.blob();
      if (!stop.signal.aborted) await read(new File([picture], "filled-sheet.jpg", { type: picture.type }), true);
    } catch {
      if (!stop.signal.aborted) toast.error(t("The photo could not be read. Check your connection and try again."));
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: a photo that was dropped on the desk is read once
  useEffect(() => {
    if (photo) void read(photo);
    return () => {
      work.current?.abort();
      if (address.current) URL.revokeObjectURL(address.current);
      address.current = undefined;
    };
  }, [photo]);

  return (
    <Modal title={t("Paper sheet")} className="paper-dialog" onClose={onClose}>
      {state.kind === "read" ? (
        <Review
          letters={state.letters}
          usual={state.level}
          onBack={() => setState({ kind: "ready" })}
          onUse={(letters) => {
            desk.takeLetters(letters, state.sample ? t("Paper Round") : undefined);
            onClose();
          }}
        />
      ) : (
        <div className="paper-start">
          <Empty />
          <section className="paper-photo-in">
            <h3 className="hand">Bring it back as a photo</h3>
            <p>Take the photo from above, with all four corner marks in the picture.</p>
            <div className="paper-buttons">
              <button type="button" className="btn btn-main" onClick={() => field.current?.click()}>
                <Camera size={20} aria-hidden="true" />
                Choose a photo
              </button>
              <button type="button" className="plain" onClick={() => void readSample()}>
                <Images size={20} aria-hidden="true" />
                Try it with our sample
              </button>
              <input
                ref={field}
                type="file"
                hidden
                accept={pictures}
                aria-label={t("Choose a photo")}
                onChange={(event) => {
                  const [file] = event.currentTarget.files ?? [];
                  event.currentTarget.value = "";
                  if (file) void read(file);
                }}
              />
            </div>
            {shown ? (
              <div className="paper-seen">
                <Seen url={shown.url} sheet={shown.sheet} />
                <div role="status">
                  {state.kind === "reading" ? (
                    <>
                      <p>
                        {state.again
                          ? t("The writing is pale. Looking again: {done} of {all}", { done: state.done, all: state.all })
                          : state.all
                            ? t("Reading: {done} of {all}", { done: state.done, all: state.all })
                            : t("Looking for the corner marks")}
                      </p>
                      <progress max={state.all || 1} value={state.all ? state.done : undefined} aria-label={t("Progress")} />
                    </>
                  ) : null}
                  {state.kind === "failed" ? (
                    <>
                      <p className="paper-wrong">
                        {state.marks === null
                          ? t("This file is not a picture that your browser can open.")
                          : state.marks === 0
                            ? t("None of the 4 corner marks is visible. Lay the sheet flat, get all of it into the picture and avoid your own shadow.")
                            : state.marks > 3
                              ? t("The marks are there, but the pattern between them cannot be read. Take a sharper photo from closer up.")
                              : plural(state.marks, "Only {count} of the 4 corner marks is visible. Lay the sheet flat, get all of it into the picture and avoid your own shadow.", "Only {count} of the 4 corner marks are visible. Lay the sheet flat, get all of it into the picture and avoid your own shadow.")}
                      </p>
                      {state.marks === null ? null : (
                        <button type="button" className="btn" onClick={() => onSingle(shown.file)}>
                          Trace it as one letter instead
                        </button>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}
    </Modal>
  );
}

/** The photo with rings around the marks that were found. */
function Seen({ url, sheet }: { url: string; sheet: FoundSheet | null }) {
  const [size, setSize] = useState({ width: 3, height: 4 });
  return (
    <svg viewBox={`0 0 ${size.width} ${size.height}`} role="img" aria-label={t("Your photo")}>
      <image href={url} width={size.width} height={size.height} preserveAspectRatio="none" />
      <foreignObject width={0} height={0}>
        <img src={url} alt="" onLoad={({ currentTarget }) => setSize({ width: currentTarget.naturalWidth || 3, height: currentTarget.naturalHeight || 4 })} />
      </foreignObject>
      {sheet?.corners.map(([x, y]) => (
        <circle key={`${x} ${y}`} cx={x * size.width} cy={y * size.height} r={Math.max(size.width, size.height) * 0.03} strokeWidth={Math.max(size.width, size.height) * 0.007} />
      ))}
    </svg>
  );
}

function Empty() {
  useLocale();
  const { work } = useDesk();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<PaperSize>(usualPaper);
  const missing = useMemo(() => characters.filter((character) => !isDrawn(work.letters[character])), [work.letters]);
  const some = missing.length > 0 && missing.length < characters.length;
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const chosen = useMemo(() => new Set(onlyMissing && some ? missing : characters), [onlyMissing, some, missing]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    // The fonts of the page may still be on their way.
    let active = true;
    void document.fonts.ready.then(() => {
      if (active) paintPage(element, emptySheet(chosen, size), (440 * Math.min(2, window.devicePixelRatio)) / 210);
    });
    return () => {
      active = false;
    };
  }, [chosen, size]);
  const download = async (format: "pdf" | "png") => {
    setBusy(true);
    try {
      const { blob, name } = await sheetFile(chosen, size, format);
      save(blob, name, { next: [] });
    } catch {
      toast.error(t("The file could not be made."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="paper-empty">
      <canvas ref={canvas} width={440} height={622} role="img" aria-label={plural(chosen.size, "Empty sheet with {count} box", "Empty sheet with {count} boxes")} />
      <div>
        <h3 className="hand">Print it and write</h3>
        <p>One character in each box, with a dark felt pen. Stand on the red line and leave the corner marks free.</p>
        <fieldset className="choice">
          <legend>Paper size</legend>
          {(["a4", "letter"] as const).map((one) => (
            <label key={one}>
              <input type="radio" name="paper-size" checked={size === one} onChange={() => setSize(one)} />
              <span>{one === "a4" ? "A4" : t("Letter (US)")}</span>
            </label>
          ))}
        </fieldset>
        {some ? (
          <fieldset className="choice">
            <legend>Boxes for</legend>
            {[false, true].map((one) => (
              <label key={String(one)}>
                <input type="radio" name="paper-boxes" checked={onlyMissing === one} onChange={() => setOnlyMissing(one)} />
                <span>{one ? plural(missing.length, "{count} missing character", "{count} missing characters") : t("All 87 characters")}</span>
              </label>
            ))}
          </fieldset>
        ) : null}
        <div className="paper-buttons">
          <button type="button" className="btn" disabled={busy} onClick={() => void download("pdf")}>
            <FileDown size={20} aria-hidden="true" />
            Download PDF
          </button>
          <button type="button" className="plain" disabled={busy} onClick={() => void download("png")}>
            <ImageDown size={20} aria-hidden="true" />
            Download PNG
          </button>
        </div>
      </div>
    </section>
  );
}

type FoundProps = { character: string; letter: Letter | null; kept: boolean; replaces: boolean; onToggle: (character: string) => void };
const Found = memo(function Found({ character, letter, kept, replaces, onToggle }: FoundProps) {
  useLocale();
  const outline = letter ? outlineOf(letter) : null;
  return (
    <button
      type="button"
      className="found"
      disabled={!outline}
      aria-pressed={kept && outline !== null}
      aria-label={outline ? t("Keep {glyph}", { glyph: character }) : t("{glyph}: the box is empty", { glyph: character })}
      onClick={() => onToggle(character)}
    >
      <svg viewBox={`${board.left + 100} ${-board.top} ${board.right - board.left - 200} ${board.top - board.bottom}`} aria-hidden="true">
        <path className="sheet-base" d={`M${board.left} 0H${board.right}M${board.left} ${-guides.small}H${board.right}`} />
        {outline ? <path className="sheet-ink" d={pathData(outline.contours)} /> : null}
      </svg>
      <span>{character}</span>
      {replaces && outline ? <i aria-hidden="true" /> : null}
    </button>
  );
});

function* retraced(letters: readonly ReadLetter[], usual: number, level: number): Generator<number, Record<string, Letter | null>> {
  const out: Record<string, Letter | null> = {};
  for (const [at, { cell, letter }] of letters.entries()) {
    out[cell.character] = level === usual ? letter : letterIn(cell, level);
    yield at;
  }
  return out;
}

type ReviewProps = { letters: readonly ReadLetter[]; /** How dark ink was when the sheet was read. */ usual: number; onUse: (letters: Record<string, Letter>) => void; onBack: () => void };
function Review({ letters, usual, onUse, onBack }: ReviewProps) {
  useLocale();
  const { work, untouched } = useDesk();
  const [level, setLevel] = useState(Math.round(usual * 100));
  const wanted = useDeferredValue(level);
  const [traced, setTraced] = useState<Record<string, Letter | null>>(() => Object.fromEntries(letters.map(({ cell, letter }) => [cell.character, letter])));
  const mine = (character: string) => !untouched && isDrawn(work.letters[character]);
  const overlap = letters.filter(({ cell, letter }) => letter && mine(cell.character)).length;
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const stop = new AbortController();
    inSlices(retraced(letters, usual, wanted / 100), { signal: stop.signal, budget: 12 }).then(setTraced).catch(unlessStopped);
    return () => stop.abort();
  }, [letters, usual, wanted]);

  const found = Object.entries(traced).filter((entry): entry is [string, Letter] => entry[1] !== null);
  const chosen = found.filter(([character]) => !left.has(character));
  const empty = letters.length - found.length;
  const toggle = useMemo(
    () => (character: string) =>
      setLeft((now) => {
        const next = new Set(now);
        if (!next.delete(character)) next.add(character);
        return next;
      }),
    [],
  );
  return (
    <div className="review">
      <div className="review-text">
        <p className="lead">{plural(found.length, "{count} character was found. Leave out what you don’t like.", "{count} characters were found. Leave out what you don’t like.")}</p>
        {empty ? <p>{plural(empty, "{count} box is empty.", "{count} boxes are empty.")}</p> : null}
        {usual < usualLevel ? <p>The writing is pale. A dark felt pen gives cleaner letters.</p> : null}
        <Dial label="Ink threshold" value={level} min={5} max={80} onChange={setLevel} />
        {overlap && drawnCount(work) ? (
          <label className="switch">
            <input
              type="checkbox"
              checked={found.some(([character]) => mine(character) && !left.has(character))}
              onChange={(event) => {
                const on = event.currentTarget.checked;
                setLeft((now) => new Set([...[...now].filter((character) => !mine(character)), ...(on ? [] : found.map(([character]) => character).filter(mine))]));
              }}
            />
            {plural(overlap, "Replace {count} character you have already drawn", "Replace {count} characters you have already drawn")}
          </label>
        ) : null}
        <div className="paper-buttons">
          <button type="button" className="btn btn-main" disabled={!chosen.length} onClick={() => onUse(Object.fromEntries(chosen))}>
            {plural(chosen.length, "Use {count} character", "Use {count} characters")}
          </button>
          <button type="button" className="plain" onClick={onBack}>
            Take another photo
          </button>
        </div>
      </div>
      <div className="review-sheet" translate="no" data-user-content="">
        {letters.map(({ cell: { character } }) => (
          <Found key={character} character={character} letter={traced[character] ?? null} kept={!left.has(character)} replaces={mine(character)} onToggle={toggle} />
        ))}
      </div>
    </div>
  );
}
