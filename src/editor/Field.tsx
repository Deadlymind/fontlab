"use client";
// The drawing field: the letter on its lines, between the neighbours it has in the sample text.
import { ChevronLeft, ChevronRight, ClipboardPaste, Copy, Eye, FlipHorizontal2, FlipVertical2, ImageUp, Redo2, Trash2, Undo2 } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { Board, boardHelp } from "@/board/Board";
import { castFor, setLine, together } from "@/engine/face";
import { guides, isStroke, type Letter, lineOf, outlineOf } from "@/engine/letter";
import { starter } from "@/engine/starter";
import { type Box, pathData } from "@/engine/vector";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { lacking } from "./Line";
import { Menu } from "./Menu";
import { useDesk, type View } from "./useDesk";
import { drawnCount, fromWordWith, isDrawn, type Work } from "./work";

/** What the field shows: as much as can be drawn on, up to the accents of capitals. */
export const fieldView: Box = { left: -100, bottom: -300, right: 1100, top: 900 };
const lines = ["ascender", "capital", "small", "base", "descender"] as const;
const down = (y: number) => `${((fieldView.top - y) / (fieldView.top - fieldView.bottom)) * 100}%`;

/** Neighbours for a letter: the ones it has in the text, or else quiet ones of its own kind. */
export function neighboursOf(work: Work, character: string): readonly [string, string] {
  const known = (one: string | undefined): one is string => one !== undefined && isDrawn(work.letters[one]);
  const text = [...work.text];
  let best: readonly [string, string] = ["", ""];
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] !== character) continue;
    const [before, after] = [text[at - 1], text[at + 1]];
    if (known(before) && known(after)) return [before, after];
    if (known(before) || known(after)) best = [known(before) ? before : "", known(after) ? after : ""];
  }
  if (best[0] || best[1]) return best;
  const quiet = /\p{Lu}/u.test(character) ? "HO" : /\p{Nd}/u.test(character) ? "10" : "no";
  const [before, after] = quiet;
  return [known(before) ? before : "", known(after) ? after : ""];
}

/** The neighbours as paths and the sides of the letter, in the coordinates of the board. */
function surroundings(work: Work, character: string, letter: Letter) {
  const [before, after] = neighboursOf(work, character);
  // An undrawn letter still takes its place: as wide as in the house alphabet.
  const stand = isDrawn(letter) ? letter : starter()[character];
  if (!stand) return null;
  const face = castFor(before + character + after, { ...work.letters, [character]: stand }, work.spacing);
  const { glyphs } = setLine(face, before + character + after);
  const at = before ? 1 : 0;
  const mine = glyphs[at];
  if (!mine) return null;
  const from = mine.x + mine.glyph.pieces[0].dx;
  return {
    left: mine.x - from,
    right: mine.x + mine.glyph.advance - from,
    others: glyphs.filter((_, index) => index !== at).map(({ glyph, x }) => ({ x: x - from, path: pathData(together(glyph.pieces).contours) })),
  };
}

function Switch({ name, children }: { name: keyof View; children: ReactNode }) {
  const { view, setView } = useDesk();
  return (
    <label className="switch">
      <input type="checkbox" checked={view[name]} onChange={(event) => setView({ [name]: event.currentTarget.checked })} />
      {children}
    </label>
  );
}

