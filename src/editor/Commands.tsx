"use client";
// Keys and commands of the editor. Everything here also has a place on screen.
import { useEffect } from "react";
import { t } from "@/i18n";
import { isWriting, toast, useCommands } from "@/kit";
import { useLocale } from "@/use-locale";
import { useDownload } from "./Bar";
import { useDesk } from "./useDesk";
import { allCharacters, isDrawn } from "./work";

/** Things that use the arrow keys and letters themselves. */
const busy = "input, select, textarea, [role=slider], [role=application], .cell";

export function Commands({ onOpen, onTrace }: { onOpen: () => void; onTrace: () => void }) {
  useLocale();
  const desk = useDesk();
  const { work, letter, history, picked, tool, next, select, step, untouched } = desk;
  const { download } = useDownload();
  const all = allCharacters(work);
  const [font, draw, look] = [t("Font"), t("Letter"), t("View")];
  const drawn = isDrawn(letter);
  // Always in the list of shortcuts, so they answer when there is nothing left.
  const undo = () => (history.canUndo ? desk.undo() : toast(t("Nothing to undo"), { id: "undo" }));
  const redo = () => (history.canRedo ? desk.redo() : toast(t("Nothing to redo"), { id: "undo" }));

  useCommands([
    { id: "save", title: t("Save project"), group: font, keys: "mod+s", run: desk.saveProject },
    { id: "open", title: t("Open"), group: font, keys: "mod+o", run: onOpen, also: "json photo picture" },
    { id: "font", title: t("Download font"), group: font, keys: "mod+e", run: () => void download("otf"), also: "otf export" },
    { id: "ttf", title: `${t("Download font")} (.ttf)`, group: font, run: () => void download("ttf"), also: "truetype export" },
    { id: "woff", title: `${t("Download font")} (.woff)`, group: font, run: () => void download("woff"), also: "web export" },
    { id: "family", title: t("Light, regular and bold (.zip)"), group: font, run: () => void download("family"), also: "weights family export" },
    { id: "proof", title: t("Proof sheet (.pdf)"), group: font, run: () => void download("proof"), also: "print specimen export" },
    { id: "paper", title: t("Paper sheet"), group: font, run: () => desk.setPaper(true), also: "print photo scan template" },
    { id: "blank", title: t("Start blank"), group: font, run: desk.startBlank, also: "new" },
    { id: "sample", title: t("Load sample"), group: font, run: desk.loadSample, when: !untouched },

    { id: "undo", title: t("Undo"), group: draw, keys: "mod+z", whileWriting: false, run: undo },
    { id: "redo", title: t("Redo"), group: draw, keys: ["mod+shift+z", "mod+y"], whileWriting: false, run: redo },
    { id: "next", title: next ? t("Draw {glyph}", { glyph: next }) : "", group: draw, keys: "mod+enter", run: () => next && select(next), when: next !== null },
    { id: "previous", title: t("Previous character"), group: draw, keys: "PageUp", run: () => step(-1) },
    { id: "following", title: t("Next character"), group: draw, keys: "PageDown", run: () => step(1) },
    { id: "all", title: t("Select all strokes"), group: draw, keys: "mod+a", whileWriting: false, run: desk.pickAll, when: drawn },
    { id: "delete", title: picked.size ? t("Delete selected strokes") : t("Clear letter"), group: draw, keys: ["delete", "backspace"], run: desk.remove, when: letter.length > 0 },
    { id: "escape", title: t("Select nothing"), group: draw, keys: "escape", onlyKeys: true, run: desk.drop, when: picked.size > 0 },
    { id: "copy", title: t("Copy letter"), group: draw, run: desk.copyLetter, when: drawn },
    { id: "paste", title: t("Paste letter"), group: draw, run: desk.pasteLetter, when: desk.canPaste },
    // These keys are handled further down. Here they are only listed.
    { id: "copy-keys", title: t("Copy letter"), group: draw, keys: "mod+c" },
    { id: "paste-keys", title: t("Paste letter"), group: draw, keys: "mod+v" },
    { id: "type-keys", title: t("Go to the character you type"), group: draw, keys: ["a", "b", "c"] },
    { id: "flip-x", title: t("Flip horizontally"), group: draw, run: () => desk.flip("x"), when: drawn, also: "mirror" },
    { id: "flip-y", title: t("Flip vertically"), group: draw, run: () => desk.flip("y"), when: drawn, also: "mirror" },
    { id: "trace", title: t("Trace letter from image"), group: draw, run: onTrace, also: "picture scan" },
    { id: "ink", title: t("Rewrite all letters with this pen"), group: draw, run: desk.inkAll, also: "width monoline brush marker" },
    { id: "pencil", title: t("Draw"), group: draw, run: () => desk.setTool("draw"), when: tool !== "draw" },
    { id: "eraser", title: t("Eraser"), group: draw, run: () => desk.setTool("erase"), when: tool !== "erase" },
    { id: "select", title: t("Select"), group: draw, run: () => desk.setTool("move"), when: tool !== "move", also: "move strokes" },
    { id: "guides", title: t("Drawing guides"), group: look, run: () => desk.setView({ guides: !desk.view.guides }) },
    { id: "neighbours", title: t("Neighbours"), group: look, run: () => desk.setView({ neighbours: !desk.view.neighbours }) },
    { id: "model", title: t("Pale model letter"), group: look, run: () => desk.setView({ model: !desk.view.model }) },
  ]);

  useEffect(() => {
    const free = (event: Event) => !event.defaultPrevented && !isWriting(event.target) && !document.querySelector("dialog:modal");
    // Typing a character goes to it, and the arrow keys walk through the sheet.
    const press = (event: KeyboardEvent) => {
      const layer = event.getModifierState("AltGraph");
      if (!free(event) || event.isComposing || event.metaKey || ((event.ctrlKey || event.altKey) && !layer)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (target?.closest(busy)) return;
        event.preventDefault();
        step((event.key === "ArrowRight") === (document.documentElement.dir !== "rtl") ? 1 : -1);
        return;
      }
      // "?" opens the list of shortcuts.
      const character = event.key.normalize("NFC");
      if (character === "?" || character === " " || !all.includes(character) || target?.closest("[role=slider]")) return;
      event.preventDefault();
      select(character);
    };
    // Real copy and paste events, so that text and pictures on the clipboard keep working.
    const copied = (event: ClipboardEvent) => {
      if (free(event) && document.getSelection()?.isCollapsed !== false) desk.copyLetter();
    };
    const pasted = (event: ClipboardEvent) => {
      if (free(event) && !event.clipboardData?.files.length) desk.pasteLetter();
    };
    window.addEventListener("keydown", press);
    window.addEventListener("copy", copied);
    window.addEventListener("paste", pasted);
    return () => {
      window.removeEventListener("keydown", press);
      window.removeEventListener("copy", copied);
      window.removeEventListener("paste", pasted);
    };
  });
  return null;
}
