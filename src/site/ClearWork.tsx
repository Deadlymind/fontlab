"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { asideOf, earlyOf, readKey, removeKeys, toast, writeKeys } from "@/kit";
import { useLocale } from "@/use-locale";
import { before, draft, fromHome } from "./handover";
import { remember } from "./returning";

/** The font in the editor, the one of a second tab, strokes from before it was back, the fonts before it, and letters on their way from the front page. */
const names = [draft.name, asideOf(draft.name), earlyOf(draft.name), before, fromHome];

/** Deletes everything that the editor keeps, with a way back until the page is left. */
export function ClearWork() {
  useLocale();
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => {
    Promise.all(names.map((name) => readKey(name)))
      .then((found) => setKept(found.some((one) => one !== undefined)))
      .catch(() => setKept(false));
  }, []);
  const clear = async () => {
    // Both are asked for at once and answered in this order. Whoever leaves the page at this moment has cleared it all the same.
    const [values] = await Promise.all([Promise.all(names.map((name) => readKey(name))), removeKeys(names)]);
    remember(false);
    setKept(false);
    toast.success(t("Cleared the saved work"), {
      action: {
        label: t("Undo"),
        onClick: () => {
          void writeKeys(names.flatMap((name, at) => (values[at] === undefined ? [] : [[name, values[at]] as const]))).then(() => {
            remember(values[0] !== undefined);
            setKept(true);
          });
        },
      },
    });
  };
  return (
    <>
      <button type="button" className="btn" disabled={!kept} aria-describedby="kept" onClick={() => void clear()}>
        <Trash2 size={19} aria-hidden="true" />
        Clear saved work
      </button>
      <p id="kept" className="small quiet" role="status">
        {kept === null ? "" : kept ? t("A font is saved in this browser.") : t("Nothing is saved in this browser at the moment.")}
      </p>
    </>
  );
}
