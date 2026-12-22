import { castFor, setLine, together } from "@/engine/face";
import { starter } from "@/engine/starter";
import { pathData } from "@/engine/vector";
import { product } from "@/site/product";
import "@/site/leaf.css";

export const metadata = { title: { absolute: `Page not found · ${product.name}` }, robots: { index: false } };

export default function NotFound() {
  const { glyphs, width } = setLine(castFor("4", starter()), "4");
  const four = pathData(together(glyphs[0].glyph.pieces).contours);
  const gap = 520;
  return (
    <section className="lost">
      <svg viewBox={`0 -720 ${width * 2 + gap} 820`} role="img" aria-label="404">
        <path className="heights-line" d="M-4000 -700H8000M-4000 -470H8000" />
        <path className="heights-base" d="M-4000 0H8000" />
        <path className="heights-ink" d={four} />
        <rect x={width + 20} y={-642} width={gap - 40} height={642} fill="none" stroke="var(--pen)" strokeWidth={14} />
        <path className="heights-ink" transform={`translate(${width + gap} 0)`} d={four} />
      </svg>
      <h1 className="hand">Page not found</h1>
      <p className="lead">Nobody has drawn this one yet.</p>
      <p className="leaf-go">
        <a className="btn btn-main" href="/editor/">
          Open editor
        </a>
        <a href="/">Home</a>
      </p>
    </section>
  );
}
