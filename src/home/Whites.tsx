"use client";
// The white between letters, coloured in: what automatic spacing looks at.
import { useDeferredValue, useId, useMemo, useState } from "react";
import { Dial } from "@/board/Dial";
import { castFor, setLine, together, usualSpacing } from "@/engine/face";
import { whiteBetween } from "@/engine/white";
import { pathData } from "@/engine/vector";
import { gap } from "@/hand/gap";
import { sample } from "@/hand/covers";
import { useLocale } from "@/use-locale";
import { useHands } from "./Hands";

export function Whites() {
  useLocale();
  const id = useId();
  const { letters } = useHands();
  const [space, setSpace] = useState<number>(usualSpacing.space);
  const [kerning, setKerning] = useState(true);
  const wanted = useDeferredValue(space);
  const phrase = sample("Tawny Yaks Await");
  const lines = useMemo(() => {
    const face = castFor(phrase, { a: gap, ...letters }, { ...usualSpacing, space: wanted, kerning });
    return phrase.split(" ").map((word) => {
      const line = setLine(face, word);
      const whites = line.glyphs.slice(1).map((after, at) => ({ ...whiteBetween(line.glyphs[at], after, wanted), kern: after.kern }));
      return { word, width: line.width, whites, letters: line.glyphs.map(({ glyph, x }) => ({ x, path: pathData(together(glyph.pieces).contours) })) };
    });
  }, [phrase, letters, wanted, kerning]);
  return (
    <section className="whites">
      <div className="whites-text">
        <h2 className="hand">The white between letters counts</h2>
        <p>FontLab measures the shapes and evens out the white between them. Where the usual space looks too wide, as between T and a, it moves the letters closer. That is called kerning, and it goes into your font.</p>
      </div>
      <div className="whites-words" translate="no" data-user-content="">
        {lines.map(({ word, width, whites, letters: shapes }) => (
          <svg key={word} viewBox={`0 -740 ${Math.max(1, width)} 1100`} style={{ width: `${width / 1000}em` }} role="img" aria-label={word}>
            <path className="whites-base" d={`M0 0H${width}`} />
            {whites.map((white, at) => (
              <path key={at} className="whites-white" data-moved={white.kern !== 0} d={white.path} />
            ))}
            {shapes.map(({ path, x }, at) => (
              <path key={at} className="whites-ink" d={path} transform={`translate(${x} 0)`} />
            ))}
            {whites.map((white, at) => (
              <text key={at} x={white.middle} y={310} textAnchor="middle" data-moved={white.kern !== 0}>
                {white.kern > 0 ? `+${white.kern}` : String(white.kern).replace("-", "\u2212")}
              </text>
            ))}
          </svg>
        ))}
      </div>
      <div className="whites-tools">
        <Dial label="White between letters" value={space} min={0} max={200} onChange={setSpace} />
        <label className="switch" htmlFor={id}>
          <input id={id} type="checkbox" checked={kerning} onChange={(event) => setKerning(event.currentTarget.checked)} />
          Kerning
        </label>
      </div>
    </section>
  );
}
