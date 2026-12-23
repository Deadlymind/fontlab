"use client";
import { useEffect, useMemo, useState, useRef, type PointerEvent, type KeyboardEvent as ReactKeyEvent } from "react";
import {
  Copy,
  ClipboardPaste,
  FlipHorizontal,
  FlipVertical,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Download,
  FolderOpen,
  PenLine,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Upload,
  Save,
  ChevronRight,
  ChevronLeft,
  Grid2X2,
} from "lucide-react";
import { plural, rtl, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import {
  type Ink,
  type Point,
  type Bearings,
  FontExportError,
  baseline,
  brush,
  empty,
  width,
  height,
  chars,
  readProject,
  metrics,
  units,
  transform,
  defaultWordSpace,
  asPath,
  outlines,
  bitmap,
} from "./letters";
import { example, starter } from "./sample";
import { download, clamp } from "./util";
import "./studio.css";

const alphabet = chars.join("");
const characterGroups = [
  ["ABC", "Uppercase letters"],
  ["abc", "Lowercase letters"],
  ["123", "Digits"],
  ["!?#", "Punctuation and symbols"],
] as const;
// Imported names and edits are literal strings, even if they match a preset.
// Keep preset keys in undo history and resolve them only for display and export.
type Family = Omit<ReturnType<typeof readProject>, "name"> & {
  name: string | { preset: "Jetstream" | "My Hand" };
};
type Notice = string | FontExportError | { count: number };

function isolatedGlyph(glyph: string) {
  return rtl() ? `\u2066${glyph}\u2069` : glyph;
}
function noticeText(msg: Notice) {
  if (typeof msg === "string") return t(msg);
  if (msg instanceof FontExportError) {
    return msg.glyph
      ? t("Remove small specks in {glyph} before exporting.", { glyph: isolatedGlyph(msg.glyph) })
      : t("Draw a character before exporting.");
  }
  return plural(
    msg.count,
    "Font verified in your browser. The download includes {count} drawn character and a space.",
    "Font verified in your browser. The download includes {count} drawn characters and a space.",
  );
}

// Keep both selections so browsing between edits cannot redirect undo or redo.
type Edit = { prior: Family; next: Family };
function initial(): Family {
  return { name: { preset: "Jetstream" }, letters: starter(), space: 10, smooth: true,
    current: "A", bearings: {}, wordSpace: defaultWordSpace };
}
function Glyph({ ink, smooth }: { ink: Ink; smooth: boolean }) {
  const d = useMemo(() => asPath(outlines(ink, smooth)), [ink, smooth]);
  return <path fill="currentColor" d={d} fillRule="evenodd" />;
}
function Proof({
  text,
  data,
}: {
  text: string;
  data: Family;
}) {
  const { letters, space, smooth, bearings, wordSpace } = data;
  // A drawn glyph is an SVG, so the browser cannot infer its text direction.
  // Keep unsupported scripts together so the fallback font can shape them.
  const direction = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text)
    ? "rtl"
    : "ltr";
  return (
    <div role="img" className="proof" translate="no" aria-label={text} dir={direction}>
      {(text.match(/[^ ]+| /g) ?? []).map((word, index) =>
        word === " " ? (
          <span key={index} style={{ width: wordSpace * 0.66 / units }} />
        ) : (
          <span key={index} className="proof-word">
            {(word.match(/[!-~]|[^!-~]+/gu) ?? []).map((c, i) => {
              const key = c + "-" + i,
                ink = letters[c];
              if (!ink) return <span key={key} dir="auto">{c}</span>;
              const { origin, advance } = metrics(ink, space, bearings[c]);
              return (
                <svg
                  key={key}
                  aria-hidden="true"
                  width={advance * 0.66 / units}
                  height={height * 0.66}
                  viewBox={[origin / units, 0, advance / units, height].join(" ")}
                >
                  <Glyph ink={ink} smooth={smooth} />
                </svg>
              );
            })}
          </span>
        )
      )}
    </div>
  );
}
export default function FontLab() {
  const lang = useLocale();
  const number = useMemo(() => new Intl.NumberFormat(lang, { useGrouping: false }), [lang]);
  const [data, update] = useState(initial);
  const { letters, space, smooth, current, bearings, wordSpace } = data;
  const family = typeof data.name === "string"
    ? { native: data.name, spelling: data.name }
    : example(data.name.preset);
  const name = family.spelling;
  const fallback = example("Hand Lettered");
  const displayed = name.trim() ? family : fallback;
  const [copied, copy] = useState<Ink | null>(null),
    [tool, mode] = useState("pen"),
    [size, setSize] = useState(10),
    [grid, setGrid] = useState(true);
  const [customProof, write] = useState<string | null>(null),
    [msg, notify] = useState<Notice>(""),
    [busy, busySet] = useState(false);
  const greeting = example("HELLO WORLD");
  const proof = customProof ?? greeting.spelling;
  const [before, remember] = useState<Edit[]>([]),
    [after, redo] = useState<Edit[]>([]);
  const active = useRef<{ id: number; from: Point; ink: Ink } | null>(null),
    group = useRef(""),
    revision = useRef(0),
    [draft, draw] = useState<Ink | null>(null);
  const [scan, show] = useState<Uint8ClampedArray | null>(null),
    [threshold, level] = useState(160),
    [invert, reverse] = useState(false);
  const logo = useRef<HTMLInputElement>(null),
    project = useRef<HTMLInputElement>(null);
  const glyph = letters[current],
    sides = bearings[current] ?? [space / 2, space / 2],
    pending = useMemo(() => scan ? bitmap(scan, threshold, invert) : null, [scan, threshold, invert]);
  const chosen = pending || draft || glyph || empty();
  const tab = chars.findIndex((s) => s.includes(current));
  const [cursor, aim] = useState<Point | null>(null);
  function change(family: Family, field = "") {
    // A finger and the keys draw without a click, and the design button has to know that there is work to lose.
    window.loadoutOpenWork = true;
    if (!field || group.current !== field)
      remember((b) => [...b.slice(-59), { prior: data, next: family }]);
    else
      remember((b) => [...b.slice(0, -1), { prior: b.at(-1)?.prior ?? data, next: family }]);
    group.current = field;
    revision.current++;
    redo([]);
    update(family);
    notify("");
  }
  function resetTools() {
    revision.current++;
    group.current = "";
    show(null);
    draw(null);
    active.current = null;
    if (!document.activeElement?.matches(".fontlab .drawing")) aim(null);
    notify("");
  }
  function take(ch: string) {
    resetTools();
    update({ ...data, current: ch });
  }
  function navigate(by: number) {
    take(alphabet[(alphabet.indexOf(current) + by + alphabet.length) % alphabet.length]);
  }
  function setGlyph(ink: Ink) {
    resetTools();
    if (ink.every((v, i) => v === (glyph?.[i] ?? 0))) return;
    const out = { ...letters };
    if (ink.some(Boolean)) out[current] = ink;
    else delete out[current];
    change({ ...data, letters: out });
  }
  function undo() {
    resetTools();
    if (scan || draft) return;
    const edit = before.at(-1);
    if (!edit) return;
    remember(before.slice(0, -1));
    redo((a) => [...a, edit]);
    update(edit.prior);
  }
  function forward() {
    resetTools();
    if (scan || draft) return;
    const edit = after.at(-1);
    if (!edit) return;
    redo(after.slice(0, -1));
    remember((a) => [...a, edit]);
    update(edit.next);
  }
  function getPoint(e: PointerEvent<SVGSVGElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    return [
      clamp(((e.clientX - rect.left) / rect.width) * width, 0, width),
      clamp(((e.clientY - rect.top) / rect.height) * height, 0, height),
    ];
  }
  function stroke(e: PointerEvent<SVGSVGElement>) {
    const pen = active.current;
    if (!e.isPrimary || (pen && e.pointerId !== pen.id)) return;
    const p = getPoint(e);
    aim(p);
    if (!pen || scan) return;
    brush(pen.ink, pen.from, p, size, tool === "erase");
    pen.from = p;
    draw(pen.ink.slice());
  }
  async function importImage(file: File) {
    const ticket = ++revision.current;
    try {
      if (file.size > 12000000 || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error();
      const img = await createImageBitmap(file);
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d")!,
        scale = Math.min((width - 8) / img.width, 80 / img.height);
      const w = img.width * scale,
        h = img.height * scale;
      try {
        if (ticket !== revision.current) return;
        ctx.drawImage(img, (width - w) / 2, baseline - h, w, h);
      } finally {
        img.close();
      }
      show(ctx.getImageData(0, 0, width, height).data);
      notify("");
    } catch {
      if (ticket === revision.current) notify("Choose a legible PNG, JPG or WebP under 12 MB.");
    }
  }
  async function open(file: File) {
    const ticket = ++revision.current;
    try {
      if (file.size > 1700000) throw Error();
      const next = readProject(await file.text());
      if (ticket !== revision.current) return;
      resetTools();
      change(next);
    } catch {
      if (ticket === revision.current) notify("Choose a FontLab project saved as JSON.");
    }
  }
  function save() {
    const compact = Object.fromEntries(
      Object.entries(letters).map(([k, v]) => [k, v.join("")]),
    );
    download(JSON.stringify({ ...data, name, letters: compact }), "fontlab.json");
  }
  async function generate() {
    busySet(true);
    try {
      const { compile, cleanName } = await import("./opentype");
      const familyName = cleanName(displayed.spelling);
      const binary = compile(familyName, letters, space, smooth, bearings, wordSpace);
      const face = new FontFace("FontLabProof", binary);
      await face.load();
      download(
        new Blob([binary], { type: "font/otf" }),
        familyName.replace(/ /g, "-") + ".otf",
      );
      notify({ count: Object.keys(letters).length });
    } catch (e) {
      notify(
        e instanceof FontExportError
          ? e
          : "The font could not be created. Check your imported characters and try again.",
      );
    } finally {
      busySet(false);
    }
  }
  function adjustSide(index: number, value: number) {
    const pair: [number, number] = [sides[0], sides[1]];
    pair[index] = value;
    change({ ...data, bearings: { ...bearings, [current]: pair } }, "side" + index);
  }
  function shortcut(e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing) return;
    const target = e.target;
    if (!(target instanceof HTMLElement) ||
      (target !== document.body && !target.closest(".fontlab")) ||
      target.isContentEditable) return;
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === "s") {
      e.preventDefault();
      if (!draft && !scan) save();
      return;
    }
    if (target instanceof HTMLInputElement && target.type === "text") return;
    if (e.ctrlKey || e.metaKey) {
      if (key === "z" && !e.shiftKey) undo();
      else if (key === "y" || key === "z") forward();
      else return;
    } else if (key === "escape") resetTools();
    else if (scan || draft || e.altKey || target instanceof HTMLInputElement) return;
    else if (key === "arrowleft" || key === "arrowright") navigate(key === "arrowleft" ? -1 : 1);
    else if (e.key.length === 1 && alphabet.includes(e.key)) take(e.key);
    else return;
    e.preventDefault();
  }
  useEffect(() => {
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  function stamp(e: ReactKeyEvent<HTMLDivElement>) {
    if (scan || draft || e.altKey || e.ctrlKey || e.metaKey) return;
    const [x, y] = cursor ?? [width / 2, height / 2];
    const n = e.shiftKey ? 8 : 1;
    if (e.key === "ArrowUp") aim([x, Math.max(0, y - n)]);
    else if (e.key === "ArrowDown") aim([x, Math.min(height, y + n)]);
    else if (e.key === "ArrowLeft") aim([Math.max(0, x - n), y]);
    else if (e.key === "ArrowRight") aim([Math.min(width, x + n), y]);
    else if (e.key === " " || e.key === "Enter") {
      const ink = glyph?.slice() ?? empty();
      brush(ink, [x, y], [x, y], size, tool === "erase");
      setGlyph(ink);
      aim([x, y]);
    } else return;
    e.preventDefault();
  }
  return (
    <section className="fontlab" onBlur={() => { group.current = ""; }}>
      <div className="intro">
        <div>
          <h1>Typeface editor</h1>
          <p>Draw your own alphabet or edit the sample letters.</p>
        </div>
        <div className="tools">
          <button
            type="button"
            className="btn"
            onClick={() => project.current?.click()}
          >
            <FolderOpen />
            Open
          </button>
          <input
            hidden
            type="file"
            accept=".json"
            ref={project}
            onChange={(e) => {
              if (e.target.files?.[0]) open(e.target.files[0]);
              e.target.value = "";
            }}
          />
          <button type="button" className="btn" disabled={!!scan || !!draft} onClick={save}>
            <Save />
            Save project
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={busy || !Object.keys(letters).length || !!scan || !!draft}
            onClick={generate}
          >
            <Download />
            <span translate="no">{busy ? t("Checking…") : t("Export OTF")}</span>
          </button>
        </div>
      </div>
      {msg && (
        <p className="message" role="status" translate="no">
          {noticeText(msg)}
        </p>
      )}
      <div className="deck">
        <div className="stack">
          <div className="card">
            <div className="bar">
              <div className="panes">
                <button
                  type="button"
                  aria-pressed={tool === "pen"}
                  onClick={() => mode("pen")}
                >
                  <PenLine />
                  Pen
                </button>
                <button
                  type="button"
                  aria-pressed={tool === "erase"}
                  onClick={() => mode("erase")}
                >
                  <Eraser />
                  Eraser
                </button>
              </div>
              <label className="check">
                Size{" "}
                <input
                  type="range"
                  style={{ width: 95 }}
                  min={2}
                  max={26}
                  value={size}
                  onChange={(e) => setSize(+e.target.value)}
                />
                <span className="code">{number.format(size)}</span>
              </label>
              <div className="tools">
                <button
                  type="button"
                  className="tool"
                  aria-label="Undo"
                  title="Undo (Ctrl+Z)"
                  disabled={!before.length && !scan && !draft}
                  onClick={undo}
                >
                  <Undo2 />
                </button>
                <button
                  type="button"
                  className="tool"
                  aria-label="Redo"
                  title="Redo (Ctrl+Shift+Z)"
                  disabled={!after.length || !!scan || !!draft}
                  onClick={forward}
                >
                  <Redo2 />
                </button>
                <button
                  type="button"
                  className="tool"
                  aria-label="Drawing guides"
                  aria-pressed={grid}
                  onClick={() => setGrid(!grid)}
                >
                  <Grid2X2 />
                </button>
                <button
                  type="button"
                  className="tool"
                  aria-label="Clear letter"
                  disabled={!glyph || !!scan || !!draft}
                  onClick={() => setGlyph(empty())}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
            <div
              className="stage drawing"
              role="application"
              translate="no"
              aria-label={t("Move the brush with the arrow keys. Hold Shift to move farther. Press Space to draw.")}
              tabIndex={0}
              onKeyDown={stamp}
              onFocus={() => aim([width / 2, height / 2])}
              onBlur={() => aim(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!active.current && e.dataTransfer.files[0])
                  importImage(e.dataTransfer.files[0]);
              }}
            >
              <svg
                role="img"
                aria-label={t("Drawing board for {glyph}", { glyph: isolatedGlyph(current) })}
                viewBox={"0 0 " + width + " " + height}
                onPointerDown={(e) => {
                  if (scan || !e.isPrimary || e.button !== 0 || active.current) return;
                  revision.current++;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  active.current = { id: e.pointerId, from: getPoint(e), ink: glyph?.slice() ?? empty() };
                  stroke(e);
                }}
                onPointerMove={stroke}
                onPointerLeave={() => {
                  if (!document.activeElement?.matches(".fontlab .drawing")) aim(null);
                }}
                onPointerUp={(e) => {
                  const pen = active.current;
                  if (pen?.id !== e.pointerId) return;
                  stroke(e);
                  setGlyph(pen.ink);
                }}
                onPointerCancel={(e) => { if (active.current?.id === e.pointerId) resetTools(); }}
                onLostPointerCapture={(e) => { if (active.current?.id === e.pointerId) resetTools(); }}
              >
                <rect width={width} height={height} fill="white" />
                {grid && (
                  <>
                    <pattern
                      id="glyph-grid"
                      width="8"
                      height="8"
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d="M0 8V0H8"
                        fill="none"
                        stroke="#e2dee9"
                        strokeWidth=".35"
                      />
                    </pattern>
                    <rect
                      width={width}
                      height={height}
                      fill="url(#glyph-grid)"
                    />
                    <path
                      d="M0 8H96 M0 32H96 M0 104H96 M48 0V112"
                      stroke="#ab95ce"
                      strokeDasharray="1 1.2"
                      strokeWidth=".28"
                    />
                    <path d="M0 88H96" stroke="#8958d2" strokeWidth=".4" />
                  </>
                )}
                {!glyph && !draft && !pending && (
                  <text
                    x="48"
                    y="88"
                    textAnchor="middle"
                    fontSize="90"
                    fill="#ece8f3"
                  >
                    {current}
                  </text>
                )}
                <Glyph ink={chosen} smooth={smooth} />
                {cursor && !scan && (
                  <circle
                    cx={cursor[0]}
                    cy={cursor[1]}
                    r={size / 2}
                    fill={tool === "pen" ? "#6e48c55c" : "white"}
                    stroke="#8256d8"
                    strokeWidth=".36"
                  />
                )}
              </svg>
              <span className="code">
                {current} · U+
                {current
                  .charCodeAt(0)
                  .toString(16)
                  .padStart(4, "0")
                  .toUpperCase()}
              </span>
            </div>
            <div className="bar">
              {pending ? (
                <>
                  <label>
                    Ink threshold
                    <input
                      type="range"
                      min={1}
                      max={255}
                      value={threshold}
                      onChange={(e) => level(+e.target.value)}
                    />
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={invert}
                      onChange={(e) => reverse(e.target.checked)}
                    />
                    Invert
                  </label>
                  <div className="tools">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => show(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={!pending.some(Boolean)}
                      onClick={() => setGlyph(pending)}
                    >
                      Use glyph
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="tools">
                    <button
                      type="button"
                      className="tool"
                      aria-label="Previous glyph"
                      onClick={() => navigate(-1)}
                    >
                      <ChevronLeft />
                    </button>
                    <b>{current}</b>
                    <button
                      type="button"
                      className="tool"
                      aria-label="Next glyph"
                      onClick={() => navigate(1)}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                  <input
                    ref={logo}
                    hidden
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      if (e.target.files?.[0]) importImage(e.target.files[0]);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() => logo.current?.click()}
                  >
                    <Upload />
                    Trace letter from image
                  </button>
                </>
              )}
            </div>
            {!pending && (
              <div className="bar">
                <div className="tools">
                  <button type="button" className="tool" title="Copy glyph" aria-label="Copy glyph"
                    disabled={!glyph || !!draft} onClick={() => copy(glyph.slice())}><Copy /></button>
                  <button type="button" className="tool" title="Paste glyph" aria-label="Paste glyph"
                    disabled={!copied || !!draft} onClick={() => copied && setGlyph(copied.slice())}><ClipboardPaste /></button>
                </div>
                <div className="tools">
                  {([
                    ["Flip horizontally", FlipHorizontal, 0, 0, "x"],
                    ["Flip vertically", FlipVertical, 0, 0, "y"],
                    ["Move left", ArrowLeft, -1, 0],
                    ["Move right", ArrowRight, 1, 0],
                    ["Move up", ArrowUp, 0, -1],
                    ["Move down", ArrowDown, 0, 1],
                  ] as const).map(([label, Icon, dx, dy, flip]) => (
                    <button type="button" className="tool" title={label} aria-label={label}
                      key={label} disabled={!glyph || !!draft}
                      onClick={(e) => {
                        const step = e.shiftKey ? 8 : 1;
                        const moved = transform(glyph, dx * step, dy * step, flip);
                        if (moved === glyph) notify("Moving farther would cut off the glyph.");
                        else setGlyph(moved);
                      }}>
                      <Icon />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="card controls">
            <div className="tools end">
              <h2>Type specimen</h2>
              <span className="hint">Undrawn characters appear grey</span>
            </div>
            {customProof === null && proof !== greeting.native && (
              <p className="hint" translate="no">
                {t("Latin spelling of “{text}”", { text: greeting.native })}
              </p>
            )}
            <input
              className="field"
              aria-label="Preview text"
              dir="auto"
              value={proof}
              maxLength={100}
              onChange={(e) => write(e.target.value)}
            />
            <Proof text={proof} data={data} />
          </div>
        </div>
        <div className="card controls">
          <div className="part">
            <label>
              <span>
                Font family
                {displayed.native !== displayed.spelling && (
                  <bdi className="hint" translate="no"> · {displayed.native}</bdi>
                )}
              </span>
              <input
                className="field"
                dir="ltr"
                translate="no"
                title={t("Use letters A–Z or a–z, digits, spaces and hyphens.")}
                placeholder={fallback.spelling}
                value={name}
                maxLength={32}
                onChange={(e) =>
                  change({
                    ...data,
                    name: e.target.value.replace(/[^a-zA-Z0-9 -]/g, ""),
                  }, "name")
                }
              />
            </label>
            <label>
              <span translate="no">{t("Letter spacing ·")} {number.format(space)}</span>
              <input
                type="range"
                min={2}
                max={20}
                value={space}
                onPointerUp={() => { group.current = ""; }}
                onChange={(e) => change({ ...data, space: +e.target.value }, "space")}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={smooth}
                onChange={(e) => change({ ...data, smooth: e.target.checked })}
              />
              Soften pixel corners
            </label>
            <details>
              <summary translate="no">{t("Spacing options ·")} <bdi dir="ltr">{current}</bdi></summary>
              <div className="part">
                <label>
                  <span translate="no">
                    {t("Word space ·")}{" "}
                    <bdi dir="ltr">{number.format(wordSpace)} / {number.format(1000)} em</bdi>
                  </span>
                  <input type="range" min={90} max={900} value={wordSpace}
                    onPointerUp={() => { group.current = ""; }}
                    onChange={(e) => change({ ...data, wordSpace: +e.target.value }, "words")} />
                </label>
                {["Left bearing", "Right bearing"].map((label, i) => (
                  <label key={label}>
                    <span translate="no">{t(label)} · {number.format(sides[i])}</span>
                    <input type="range" min={0} max={24} step={0.5} value={sides[i]}
                      onPointerUp={() => { group.current = ""; }}
                      onChange={(e) => adjustSide(i, +e.target.value)} />
                  </label>
                ))}
                <p className="hint">Custom bearings replace global spacing for this character.</p>
                <button type="button" className="btn" disabled={!bearings[current]}
                  onClick={() => {
                    const next: Bearings = { ...bearings };
                    delete next[current];
                    change({ ...data, bearings: next });
                  }}>Use global spacing</button>
              </div>
            </details>
          </div>
          <div className="part">
            <div className="tools end">
              <h2>Characters</h2>
              <span className="code" translate="no">
                {number.format(Object.keys(letters).length)} / {number.format(alphabet.length)}
              </span>
            </div>
            <div className="panes">
              {characterGroups.map(([name, title], i) => (
                <button
                  type="button"
                  key={name}
                  title={t(title)}
                  translate="no"
                  dir="ltr"
                  aria-pressed={tab === i}
                  onClick={() => take(chars[i][0])}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="letters">
              {Array.from(chars[tab]).map((c) => (
                <button
                  type="button"
                  key={c}
                  translate="no"
                  aria-label={t("Edit {glyph}", { glyph: isolatedGlyph(c) })}
                  title={c}
                  aria-pressed={current === c}
                  onClick={() => take(c)}
                >
                  {letters[c] ? (
                    <svg aria-hidden="true" viewBox="0 0 96 112">
                      <Glyph ink={letters[c]} smooth={smooth} />
                    </svg>
                  ) : (
                    c
                  )}
                </button>
              ))}
            </div>
            <p className="hint">
              Select a character or type it on your keyboard. Trace the guide
              or drop a tightly cropped image of the letter onto the board.
              The violet line marks the baseline. Use Tab to reach the board,
              the arrow keys to move the brush and Space to draw.
            </p>
          </div>
          <div className="part">
            <div className="split">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  resetTools();
                  change({ ...data, name: { preset: "My Hand" }, letters: {}, bearings: {}, current: "A" });
                }}
              >
                Start blank
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  resetTools();
                  change(initial());
                }}
              >
                Load sample
              </button>
            </div>
            <p className="hint">
              Save your project to edit it later. The exported font includes
              the characters you’ve drawn and a space.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
