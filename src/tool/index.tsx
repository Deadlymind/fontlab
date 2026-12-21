"use client";
import { useMemo, useState, useRef, type PointerEvent } from "react";
import {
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
import {
  type Ink,
  type Point,
  type SetOfLetters,
  baseline,
  brush,
  empty,
  width,
  height,
  chars,
  readProject,
  measure,
  asPath,
  outlines,
  bitmap,
} from "./letters";
import { starter } from "./sample";
import { download, clamp } from "./util";
import "./studio.css";

const alphabet = chars.join("");
type Family = {
  name: string;
  letters: SetOfLetters;
  space: number;
  smooth: boolean;
};
function initial(): Family {
  return { name: "Jetstream", letters: starter(), space: 10, smooth: true };
}
function Glyph({ ink, smooth }: { ink: Ink; smooth: boolean }) {
  const d = useMemo(() => asPath(outlines(ink, smooth)), [ink, smooth]);
  return <path fill="currentColor" d={d} fillRule="evenodd" />;
}
function Proof({
  text,
  letters,
  space,
  smooth,
}: {
  text: string;
  letters: SetOfLetters;
  space: number;
  smooth: boolean;
}) {
  return (
    <div role="img" className="proof" aria-label={text}>
      {Array.from(text).map((c, i) => {
        const key = c + "-" + i,
          ink = letters[c];
        if (!ink) return <span key={key}>{c === " " ? " " : c}</span>;
        const { left, span } = measure(ink);
        return (
          <svg
            key={key}
            aria-hidden="true"
            width={(span + space) * 0.66}
            height={height * 0.66}
            viewBox={[left - space / 2, 0, span + space, height].join(" ")}
          >
            <Glyph ink={ink} smooth={smooth} />
          </svg>
        );
      })}
    </div>
  );
}
export default function FontLab() {
  const [data, update] = useState(initial);
  const { name, letters, space, smooth } = data;
  const [current, select] = useState("A"),
    [tool, mode] = useState("pen"),
    [size, setSize] = useState(10),
    [grid, setGrid] = useState(true);
  const [proof, write] = useState("HELLO WORLD"),
    [msg, notify] = useState(""),
    [busy, busySet] = useState(false);
  const [before, remember] = useState<Family[]>([]),
    [after, redo] = useState<Family[]>([]);
  const last = useRef<Point | null>(null),
    [draft, draw] = useState<Ink | null>(null);
  const [scan, show] = useState<Uint8ClampedArray | null>(null),
    [threshold, level] = useState(160),
    [invert, reverse] = useState(false);
  const logo = useRef<HTMLInputElement>(null),
    project = useRef<HTMLInputElement>(null);
  const glyph = letters[current],
    pending = scan ? bitmap(scan, threshold, invert) : null;
  const chosen = pending || draft || glyph || empty();
  const tab = chars.findIndex((s) => s.includes(current));
  const [cursor, aim] = useState<Point | null>(null);
  function change(family: Family) {
    remember((b) => [...b.slice(-29), data]);
    redo([]);
    update(family);
    notify("");
  }
  function take(ch: string) {
    select(ch);
    show(null);
    draw(null);
    last.current = null;
    notify("");
  }
  function setGlyph(ink: Ink) {
    const out = { ...letters };
    if (ink.some(Boolean)) out[current] = ink;
    else delete out[current];
    change({ ...data, letters: out });
    show(null);
  }
  function undo() {
    const prior = before.at(-1);
    if (!prior) return;
    remember(before.slice(0, -1));
    redo((a) => [...a, data]);
    update(prior);
    show(null);
  }
  function forward() {
    const next = after.at(-1);
    if (!next) return;
    redo(after.slice(0, -1));
    remember((a) => [...a, data]);
    update(next);
    show(null);
  }
  function getPoint(e: PointerEvent<SVGSVGElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    return [
      clamp(((e.clientX - rect.left) / rect.width) * width, 0, width),
      clamp(((e.clientY - rect.top) / rect.height) * height, 0, height),
    ];
  }
  function stroke(e: PointerEvent<SVGSVGElement>) {
    const p = getPoint(e);
    aim(p);
    if (!last.current || scan) return;
    const ink = (draft || glyph || empty()).slice();
    brush(ink, last.current, p, size, tool === "erase");
    last.current = p;
    draw(ink);
  }
  async function importImage(file: File) {
    try {
      if (file.size > 12000000) throw Error();
      const img = await createImageBitmap(file);
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d")!,
        scale = Math.min((width - 8) / img.width, 80 / img.height);
      const w = img.width * scale,
        h = img.height * scale;
      ctx.drawImage(img, (width - w) / 2, baseline - h, w, h);
      img.close();
      show(ctx.getImageData(0, 0, width, height).data);
      notify("");
    } catch {
      notify("Choose a legible PNG, JPG or WebP under 12 MB.");
    }
  }
  async function open(file: File) {
    try {
      if (file.size > 1700000) throw Error();
      const next = readProject(await file.text());
      change(next);
      take(Object.keys(next.letters)[0] || "A");
    } catch {
      notify("Choose a FontLab project saved as JSON.");
    }
  }
  function save() {
    const compact = Object.fromEntries(
      Object.entries(letters).map(([k, v]) => [k, v.join("")]),
    );
    download(JSON.stringify({ ...data, letters: compact }), "fontlab.json");
  }
  async function generate() {
    busySet(true);
    try {
      const { compile, cleanName } = await import("./opentype");
      const binary = compile(name, letters, space, smooth);
      const face = new FontFace("FontLabProof", binary);
      await face.load();
      download(
        new Blob([binary], { type: "font/otf" }),
        cleanName(name).replace(/ /g, "-") + ".otf",
      );
      notify(
        "Font verified in your browser. The download includes " +
          Object.keys(letters).length +
          " drawn characters and a space.",
      );
    } catch (e) {
      notify(
        e instanceof Error && e.message.startsWith("Remove")
          ? e.message
          : "The font could not be created. Check your imported characters and try again.",
      );
    } finally {
      busySet(false);
    }
  }
  return (
    <section className="fontlab">
      <div className="intro">
        <div>
          <h1>Typeface editor</h1>
          <p>Draw your own alphabet or reshape the starter lettering.</p>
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
          <button type="button" className="btn" onClick={save}>
            <Save />
            Save project
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={busy || !Object.keys(letters).length || !!scan}
            onClick={generate}
          >
            <Download />
            {busy ? "Checking…" : "Export OTF"}
          </button>
        </div>
      </div>
      {msg && (
        <p className="message" role="status">
          {msg}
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
                <span className="code">{size}</span>
              </label>
              <div className="tools">
                <button
                  type="button"
                  className="tool"
                  aria-label="Undo"
                  disabled={!before.length}
                  onClick={undo}
                >
                  <Undo2 />
                </button>
                <button
                  type="button"
                  className="tool"
                  aria-label="Redo"
                  disabled={!after.length}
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
                  disabled={!glyph}
                  onClick={() => setGlyph(empty())}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
            <div
              className="stage drawing"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files[0])
                  importImage(e.dataTransfer.files[0]);
              }}
            >
              <svg
                role="img"
                aria-label={"Drawing board for " + current}
                viewBox={"0 0 " + width + " " + height}
                onPointerDown={(e) => {
                  if (scan || !e.isPrimary) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  last.current = getPoint(e);
                  stroke(e);
                }}
                onPointerMove={stroke}
                onPointerLeave={() => aim(null)}
                onLostPointerCapture={() => {
                  if (draft) setGlyph(draft);
                  last.current = null;
                  draw(null);
                }}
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
                      onClick={() =>
                        take(
                          alphabet[
                            (alphabet.indexOf(current) + alphabet.length - 1) %
                              alphabet.length
                          ],
                        )
                      }
                    >
                      <ChevronLeft />
                    </button>
                    <b>{current}</b>
                    <button
                      type="button"
                      className="tool"
                      aria-label="Next glyph"
                      onClick={() =>
                        take(
                          alphabet[
                            (alphabet.indexOf(current) + 1) % alphabet.length
                          ],
                        )
                      }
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
          </div>
          <div className="card controls">
            <div className="tools end">
              <h2>Type specimen</h2>
              <span className="hint">Undrawn characters appear grey</span>
            </div>
            <input
              className="field"
              aria-label="Preview text"
              value={proof}
              maxLength={100}
              onChange={(e) => write(e.target.value)}
            />
            <Proof
              text={proof}
              letters={letters}
              space={space}
              smooth={smooth}
            />
          </div>
        </div>
        <div className="card controls">
          <div className="part">
            <label>
              Font family
              <input
                className="field"
                value={name}
                maxLength={32}
                onChange={(e) =>
                  update({
                    ...data,
                    name: e.target.value.replace(/[^a-zA-Z0-9 -]/g, ""),
                  })
                }
              />
            </label>
            <label>
              Letter spacing · {space}
              <input
                type="range"
                min={2}
                max={20}
                value={space}
                onChange={(e) => update({ ...data, space: +e.target.value })}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={smooth}
                onChange={(e) => update({ ...data, smooth: e.target.checked })}
              />
              Soften pixel corners
            </label>
          </div>
          <div className="part">
            <div className="tools end">
              <h2>Characters</h2>
              <span className="code">
                {Object.keys(letters).length} / {alphabet.length}
              </span>
            </div>
            <div className="panes">
              {["ABC", "abc", "123", "!?#"].map((name, i) => (
                <button
                  type="button"
                  key={name}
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
                  aria-label={"Edit " + c}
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
              Select a character, then draw over the guide or drop a tightly
              cropped letter image on the board. The violet line marks the
              baseline.
            </p>
          </div>
          <div className="part">
            <div className="split">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  change({ ...data, name: "My Hand", letters: {} });
                  take("A");
                }}
              >
                Start blank
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  change(initial());
                  take("A");
                }}
              >
                Load sample
              </button>
            </div>
            <p className="hint">
              Save the project to edit later. Export includes the characters
              you’ve drawn plus a space.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
