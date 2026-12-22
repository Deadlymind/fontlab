"use client";
// The blue band: a text of your own in the font as it is now, and the space between its letters.
import { RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { Dial } from "@/board/Dial";
import { automaticSides, kernBetween, usualSpacing, zoneOf } from "@/engine/face";
import { outlineOf } from "@/engine/letter";
import { limits } from "@/engine/project";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { Pairs, signed } from "./Pairs";
import { useDesk } from "./useDesk";
import { drawnCount, isDrawn, missingIn, withPair, withSides, withSpacing } from "./work";

export function Line() {
  useLocale();
  const { work, live, untouched, change, select, tab, setTab, current, letter } = useDesk();
  const [mode, setMode] = useState<"text" | "spacing">("text");
  const [size, setSize] = useState(72);
  const [pair, setPair] = useState<string | null>(null);
  const missing = useMemo(() => (live ? missingIn(work.text, live.face.glyphs) : []), [live, work.text]);
  const { spacing } = work;
  // On a phone the tabs at the bottom choose between the two.
  const shown = tab === "spacing" || tab === "text" ? tab : mode;
  const turn = (to: "text" | "spacing") => {
    setMode(to);
    if (tab === "spacing" || tab === "text") setTab(to);
  };

  const outline = outlineOf(letter);
  const sides = outline ? (spacing.sides[current] ?? automaticSides(outline, zoneOf(current), spacing)) : null;
  const setSide = (which: 0 | 1, value: number) => {
    if (sides) change((now) => withSides(now, current, which ? [sides[0], value] : [value, sides[1]]), `sides ${current}`);
  };
  const [first, second] = pair ? [...pair] : [];
  const kern = live && first && second ? (spacing.pairs[first + second] ?? kernBetween(live.face, first, second)) : 0;

  return (
    <section className="line" aria-label={t("Preview text")} data-panel="text" data-mode={shown}>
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
          <Dial label="Size" value={size} min={20} max={200} onChange={setSize} />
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
            maxLength={2000}
            spellCheck={false}
            data-user-content=""
            data-house={untouched && !live}
            style={{ fontSize: `${size}px` }}
            onChange={(event) => {
              const text = event.currentTarget.value;
              change((now) => ({ ...now, text }), "text");
            }}
          />
          <div className="line-missing" role="status">
            {missing.length ? (
              <>
                <p>{plural(missing.length, "{count} character of this text is not drawn yet.", "{count} characters of this text are not drawn yet.")}</p>
                <button type="button" className="btn" onClick={() => select(missing[0])}>
                  {t("Draw {glyph}", { glyph: missing[0] })}
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <div className="line-pairs">
            {drawnCount(work) ? null : <p>Draw a letter first. The space around it shows here.</p>}
            {live && drawnCount(work) ? <Pairs face={live.face} size={Math.max(96, size)} picked={pair} onPick={setPair} /> : null}
          </div>
          <div className="line-pair">
            <label className="switch">
              <input type="checkbox" checked={spacing.kerning} onChange={(event) => change((now) => withSpacing(now, { kerning: event.currentTarget.checked }))} />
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
                  <p className="small">{kern ? t("Set automatically: {value}", { value: signed(kern) }) : t("The usual space fits this pair.")}</p>
                )}
              </div>
            ) : (
              <p className="small">Drag the white between two letters to move them.</p>
            )}
            {sides && isDrawn(letter) ? (
              <div className="line-set">
                <Dial label={t("Left of {glyph}", { glyph: current })} value={Math.round(sides[0])} min={limits.side[0]} max={limits.side[1]} onChange={(value) => setSide(0, value)} />
                <Dial label={t("Right of {glyph}", { glyph: current })} value={Math.round(sides[1])} min={limits.side[0]} max={limits.side[1]} onChange={(value) => setSide(1, value)} />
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
