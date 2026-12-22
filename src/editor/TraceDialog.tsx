"use client";
// One letter from a picture: a scan, a photo, a drawing from another program.
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Dial } from "@/board/Dial";
import { board, guides, outlineOf } from "@/engine/letter";
import { isDrawable } from "@/engine/project";
import { darkness, type Grey } from "@/engine/trace";
import { pathData } from "@/engine/vector";
import { t } from "@/i18n";
import { pixelsOf } from "@/reader/pixels";
import { useLocale } from "@/use-locale";
import { Modal } from "./Modal";
import { inkIn, isTurned, letterFrom, levelFor } from "./single";
import { useDesk } from "./useDesk";
import { withLetter } from "./work";

const mostBytes = 40_000_000;
const unreadable = "This picture cannot be opened. Choose a PNG, JPG or WebP file under 40 MB.";
/** Fine enough for a smooth edge, and quick enough to follow the slider. */
const longest = 420;

export function TraceDialog({ file, onClose }: { file: File; onClose: () => void }) {
  useLocale();
  const { current, change, select } = useDesk();
  const [grey, setGrey] = useState<Grey | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [level, setLevel] = useState(50);
  const [turned, setTurned] = useState(false);
  const [character, setCharacter] = useState(current);

  useEffect(() => {
    let active = true;
    const address = URL.createObjectURL(file);
    setUrl(address);
    setGrey(null);
    setFailed(null);
    if (file.size > mostBytes) setFailed(unreadable);
    else {
      pixelsOf(file, longest)
        .then(({ width, height, data }) => {
          if (!active) return;
          const dark = darkness(data, width, height);
          const light = isTurned(dark);
          setTurned(light);
          setGrey(dark);
          setLevel(levelFor(inkIn(dark, light)));
        })
        .catch(() => {
          if (active) setFailed(unreadable);
        });
    }
    return () => {
      active = false;
      URL.revokeObjectURL(address);
    };
  }, [file]);

  const ink = useMemo(() => (grey ? inkIn(grey, turned) : null), [grey, turned]);
  const at = useDeferredValue(level);
  const wanted = isDrawable(character) ? character : current;
  const letter = useMemo(() => (ink ? letterFrom(ink, at / 100, wanted) : null), [ink, at, wanted]);
  const outline = letter ? outlineOf(letter) : null;

  return (
    <Modal title={t("Trace letter from image")} className="trace" onClose={onClose}>
      <div className="trace-two">
        <div className="trace-picture">{url && !failed ? <img src={url} alt={t("Your picture")} /> : null}</div>
        <svg className="trace-letter" viewBox={`${board.left} ${-board.top} ${board.right - board.left} ${board.top - board.bottom}`} role="img" aria-label={t("The traced letter")}>
          <path className="sheet-guide" d={`M${board.left} ${-guides.small}H${board.right}M${board.left} ${-guides.capital}H${board.right}M${board.left} ${-guides.descender}H${board.right}`} />
          <path className="sheet-base" d={`M${board.left} 0H${board.right}`} />
          {outline ? <path className="sheet-ink" d={pathData(outline.contours)} /> : null}
        </svg>
      </div>
      <p role="status" className={failed ? "paper-wrong" : "small quiet"}>
        {failed ? t(failed) : !grey ? t("Opening the picture") : outline ? t("Everything darker than the threshold becomes the letter.") : t("There is no ink at this threshold. Move the slider or invert the picture.")}
      </p>
      <div className="trace-tools">
        <Dial label="Ink threshold" value={level} min={5} max={95} onChange={setLevel} disabled={!grey} />
        <label className="switch">
          <input type="checkbox" checked={turned} disabled={!grey} onChange={(event) => setTurned(event.currentTarget.checked)} />
          Invert
        </label>
        <label className="trace-which">
          <span>Character</span>
          <input
            value={character}
            maxLength={4}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            data-user-content=""
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setCharacter([...event.currentTarget.value.normalize("NFC").trim()].at(-1) ?? "")}
          />
        </label>
      </div>
      <div className="paper-buttons">
        <button
          type="button"
          className="btn btn-main"
          disabled={!letter || !isDrawable(character)}
          onClick={() => {
            if (!letter) return;
            change((now) => withLetter(now, character, letter));
            select(character);
            onClose();
          }}
        >
          Use letter
        </button>
        <button type="button" className="plain" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
