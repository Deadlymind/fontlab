"use client";
// Everything the editor knows and can do. The parts on screen read it with useDesk().
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Tool } from "@/board/Board";
import { drawingOrder } from "@/engine/characters";
import { flipLetter, isStroke, type Letter, moveLetter, outlineOf, reink, type Stroke } from "@/engine/letter";
import { automaticSides, usualSpacing, zoneOf } from "@/engine/face";
import type { Pen } from "@/engine/marks";
import { limits, ProjectError, readProject, writeProject } from "@/engine/project";
import { housePen } from "@/engine/starter";
import { sample } from "@/hand/covers";
import { t } from "@/i18n";
import { fileName, type History, readKey, removeKey, save, toast, useDraft, useHistory, writeKey } from "@/kit";
import { before, draft, type FromHome, fromHome } from "@/site/handover";
import { remember } from "@/site/returning";
import { useLocale } from "@/use-locale";
import { titleOf } from "./exports";
import { type Live, useLive } from "./live";
import { allCharacters, changedLetter, drawnCount, isDrawn, missingIn, nextAfter, orNothing, ownWork, sampleWork, shelved, type Work, withLetter, withLetters, withPen, withSides } from "./work";

export type View = { readonly guides: boolean; readonly model: boolean; readonly neighbours: boolean };
export type Tab = "draw" | "letters" | "text" | "spacing";
type Kept = { readonly work: Work; readonly current: string; readonly pen: Pen; readonly view: View };

const none: Letter = [];
const nothing: ReadonlySet<number> = new Set();
/** Shown first: a letter with all heights, in the middle of a word of the sample text. */
const first = "g";
const pangram = "My quaint jukebox chops vexing waltzes for dogs.";
const sidesIn = (work: Work, character: string): readonly [number, number] | null => {
  const outline = outlineOf(work.letters[character] ?? none);
  return outline && (work.spacing.sides[character] ?? automaticSides(outline, zoneOf(character), work.spacing));
};
const newSample = () => sampleWork(t("Shopping List"), sample(pangram));
const mostBytes = 40_000_000;

export type Desk = {
  readonly work: Work;
  readonly live: Live | null;
  /** True until the draft of the last visit has been looked for. */
  readonly opening: boolean;
  /** True while this is the sample alphabet, unchanged. */
  readonly untouched: boolean;
  readonly change: History<Work>["set"];
  readonly history: Pick<History<Work>, "canUndo" | "canRedo">;
  readonly undo: () => void;
  readonly redo: () => void;

  readonly current: string;
  readonly letter: Letter;
  readonly select: (character: string) => void;
  /** Steps through the character sheet. */
  readonly step: (by: 1 | -1) => void;
  /** The next character to draw: one that the text needs, if there is any. */
  readonly next: string | null;
  /** Characters of the sample text that the font does not have yet. */
  readonly missing: readonly string[];

  readonly tool: Tool;
  readonly setTool: (tool: Tool) => void;
  readonly pen: Pen;
  readonly setPen: (pen: Partial<Pen>) => void;
  readonly inkAll: () => void;
  readonly inkLetter: () => void;
  readonly view: View;
  readonly setView: (view: Partial<View>) => void;
  readonly tab: Tab;
  readonly setTab: (tab: Tab) => void;

  readonly setLetter: (letter: Letter, label?: string) => void;
  readonly add: (stroke: Stroke) => void;
  /** Strokes that are picked up. None means the whole letter. */
  readonly picked: ReadonlySet<number>;
  readonly pick: (part: number, more: boolean) => void;
  readonly pickAll: () => void;
  /** One stroke after the other, and after the last one none. */
  readonly pickNext: () => void;
  readonly drop: () => void;
  readonly nudge: (dx: number, dy: number, byKey?: boolean) => void;
  readonly remove: () => void;
  readonly copyLetter: () => void;
  readonly pasteLetter: () => void;
  readonly canPaste: boolean;
  readonly flip: (axis: "x" | "y") => void;
  /** The space left and right of the letter, measured or set by hand. Null while there is no letter. */
  readonly sides: readonly [number, number] | null;
  readonly moveSide: (which: 0 | 1, by: number) => void;

  readonly startBlank: () => void;
  readonly loadSample: () => void;
  readonly openProject: (file: File) => Promise<void>;
  readonly saveProject: () => void;
  /** The fonts that were open before this one and are still on this device, the newest first. */
  readonly before: readonly { readonly name: string; readonly drawn: number; readonly open: () => void }[];
  readonly takeLetters: (letters: Readonly<Record<string, Letter>>, name?: string) => void;
  /** True while the last change waits to be written to this device. */
  readonly saving: boolean;
  readonly savedAt: number | null;
  readonly refused: boolean;

  readonly paper: boolean;
  readonly setPaper: (open: boolean) => void;
};

