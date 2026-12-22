"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { readKey, removeKey, toast, writeKey } from "@/kit";
import { useLocale } from "@/use-locale";
import { before, draft, fromHome } from "./handover";
import { remember } from "./returning";

/** Deletes the font that the editor keeps, with a way back until the page is left. */
export function ClearWork() {
  useLocale();
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => {
    Promise.all([readKey(draft.name), readKey(before)])
      .then((found) => setKept(found.some((one) => one !== undefined)))
      .catch(() => setKept(false));
  }, []);
  const clear = async () => {
    const names = [draft.name, before, fromHome];
    const values = await Promise.all(names.map((name) => readKey(name)));
    await Promise.all(names.map(removeKey));
    remember(false);
    setKept(false);
    toast.success(t("Cleared the saved work"), {
      action: {
        label: t("Undo"),
        onClick: () => {
          void Promise.all(names.map((name, at) => (values[at] === undefined ? undefined : writeKey(name, values[at])))).then(() => {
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
