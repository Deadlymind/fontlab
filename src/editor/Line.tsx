"use client";
// The blue band: a text of your own in the font as it is now, and the space between its letters.
import { RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Dial } from "@/board/Dial";
import { kernBetween, usualSpacing } from "@/engine/face";
import { limits } from "@/engine/project";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { Pairs, signed } from "./Pairs";
import { useDesk } from "./useDesk";
import { useMedia } from "./useMedia";
import { drawnCount, withPair, withSides, withSpacing } from "./work";

export const lacking = (count: number): string => plural(count, "{count} character of your text is not drawn yet.", "{count} characters of your text are not drawn yet.");

/** Joins a letter and an accent that come one after the other, as in file names from a Mac. The caret stays where it is. */
function composed(field: HTMLTextAreaElement): string {
  const { value, selectionEnd } = field;
  const text = value.normalize("NFC");
  if (text !== value) {
    const caret = value.slice(0, selectionEnd).normalize("NFC").length;
    field.value = text;
    field.setSelectionRange(caret, caret);
  }
  return text;
}

export function Line() {
  useLocale();
  const { work, live, untouched, change, select, next, missing, tab, setTab, current, sides, moveSide } = useDesk();
  const band = useRef<HTMLElement>(null);
  // Messages stand above the band: see editor.css.
  useEffect(() => {
    const element = band.current;
    if (!element) return;
    const { style } = document.documentElement;
    const watcher = new ResizeObserver(() => style.setProperty("--band", `${element.offsetHeight}px`));
    watcher.observe(element);
    return () => {
      watcher.disconnect();
      style.removeProperty("--band");
    };
  }, []);
  const [mode, setMode] = useState<"text" | "spacing">("text");
  const [chosen, setSize] = useState<number | null>(null);
  const [picked, setPair] = useState<string | null>(null);
  // A low window has room for one line. The sample text fits on it, until somebody picks another size.
  const low = useMedia("(min-width: 1000px) and (max-height: 800px)");
  const narrow = useMedia("(max-width: 1240px)");
  const size = chosen ?? (low ? (narrow ? 50 : 64) : 72);
  const { spacing } = work;
  // On a phone the tabs at the bottom choose between the two.
  const shown = tab === "spacing" || tab === "text" ? tab : mode;
  const turn = (to: "text" | "spacing") => {
    setMode(to);
    if (tab === "spacing" || tab === "text") setTab(to);
  };

  // Its letters may be gone by now, after Undo or in a new font.
  const pair = picked && live && [...picked].every((character) => live.face.glyphs.has(character)) ? picked : null;
  const [first, second] = pair ? [...pair] : [];
  // The same letter that the drawing field offers next.
  const wanted = next && missing.includes(next) ? next : missing[0];
  const kern = live && first && second ? (spacing.pairs[first + second] ?? kernBetween(live.face, first, second)) : 0;

  return (
    <section ref={band} className="line" aria-label={t("Preview text")} data-panel="text" data-mode={shown}>
      <div className="line-side">
        <fieldset className="line-modes" aria-label={t("View")}>
          <button type="button" aria-pressed={shown === "text"} onClick={() => turn("text")}>
            Text
          </button>
          <button type="button" aria-pressed={shown === "spacing"} onClick={() => turn("spacing")}>
            Spacing
          </button>
        </fieldset>
        {shown === "text" ? (
          <>
            <Dial label="Size" value={size} min={20} max={200} onChange={setSize} />
            <Dial label="Variation" value={spacing.vary} min={limits.vary[0]} max={limits.vary[1]} onChange={(vary) => change((now) => withSpacing(now, { vary }), "vary")} />
          </>
        ) : (
          <>
            <Dial label="White between letters" value={spacing.space} min={limits.space[0]} max={limits.space[1]} onChange={(space) => change((now) => withSpacing(now, { space }), "space")} />
            <Dial label="Space between words" value={spacing.word} min={limits.word[0]} max={limits.word[1]} onChange={(word) => change((now) => withSpacing(now, { word }), "word")} />
          </>
        )}
      </div>

      {shown === "text" ? (
        <div className="line-text">
          <textarea
            value={work.text}
            aria-label={t("Preview text")}
            translate="no"
            rows={1}
            maxLength={2000}
            spellCheck={false}
            data-user-content=""
            data-house={untouched && !live}
            style={{ fontSize: `${size}px` }}
            onChange={(event) => {
              const text = composed(event.currentTarget);
              change((now) => ({ ...now, text }), "text");
            }}
          />
          <div className="line-missing" role="status">
            {wanted ? (
              <>
                <p>{lacking(missing.length)}</p>
                <button type="button" className="btn" onClick={() => select(wanted)}>
                  {t("Draw {glyph}", { glyph: wanted })}
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <div className="line-pairs">
            {!drawnCount(work) ? (
              <p>Draw a letter first. The space around it shows here.</p>
            ) : live ? (
              <Pairs face={live.face} size={Math.max(low ? 72 : 96, size)} picked={pair} onPick={setPair} />
            ) : (
              <p className="line-wait">Measuring the letters</p>
            )}
          </div>
          <div className="line-pair">
            <label className="switch">
              <input
                type="checkbox"
                checked={spacing.kerning}
                onChange={(event) => {
                  const kerning = event.currentTarget.checked;
                  change((now) => withSpacing(now, { kerning }));
                }}
              />
              Kerning
            </label>
            {pair && first && second ? (
              <div className="line-set">
                <Dial label={t("Between {first} and {second}", { first, second })} value={kern} min={limits.kern[0]} max={limits.kern[1]} onChange={(value) => change((now) => withPair(now, first + second, value), `pair ${pair}`)} />
                {first + second in spacing.pairs ? (
                  <button type="button" className="plain" onClick={() => change((now) => withPair(now, first + second, null))}>
                    <RotateCcw size={18} aria-hidden="true" />
                    Back to automatic
                  </button>
                ) : (
                  <p className="small">{!spacing.kerning ? t("Kerning is off. Every pair keeps its usual space.") : kern ? t("Set automatically: {value}", { value: signed(kern) }) : t("The usual space fits this pair.")}</p>
                )}
              </div>
            ) : drawnCount(work) ? (
              <p className="small">Drag the white between two letters to move them.</p>
            ) : null}
            {sides ? (
              <div className="line-set line-sides">
                <Dial label={t("Left of {glyph}", { glyph: current })} value={Math.round(sides[0])} min={limits.side[0]} max={limits.side[1]} onChange={(value) => moveSide(0, value - sides[0])} />
                <Dial label={t("Right of {glyph}", { glyph: current })} value={Math.round(sides[1])} min={limits.side[0]} max={limits.side[1]} onChange={(value) => moveSide(1, value - sides[1])} />
                {current in spacing.sides ? (
                  <button type="button" className="plain" onClick={() => change((now) => withSides(now, current, null))}>
                    <RotateCcw size={18} aria-hidden="true" />
                    Use global spacing
                  </button>
                ) : null}
              </div>
            ) : null}
            {spacing.even ? null : (
              <button type="button" className="plain" onClick={() => change((now) => withSpacing(now, { even: true, kerning: true, space: usualSpacing.space }))}>
                Measure the shapes for spacing
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
