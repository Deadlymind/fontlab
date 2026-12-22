"use client";
// The right column: all characters as a specimen that fills up.
import { Plus, X } from "lucide-react";
import { type FormEvent, type KeyboardEvent, memo, useMemo, useState } from "react";
import { characters, groups } from "@/engine/characters";
import { together } from "@/engine/face";
import { middle } from "@/engine/letter";
import { isDrawable } from "@/engine/project";
import { mapContour } from "@/engine/vector";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { useLocale } from "@/use-locale";
import { useDesk } from "./useDesk";
import { allCharacters, isDrawn, type Work, withLetter, without } from "./work";

type CellProps = { character: string; drawn: boolean; current: boolean; onPick: (character: string) => void };
const Cell = memo(function Cell({ character, drawn, current, onPick }: CellProps) {
  useLocale();
  return (
    <button
      type="button"
      className="cell"
      data-drawn={drawn}
      data-character={character}
      aria-current={current ? "true" : undefined}
      aria-label={drawn ? t("Edit {glyph}", { glyph: character }) : t("Draw {glyph}", { glyph: character })}
      tabIndex={current ? 0 : -1}
      onClick={() => onPick(character)}
    >
      {character}
    </button>
  );
});

/** Arrow keys walk through the sheet, line by line where they have to. */
function walk(event: KeyboardEvent<HTMLElement>, go: (character: string) => void): void {
  const cells = [...event.currentTarget.querySelectorAll<HTMLElement>(".cell")];
  const at = cells.indexOf(event.target as HTMLElement);
  if (at < 0 || event.ctrlKey || event.metaKey || event.altKey) return;
  const forward = document.documentElement.dir === "rtl" ? -1 : 1;
  let to: HTMLElement | undefined;
  if (event.key === "ArrowRight") to = cells[at + forward];
  else if (event.key === "ArrowLeft") to = cells[at - forward];
  else if (event.key === "Home") to = cells[0];
  else if (event.key === "End") to = cells.at(-1);
  else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const way = event.key === "ArrowDown" ? 1 : -1;
    const here = cells[at].getBoundingClientRect();
    const lines = cells.map((cell) => ({ cell, box: cell.getBoundingClientRect() })).filter(({ box }) => (box.top - here.top) * way > 4);
    // The nearest line, and in it the nearest cell.
    to = lines.sort((a, b) => Math.abs(a.box.top - here.top) - Math.abs(b.box.top - here.top) || Math.abs(a.box.left - here.left) - Math.abs(b.box.left - here.left))[0]?.cell;
  } else return;
  event.preventDefault();
  if (!to?.dataset.character) return;
  to.focus();
  go(to.dataset.character);
}

export function Letters() {
  useLocale();
  const { work, live, untouched, current, select, setTab, change } = useDesk();
  const [typed, setTyped] = useState("");
  // A cell changes when the new font is ready, not a moment earlier: then no wrong letter flashes up.
  const known: Work["letters"] = live?.work.letters ?? (untouched ? work.letters : {});
  const count = characters.filter((character) => isDrawn(work.letters[character])).length;
  const added = allCharacters(work).slice(characters.length);
  const sections = useMemo(() => groups.map(({ title, characters: all }) => ({ title, all: [...all] })), []);

  const cell = (character: string) => <Cell key={character} character={character} drawn={isDrawn(known[character]) && isDrawn(work.letters[character])} current={character === current} onPick={select} />;
  const go = (character: string) => {
    select(character);
    setTab("letters");
  };

  const add = (event: FormEvent) => {
    event.preventDefault();
    const wanted = [...new Set(typed.normalize("NFC").replace(/\s/g, ""))];
    const good = wanted.filter(isDrawable);
    setTyped("");
    if (!good.length) {
      toast.error(t("Type the character that you want to add."), { id: "add" });
      return;
    }
    const fresh = good.filter((character) => !(character in work.letters) && !characters.includes(character));
    if (fresh.length) {
      change((now) =>
        fresh.reduce((all, character) => {
          // Where the font already makes this character, drawing starts from that.
          const made = live?.face.glyphs.get(character);
          const shape = made ? together(made.pieces) : null;
          if (!shape) return withLetter(all, character, []);
          const shift = Math.round(middle - (shape.box.left + shape.box.right) / 2);
          return withLetter(all, character, [{ contours: shape.contours.map((contour) => mapContour(contour, (x, y) => [x + shift, y])) }]);
        }, now),
      );
    }
    select(good[0]);
  };

  return (
    <section className="letters" aria-label={t("Characters")} data-panel="letters">
      <p className="letters-count hand" role="status" translate="no">
        {t("{count} of {total}", { count, total: characters.length })}
      </p>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the arrow keys move between the buttons inside */}
      <div className="letters-sheet" onKeyDown={(event) => walk(event, go)}>
        {sections.map(({ title, all }) => (
          <section key={title}>
            <h2>{title}</h2>
            <div className="letters-grid" translate="no">
              {all.map(cell)}
            </div>
          </section>
        ))}
        {added.length ? (
          <section>
            <h2>Added by you</h2>
            <div className="letters-grid" translate="no">
              {added.map(cell)}
            </div>
          </section>
        ) : null}
      </div>
      <form className="letters-add" onSubmit={add}>
        <label>
          <span>Another character</span>
          <input value={typed} onChange={(event) => setTyped(event.currentTarget.value)} maxLength={24} placeholder="é ß Ω" autoComplete="off" autoCapitalize="off" spellCheck={false} data-user-content="" />
        </label>
        <button type="submit" className="btn">
          <Plus size={19} aria-hidden="true" />
          Add
        </button>
        {added.includes(current) ? (
          <button
            type="button"
            className="plain"
            onClick={() => {
              change((now) => without(now, current));
              select("a");
            }}
          >
            <X size={19} aria-hidden="true" />
            {t("Take {glyph} out", { glyph: current })}
          </button>
        ) : null}
      </form>
    </section>
  );
}
