"use client";
// The top row: the name of the font, its files, and the download, always in the same place.
import { ChevronDown, Download, FilePlus2, Folder, FolderOpen, History, ScanText, Save, Shapes } from "lucide-react";
import { useState } from "react";
import { longestName } from "@/engine/project";
import { t } from "@/i18n";
import { save, SendMenu, toast } from "@/kit";
import { useLocale } from "@/use-locale";
import { factsOf, type Format, made, menuName, titleOf } from "./exports";
import { Menu, MenuRow } from "./Menu";
import { useDesk } from "./useDesk";
import { drawnCount } from "./work";

/** Makes files and says so when there is nothing to make them from. */
export function useDownload(): { busy: string | null; download: (format: Format) => Promise<void> } {
  const { work, live } = useDesk();
  const [busy, setBusy] = useState<string | null>(null);
  const download = async (format: Format) => {
    if (busy) return;
    if (!drawnCount(work)) {
      toast.error(t("Draw a character before exporting."), { id: "saved" });
      return;
    }
    setBusy(t("Making the font"));
    try {
      const { blob, name } = await made(format, work, live?.work === work ? live.face : null, (done, all) => setBusy(t("Making {done} of {all}", { done: done + 1, all })));
      save(blob, name);
    } catch {
      toast.error(t("The font could not be created. Check your imported characters and try again."), { id: "saved" });
    } finally {
      setBusy(null);
    }
  };
  return { busy, download };
}

export function Bar({ onOpen }: { onOpen: () => void }) {
  useLocale();
  const desk = useDesk();
  const { work, live, change, untouched, saving, savedAt, refused } = desk;
  const { busy, download } = useDownload();
  const menu = menuName(work);
  const formats: readonly { format: Format; title: string; note: string }[] = [
    { format: "otf", title: "OpenType font (.otf)", note: "For Windows, Mac and most programs" },
    { format: "ttf", title: "TrueType font (.ttf)", note: "For older programs" },
    { format: "woff", title: "Web font (.woff)", note: "For websites" },
    { format: "family", title: "Light, regular and bold (.zip)", note: "Three fonts from the same strokes" },
    { format: "proof", title: "Proof sheet (.pdf)", note: "All characters, sizes and pairs on paper" },
  ];
  return (
    <div className="bar">
      <input
        className="bar-name hand"
        value={work.name}
        aria-label={t("Font family")}
        translate="no"
        maxLength={longestName}
        placeholder={t("My Hand")}
        spellCheck={false}
        autoComplete="off"
        data-user-content=""
        onChange={(event) => {
          const name = event.currentTarget.value.replace(/\p{Cc}/gu, "").trimStart();
          change((now) => ({ ...now, name }), "name");
        }}
      />
      <p className="bar-saved small" data-refused={refused}>
        {refused ? t("This browser stores nothing. Save the project before you leave.") : saving ? t("Saving") : savedAt ? t("Saved on this device") : ""}
      </p>
      <div className="bar-files">
        <Menu
          className="plain bar-file"
          button={
            <>
              <Folder size={20} aria-hidden="true" />
              <span>Project</span>
            </>
          }
        >
          <MenuRow icon={<FolderOpen size={21} aria-hidden="true" />} title={t("Open")} note={t("A FontLab project, a photo of the sheet or a picture of a letter")} onClick={onOpen} />
          <MenuRow icon={<Save size={21} aria-hidden="true" />} title={t("Save project")} note={t("All strokes, to go on drawing anywhere")} onClick={desk.saveProject} />
          {/* The top row of a phone has no room for this button. */}
          <MenuRow className="menu-paper" icon={<ScanText size={21} aria-hidden="true" />} title={t("Paper sheet")} note={t("Print it and write")} onClick={() => desk.setPaper(true)} />
          <MenuRow icon={<FilePlus2 size={21} aria-hidden="true" />} title={t("Start blank")} onClick={desk.startBlank} />
          <MenuRow icon={<Shapes size={21} aria-hidden="true" />} title={t("Load sample")} onClick={desk.loadSample} disabled={untouched} />
          {desk.before === null ? null : <MenuRow icon={<History size={21} aria-hidden="true" />} title={t("Go back to “{name}”", { name: desk.before })} onClick={desk.goBack} />}
        </Menu>
        <button type="button" className="plain bar-paper" onClick={() => desk.setPaper(true)}>
          <ScanText size={20} aria-hidden="true" />
          <span>Paper sheet</span>
        </button>
      </div>
      <div className="bar-get">
        <button type="button" className="btn btn-main bar-direct" onClick={() => void download("otf")} aria-disabled={busy !== null}>
          <Download size={20} aria-hidden="true" />
          <span>{busy ?? t("Download font")}</span>
        </button>
        <Menu
          className="btn btn-main bar-more"
          button={
            <>
              <span className="bar-phone">{busy ?? t("Download font")}</span>
              <span className="bar-wide sr-only">Other formats</span>
              <ChevronDown size={20} aria-hidden="true" />
            </>
          }
        >
          <div className="menu-facts small">
            <p>{live ? factsOf(live.face) : ""}</p>
            {menu === titleOf(work) ? null : <p>{t("Font menus show it as “{name}”.", { name: menu })}</p>}
          </div>
          {formats.map(({ format, title, note }) => (
            <MenuRow key={format} title={title} note={note} onClick={() => void download(format)} />
          ))}
          <SendMenu
            className="menu-row menu-send"
            like={{ name: "font.otf", type: "font/otf" }}
            disabled={!drawnCount(work)}
            make={async () => {
              const { blob, name } = await made("otf", work, live?.work === work ? live.face : null);
              return [new File([blob], name, { type: blob.type })];
            }}
          />
        </Menu>
      </div>
    </div>
  );
}