export function Field({ onTrace }: { onTrace: () => void }) {
  useLocale();
  const desk = useDesk();
  const { work, current, letter, tool, pen, view, picked, next, missing, untouched, history } = desk;
  const around = useMemo(() => surroundings(work, current, letter), [work, current, letter]);
  const drawn = isDrawn(letter);
  const model = useMemo(() => (drawn || !view.model ? "" : pathData(outlineOf(starter()[current] ?? [])?.contours ?? [])), [drawn, view.model, current]);
  const held = useMemo(
    () =>
      letter
        .filter((_, at) => picked.has(at))
        .map((part) => {
          if (!isStroke(part)) return pathData(part.contours);
          const line = lineOf(part);
          return Array.from({ length: line.length / 3 }, (_, at) => `${at ? "L" : "M"}${line[at * 3]} ${-line[at * 3 + 1]}`).join("");
        }),
    [letter, picked],
  );
  const empty = drawnCount(work) === 0;
  // What the text below still needs, apart from the letter that is on the board already.
  const wanted = empty || tool === "move" ? undefined : missing.find((character) => character !== current);
  // The lines beside the letter can be dragged while nothing is being drawn.
  const grips = useMemo(() => (tool === "move" && drawn && around && view.guides ? [around.left, around.right] : undefined), [tool, drawn, around, view.guides]);

  return (
    <section className="field" aria-label={t("Drawing board")} data-guides={view.guides}>
      <div className="field-sheet">
        <div className="field-rules" aria-hidden="true">
          {lines.map((name) => (
            <i key={name} className={`field-rule field-rule-${name}`} style={{ top: down(guides[name]) }} />
          ))}
        </div>
        <Board
          letter={letter}
          pen={pen}
          tool={tool}
          view={fieldView}
          label={t("Drawing board for {glyph}", { glyph: current })}
          onStroke={desk.add}
          onPick={desk.pick}
          onNext={desk.pickNext}
          onMove={desk.nudge}
          grips={grips}
          onGrip={(which, dx) => (which ? desk.moveSide(1, dx) : desk.moveSide(0, -dx))}
          under={
            <>
              {around && view.guides ? <path className="field-sides" data-loose={grips !== undefined} d={`M${around.left} ${-guides.ascender}V${-guides.descender}M${around.right} ${-guides.ascender}V${-guides.descender}`} /> : null}
              {around && view.neighbours ? around.others.map(({ x, path }) => <path key={x} className="field-other" d={path} transform={`translate(${x} 0)`} />) : null}
              {model ? <path className="field-model" d={model} /> : null}
              {grips?.map((x, side) => (
                <path key={side} className="field-grip" d={`M${x - 13} 0L${x} -13L${x + 13} 0L${x} 13Z`} />
              ))}
            </>
          }
          over={held.length ? held.map((line, at) => <path key={at} className="field-held" d={line} />) : null}
        />

        <div className="field-bar">
          <button type="button" className="icon" aria-label={t("Undo")} title={t("Undo")} disabled={!history.canUndo} onClick={desk.undo}>
            <Undo2 size={21} aria-hidden="true" />
          </button>
          <button type="button" className="icon" aria-label={t("Redo")} title={t("Redo")} disabled={!history.canRedo} onClick={desk.redo}>
            <Redo2 size={21} aria-hidden="true" />
          </button>
          <span className="field-gap" />
          <button type="button" className="icon" aria-label={t("Copy letter")} title={t("Copy letter")} disabled={!drawn} onClick={desk.copyLetter}>
            <Copy size={20} aria-hidden="true" />
          </button>
          <button type="button" className="icon" aria-label={t("Paste letter")} title={t("Paste letter")} disabled={!desk.canPaste} onClick={desk.pasteLetter}>
            <ClipboardPaste size={20} aria-hidden="true" />
          </button>
          <button type="button" className="icon" aria-label={t("Flip horizontally")} title={t("Flip horizontally")} disabled={!drawn} onClick={() => desk.flip("x")}>
            <FlipHorizontal2 size={20} aria-hidden="true" />
          </button>
          <button type="button" className="icon" aria-label={t("Flip vertically")} title={t("Flip vertically")} disabled={!drawn} onClick={() => desk.flip("y")}>
            <FlipVertical2 size={20} aria-hidden="true" />
          </button>
          <button type="button" className="icon" aria-label={t("Trace letter from image")} title={t("Trace letter from image")} onClick={onTrace}>
            <ImageUp size={20} aria-hidden="true" />
          </button>
          <button type="button" className="icon" aria-label={picked.size ? t("Delete selected strokes") : t("Clear letter")} title={picked.size ? t("Delete selected strokes") : t("Clear letter")} disabled={!letter.length} onClick={desk.remove}>
            <Trash2 size={20} aria-hidden="true" />
          </button>
        </div>

        <button type="button" className="field-turn field-turn-back" aria-label={t("Previous character")} title={t("Previous character")} onClick={() => desk.step(-1)}>
          <ChevronLeft size={26} aria-hidden="true" />
        </button>
        <button type="button" className="field-turn field-turn-on" aria-label={t("Next character")} title={t("Next character")} onClick={() => desk.step(1)}>
          <ChevronRight size={26} aria-hidden="true" />
        </button>
      </div>

      <div className="field-foot">
        <Menu label={t("Show or hide")} className="icon" button={<Eye size={21} aria-hidden="true" />}>
          <Switch name="guides">Drawing guides</Switch>
          <Switch name="neighbours">Neighbours</Switch>
          <Switch name="model">Pale model letter</Switch>
        </Menu>
        <p className="field-note field-keys small" aria-hidden="true">
          {boardHelp(tool)}
        </p>
        <div className="field-note small">
          {untouched ? (
            <>
              <span>This alphabet is a sample.</span> <span className="field-more">Draw into it as you like.</span>
            </>
          ) : null}
          {empty ? <span>Draw over the pale letter or in your own way.</span> : null}
          {wanted ? <span className="field-lack">{lacking(missing.length)}</span> : null}
          {tool === "move" && drawn && !untouched ? <span className="field-more">{grips ? "Drag a stroke, or a dotted line to change the space beside the letter." : "Drag a stroke to move it."}</span> : null}
        </div>
        {/* On small screens the blue band is a tab away, so a piece of it stands here. */}
        {untouched || empty ? null : (
          <button type="button" className="field-live" translate="no" data-user-content="" onClick={() => desk.setTab("text")}>
            <span className="sr-only">{t("Preview text")}: </span>
            {fromWordWith(work.text, current)}
          </button>
        )}
        {untouched ? (
          <button type="button" className="btn" onClick={desk.startBlank}>
            Start your own
          </button>
        ) : null}
        {wanted && wanted !== next ? (
          <button type="button" className="btn field-lack" onClick={() => desk.select(wanted)}>
            {t("Draw {glyph}", { glyph: wanted })}
          </button>
        ) : null}
        {next && !untouched ? (
          <button type="button" className={`btn field-next ${drawn ? "btn-main" : ""}`} onClick={() => desk.select(next)}>
            {t("Next: {glyph}", { glyph: next })}
          </button>
        ) : null}
      </div>
    </section>
  );
}
