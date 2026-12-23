"use client";
// The first screen: a big word on ruled paper with one letter missing. Its
// place is a drawing field.
import { Eraser, Hand as HandIcon, Undo2 } from "lucide-react";
import { type CSSProperties, type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/board/Board";
import { guides, isStroke, type Letter, lineOf, outlineOf, type Stroke } from "@/engine/letter";
import { housePen, starterLetter } from "@/engine/starter";
import { pathData } from "@/engine/vector";
import { covers } from "@/hand/covers";
import { plural, t } from "@/i18n";
import { openWith } from "@/site/handover";
import { useLocale } from "@/use-locale";
import { useHands } from "./Hands";
import { fitting, slot, spell } from "./word";

const yours = (count: number) => plural(count, "{count} letter on this page is now yours.", "{count} letters on this page are now yours.");
const em = (units: number) => `${units / 1000}em`;

export function Missing() {
  const lang = useLocale();
  const { mine, drawn, count, change, undo, canUndo } = useHands();
  const [demo, setDemo] = useState<Letter | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const word = fitting(t("hand"));
  const spelled = useMemo(() => spell(word), [word]);
  const sentence = t("This page needs a hand");
  // On a wide screen the big word is the end of the sentence.
  const start = sentence.toLowerCase().endsWith(word.toLowerCase()) ? sentence.slice(0, -word.length).trimEnd() : sentence;
  const model = useMemo(() => {
    const letter = starterLetter("a");
    const [stroke] = letter.filter(isStroke);
    const line = lineOf(stroke);
    let way = "";
    for (let at = 0; at < line.length; at += 3) way += `${at ? "L" : "M"}${Math.round(line[at])} ${-Math.round(line[at + 1])}`;
    return { letter, stroke, way, start: [line[0], -line[1]] as const, outline: pathData(outlineOf(letter)?.contours ?? []) };
  }, []);

  const writeForMe = () => {
    cancelAnimationFrame(frame.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return change(model.letter);
    const { points } = model.stroke;
    const began = performance.now();
    const step = (now: number) => {
      const part = Math.min(1, (now - began) / 900);
      if (part === 1) {
        setDemo(null);
        change(model.letter);
        return;
      }
      setDemo([{ ...model.stroke, points: points.slice(0, Math.max(1, Math.ceil((points.length / 3) * part)) * 3) }]);
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };
  const add = (stroke: Stroke) => {
    cancelAnimationFrame(frame.current);
    setDemo(null);
    change([...mine, stroke]);
  };
  /** Takes the letter along. */
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!drawn || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    void openWith({ letters: { a: mine } }, event.currentTarget.href);
  };

  const busy = drawn || demo !== null;
  return (
    <section className="missing" style={{ "--units": spelled.width / 1000, "--gap": spelled.gap / 1000 } as CSSProperties}>
      <div className="missing-head">
        <h1>
          <span className="sr-only">{sentence}</span>
          <span aria-hidden="true" translate="no" lang={covers(sentence) ? "en" : lang} className="hand missing-line missing-wide">
            {start}
          </span>
          <span aria-hidden="true" translate="no" lang={covers(sentence) ? "en" : lang} className="hand missing-line missing-narrow">
            {sentence}
          </span>
        </h1>
        {/* Both texts keep their room, so that nothing moves when the pen lifts. */}
        <div className="missing-lead">
          <p className="lead" data-away={drawn}>
            Draw the missing letter. When you lift the pen, FontLab makes a font from your strokes, and your letter appears all over this page.
          </p>
          <p className="lead" data-away={!drawn}>
            Your letter is part of the font now, and it appears all over this page. Undo it and draw again as often as you like.
          </p>
        </div>
      </div>

      <div className="missing-word">
        <div className="word">
          {(["ascender", "small", "base", "descender"] as const).map((name) => (
            <i key={name} className={`word-rule word-rule-${name}`} style={{ top: `calc(var(--up) - ${em(guides[name])})` }} />
          ))}
          <div className="word-run">
            <svg className="word-letters" viewBox={`0 ${-slot.top} ${spelled.width} ${slot.top - slot.bottom}`} aria-hidden="true">
              {spelled.letters.map(({ path, x }) => (
                <path key={x} d={path} transform={`translate(${x} 0)`} />
              ))}
            </svg>
            <Board
              className={`word-slot ${busy ? "is-drawn" : ""}`}
              letter={demo ?? mine}
              pen={housePen}
              view={slot}
              label={t("Drawing board for {glyph}", { glyph: "a" })}
              onStroke={add}
              under={
                busy ? null : (
                  <g className="word-model">
                    <path className="word-ghost" d={model.outline} />
                    <path className="word-way" d={model.way} pathLength={1} />
                    <circle className="word-start" cx={model.start[0]} cy={model.start[1]} r={26} />
                  </g>
                )
              }
            >
              {busy ? null : <span className="word-hint">Draw an a here</span>}
            </Board>
          </div>
        </div>
      </div>

      <div className="missing-foot">
        <div className="missing-tools">
          <div data-away={drawn}>
            <button type="button" className="plain" onClick={writeForMe}>
              <HandIcon size={19} aria-hidden="true" />
              Write it for me
            </button>
          </div>
          <div data-away={!drawn}>
            <button type="button" className="plain" onClick={undo} disabled={!canUndo}>
              <Undo2 size={19} aria-hidden="true" />
              Undo
            </button>
            <button type="button" className="plain" onClick={() => change([])}>
              <Eraser size={19} aria-hidden="true" />
              Clear letter
            </button>
            <p aria-hidden="true" data-away={!count}>
              {yours(count || 40)}
            </p>
          </div>
          <p className="sr-only" role="status">
            {count ? yours(count) : ""}
          </p>
        </div>
        <div className="missing-go">
          <a href="/editor/#paper">Or write it on paper</a>
          {/* biome-ignore lint/a11y/useValidAnchor: an ordinary link that also takes the letter along */}
          <a className="btn btn-main btn-large" href="/editor/#own" onClick={open}>
            Draw the whole alphabet
          </a>
        </div>
      </div>
    </section>
  );
}
