"use client";
// The workspace: top row, pens, drawing field, characters, and the text at the bottom.
import { Baseline, Grid3x3, PenLine, UnfoldHorizontal } from "lucide-react";
import { useRef, useState } from "react";
import { t } from "@/i18n";
import { useIntake } from "@/kit";
import { NoSheet, readSheet } from "@/reader/read";
import { useLocale } from "@/use-locale";
import { Bar } from "./Bar";
import { Commands } from "./Commands";
import { Field } from "./Field";
import { Letters } from "./Letters";
import { Line } from "./Line";
import { PaperDialog } from "./PaperDialog";
import { Pens } from "./Pens";
import { TraceDialog } from "./TraceDialog";
import { DeskProvider, type Tab, useDesk } from "./useDesk";
import "./editor.css";
import "./dialogs.css";

const tabs: readonly { tab: Tab; title: string; Icon: typeof PenLine }[] = [
  { tab: "draw", title: "Draw", Icon: PenLine },
  { tab: "letters", title: "Characters", Icon: Grid3x3 },
  { tab: "text", title: "Text", Icon: Baseline },
  { tab: "spacing", title: "Spacing", Icon: UnfoldHorizontal },
];

export function Studio() {
  return (
    <DeskProvider>
      <Desk />
    </DeskProvider>
  );
}

const isProject = (file: File) => file.type === "application/json" || /\.json$/i.test(file.name);

function Desk() {
  useLocale();
  const { tab, setTab, openProject, paper, setPaper, opening } = useDesk();
  const [single, setSingle] = useState<File | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [looking, setLooking] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  /** A picture is either a filled sheet or one letter. The marks in its corners tell. */
  const takePicture = async (file: File) => {
    setLooking(true);
    const stop = new AbortController();
    try {
      await readSheet(file, { signal: stop.signal, onSheet: () => stop.abort(new NoSheet(4)) });
    } catch (error) {
      // Two marks and more are no accident.
      if (error instanceof NoSheet && error.marks !== null && error.marks > 1) {
        setPhoto(file);
        setPaper(true);
      } else setSingle(file);
    } finally {
      setLooking(false);
    }
  };
  const intake = useIntake({
    accept: ".json,.png,.jpg,.jpeg,.webp,application/json,image/*",
    dropText: t("Drop a project, a photo of the paper sheet or a picture of one letter"),
    onFiles: ([file]) => {
      if (isProject(file)) void openProject(file);
      else void takePicture(file);
    },
  });
  const trace = () => picker.current?.click();

  return (
    <div className="studio" data-tab={tab} aria-busy={opening}>
      <h1 className="sr-only">Font editor</h1>
      <Bar onOpen={intake.pick} />
      <Pens />
      <Field onTrace={trace} />
      <Letters />
      <Line />
      <nav className="tabs" aria-label={t("Parts of the editor")}>
        {tabs.map(({ tab: one, title, Icon }) => (
          <button key={one} type="button" aria-pressed={tab === one} onClick={() => setTab(one)}>
            <Icon size={22} aria-hidden="true" />
            {title}
          </button>
        ))}
      </nav>
      <Commands onOpen={intake.pick} onTrace={trace} />
      {intake.field}
      {looking ? (
        <p className="looking" role="status">
          Looking at the picture
        </p>
      ) : null}
      <input
        ref={picker}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp,image/*"
        aria-label={t("Trace letter from image")}
        onChange={(event) => {
          const [file] = event.currentTarget.files ?? [];
          event.currentTarget.value = "";
          if (file) setSingle(file);
        }}
      />
      {paper ? (
        <PaperDialog
          photo={photo}
          onClose={() => {
            setPaper(false);
            setPhoto(null);
          }}
          onSingle={(file) => {
            setPaper(false);
            setPhoto(null);
            setSingle(file);
          }}
        />
      ) : null}
      {single ? <TraceDialog file={single} onClose={() => setSingle(null)} /> : null}
    </div>
  );
}