const Context = createContext<Desk | null>(null);
export function useDesk(): Desk {
  const desk = useContext(Context);
  if (!desk) throw new Error("useDesk needs <DeskProvider>");
  return desk;
}

export function DeskProvider({ children }: { children: ReactNode }) {
  const desk = useMakeDesk();
  return <Context value={desk}>{children}</Context>;
}

function useMakeDesk(): Desk {
  const lang = useLocale();
  const [pristine, setPristine] = useState(newSample);
  const { value: work, set: change, undo: back, redo: forward, canUndo, canRedo, reset } = useHistory<Work>(pristine);
  const [current, setCurrent] = useState(first);
  const [tool, setTool] = useState<Tool>("draw");
  const [pen, setWholePen] = useState<Pen>(housePen);
  const [view, setWholeView] = useState<View>({ guides: true, model: true, neighbours: true });
  const [tab, setTab] = useState<Tab>("draw");
  const [picks, setPicks] = useState<{ of: string; parts: ReadonlySet<number> }>({ of: "", parts: nothing });
  const [clip, setClip] = useState<{ from: string; letter: Letter } | null>(null);
  const [shelf, setShelf] = useState<readonly Kept[]>([]);
  /** The same, known before the page is drawn again. */
  const shelfNow = useRef(shelf);
  const fillShelf = useCallback((all: readonly Kept[]) => {
    shelfNow.current = all;
    setShelf(all);
  }, []);
  const [opening, setOpening] = useState(true);
  const [paper, setPaper] = useState(false);
  const live = useLive(opening ? null : work);
  const untouched = work === pristine;
  const letter = work.letters[current] ?? none;

  // The sample speaks the language of the page, as long as nobody has changed it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another language makes another sample
  useEffect(() => {
    if (!untouched) return;
    const next = newSample();
    if (next.name === pristine.name && next.text === pristine.text) return;
    setPristine(next);
    reset(next);
  }, [lang]);

  // Undo can change a letter that is not on the board. Then that letter comes to the board.
  const shown = useRef(work);
  const stepping = useRef(false);
  useEffect(() => {
    const earlier = shown.current;
    shown.current = work;
    if (!stepping.current) return;
    stepping.current = false;
    const changed = changedLetter(earlier, work);
    if (changed) setCurrent(changed);
  }, [work]);

  // Draft
  const keep = useMemo<Kept | null>(() => (untouched ? null : { work, current, pen, view }), [untouched, work, current, pen, view]);
  const unpack = useCallback(
    (stored: Kept) => {
      // A draft from an earlier version of this page may not know every setting yet.
      reset({ ...stored.work, spacing: { ...usualSpacing, ...stored.work.spacing } });
      setCurrent(stored.current);
      setWholePen(stored.pen);
      setWholeView(stored.view);
    },
    [reset],
  );
  const { ready, savedAt, pending, refused } = useDraft<Kept>(draft.name, keep, unpack, draft.version);
  useEffect(() => {
    if (ready) remember(savedAt !== null);
  }, [ready, savedAt]);

  /** For a message about a change: its button takes back this change, whatever was done since. */
  const takeBack = useCallback(
    (from: Work, to: Work) => ({ id: "desk", action: { label: t("Undo"), onClick: () => (shown.current === to ? back() : change(from)) } }),
    [back, change],
  );

  /** Puts another font on the desk. The one before stays within reach. */
  const replace = useCallback(
    (next: Work, on: string, message?: string) => {
      const own = work !== pristine && drawnCount(work) > 0;
      if (own) {
        const all = shelved(shelfNow.current, { work, current, pen, view });
        fillShelf(all);
        writeKey(before, all).catch(() => undefined);
      }
      stepping.current = false;
      change(next);
      setCurrent(on);
      if (message) toast.success(message, own ? takeBack(work, next) : { id: "desk" });
    },
    [work, pristine, current, pen, view, fillShelf, change, takeBack],
  );

  const takeLetters = useCallback<Desk["takeLetters"]>(
    (letters, name) => {
      const names = Object.keys(letters);
      if (!names.length) return;
      // Not the first key: an object puts its digits first.
      const shown = drawingOrder.find((character) => character in letters) ?? names[0];
      const rest = (all: Readonly<Record<string, Letter>>) => drawingOrder.find((character) => !isDrawn(all[character])) ?? shown;
      if (untouched || (!drawnCount(work) && !name)) {
        const fresh = ownWork(name ?? (untouched ? t("My Hand") : work.name), work.text, letters);
        replace(fresh, name ? shown : rest(fresh.letters));
      } else if (name) replace(ownWork(name, work.text, letters), shown, t("Opened “{name}”", { name }));
      else {
        const added = withLetters(work, letters);
        change(added);
        setCurrent(names.length === 1 ? shown : rest(added.letters));
        toast.success(t("Added to “{name}”", { name: titleOf(work) }), takeBack(work, added));
      }
    },
    [untouched, work, change, replace, takeBack],
  );

  // What the front page sent along. Once, after the draft of the last visit is back.
  const arrive = useRef<() => Promise<void>>(async () => undefined);
  useEffect(() => {
    arrive.current = async () => {
      const wish = window.location.hash;
      // A wish is granted once, not again with every reload.
      if (wish === "#own" || wish === "#paper") window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      const [brought, old] = await Promise.all([readKey<FromHome>(fromHome), readKey<Kept | Kept[]>(before)]).catch(() => [undefined, undefined] as const);
      // There used to be only one.
      if (old) fillShelf([old].flat());
      if (brought) {
        await removeKey(fromHome);
        const own = brought.name || untouched ? undefined : Object.keys(brought.letters).find((character) => isDrawn(work.letters[character]));
        if (own) {
          // What somebody has drawn here is not replaced unasked.
          setCurrent(own);
          const use = () => {
            const added = withLetters(shown.current, brought.letters);
            toast.success(t("Added to “{name}”", { name: titleOf(added) }), takeBack(shown.current, added));
            change(added);
          };
          toast(t("“{name}” already has a letter for {glyph}. It stays as it is.", { name: titleOf(work), glyph: own }), { id: "desk", duration: 15_000, action: { label: t("Use the new one"), onClick: use } });
        } else takeLetters(brought.letters, brought.name);
      } else if (wish === "#own" && untouched) replace(ownWork(t("My Hand"), work.text), drawingOrder[0]);
      if (wish === "#paper") setPaper(true);
      setOpening(false);
    };
  });
  useEffect(() => {
    if (ready) void arrive.current();
  }, [ready]);

  const select = useCallback((character: string) => {
    setCurrent(character);
    setTab("draw");
  }, []);
  const all = allCharacters(work);
  const missing = useMemo(() => (live ? missingIn(work.text, live.face.glyphs) : []), [live, work.text]);
  const next = useMemo(() => nextAfter(current, work.letters, missing), [work.letters, current, missing]);

  const setLetter = useCallback((to: Letter, label?: string) => change((now) => withLetter(now, current, to), label && `${label} ${current}`), [change, current]);
  const picked = useMemo(() => (picks.of === current && picks.parts.size ? new Set([...picks.parts].filter((part) => part < letter.length)) : nothing), [picks, current, letter.length]);
  const drop = useCallback(() => setPicks({ of: "", parts: nothing }), []);

  return {
    work,
    live,
    opening,
    untouched,
    change,
    history: { canUndo, canRedo },
    undo: () => {
      stepping.current = canUndo;
      back();
    },
    redo: () => {
      stepping.current = canRedo;
      forward();
    },

    current,
    letter,
    select,
    step: (by) => setCurrent(all[(all.indexOf(current) + by + all.length) % all.length]),
    next,
    missing,

    tool,
    setTool: (to) => {
      setTool(to);
      if (to !== "move") drop();
    },
    pen,
    setPen: (part) => {
      setWholePen((now) => ({ ...now, ...part }));
      // Strokes that are picked up change with the pen.
      if (picked.size) change((now) => withLetter(now, current, letter.map((one, at) => (picked.has(at) ? reink([one], part)[0] : one))), `pen ${current}`);
    },
    inkAll: () => {
      const inked = withPen(work, pen);
      change(inked);
      toast.success(t("All letters are written with this pen now"), takeBack(work, inked));
    },
    inkLetter: () => setLetter(reink(letter, pen)),
    view,
    setView: (part) => setWholeView((now) => ({ ...now, ...part })),
    tab,
    setTab,

    setLetter,
    add: (stroke) => {
      // Before the last draft is back, a stroke would land in the wrong font.
      if (!opening && (letter.length || !stroke.erase)) setLetter(orNothing([...letter, stroke]));
    },
    picked,
    pick: (part, more) => {
      if (part < 0) return more ? undefined : drop();
      const parts = new Set(more ? picked : picked.has(part) ? picked : nothing);
      if (more && parts.has(part)) parts.delete(part);
      else parts.add(part);
      setPicks({ of: current, parts });
    },
    pickAll: () => {
      setTool("move");
      setPicks({ of: current, parts: new Set(letter.keys()) });
    },
    pickNext: () => {
      const to = picked.size === 1 ? Math.max(...picked) + 1 : 0;
      setPicks(to < letter.length ? { of: current, parts: new Set([to]) } : { of: "", parts: nothing });
    },
    drop,
    nudge: (dx, dy, byKey) => {
      const only = picked.size ? picked : undefined;
      // From the newest state: a fast hand moves on before the page has drawn the last step.
      change((now) => withLetter(now, current, moveLetter(now.letters[current] ?? none, dx, dy, only)), `move ${current}`);
      if (byKey && letter.length && moveLetter(letter, dx, dy, only) === letter) toast(t("Moving farther would cut off the letter."), { id: "edge" });
    },
    sides: sidesIn(work, current),
    moveSide: (which, by) =>
      change((now) => {
        const sides = sidesIn(now, current);
        if (!sides) return now;
        const next = Math.min(limits.side[1], Math.max(limits.side[0], Math.round(sides[which] + by)));
        return withSides(now, current, which ? [sides[0], next] : [next, sides[1]]);
      }, `sides ${current}`),
    remove: () => {
      if (!letter.length) return;
      setLetter(picked.size ? orNothing(letter.filter((_, at) => !picked.has(at))) : none);
      drop();
    },
    copyLetter: () => {
      const taken = picked.size ? letter.filter((_, at) => picked.has(at)) : letter;
      if (!isDrawn(taken)) return;
      setClip({ from: current, letter: taken });
      toast(t("Copied {glyph}", { glyph: current }), { id: "clip" });
    },
    pasteLetter: () => {
      if (!clip) return;
      if (!letter.length) return setLetter(clip.letter);
      // An eraser stroke would also bite into what is already there, so then only the finished shape comes along.
      const shape = clip.letter.some((part) => isStroke(part) && part.erase) ? outlineOf(clip.letter) : null;
      const parts: Letter = shape ? [{ contours: shape.contours }] : clip.letter;
      setLetter([...letter, ...(clip.from === current ? moveLetter(parts, 40, -40) : parts)]);
      setTool("move");
      setPicks({ of: current, parts: new Set(parts.map((_, at) => letter.length + at)) });
    },
    canPaste: clip !== null,
    flip: (axis) => setLetter(flipLetter(letter, axis)),

    startBlank: () => replace(ownWork(t("My Hand"), work.text), drawingOrder[0], untouched ? undefined : t("Started a blank font")),
    loadSample: () => {
      // In the language of the page, which may have changed since the page was opened.
      const fresh = newSample();
      const same = fresh.name === pristine.name && fresh.text === pristine.text;
      if (!same) setPristine(fresh);
      replace(same ? pristine : fresh, first, t("Opened the sample alphabet"));
    },
    openProject: async (file) => {
      try {
        if (file.size > mostBytes) throw new ProjectError("This file is too large for a FontLab project.");
        const { current: on, ...opened } = readProject(await file.text());
        replace({ ...opened, text: opened.text || work.text }, on, t("Opened “{name}”", { name: titleOf(opened) }));
      } catch (error) {
        toast.error(t(error instanceof ProjectError ? error.message : "The file could not be read."), { description: t("Choose a FontLab project saved as JSON.") });
      }
    },
    saveProject: () => save(new Blob([writeProject({ ...work, current })], { type: "application/json" }), fileName(`${titleOf(work)}.fontlab`, "json"), { next: [] }),
    before: shelf
      .filter((one) => one.work !== work)
      .map((one) => ({ name: titleOf(one.work), drawn: drawnCount(one.work), open: () => replace(one.work, one.current, t("Opened “{name}”", { name: titleOf(one.work) })) })),
    takeLetters,
    saving: pending && !untouched,
    savedAt: untouched ? null : savedAt,
    refused,

    paper,
    setPaper,
  };
}
