import { castFor, setLine, together } from "@/engine/face";
import { guides } from "@/engine/letter";
import { starter } from "@/engine/starter";
import { pathData } from "@/engine/vector";
import { Leaf, Row } from "@/site/Leaf";
import { pageMetadata } from "@/site/product";

export const metadata = pageMetadata("/guide/", "How it works", "How to draw letters, read them from paper, set their spacing and install the finished font.");

/** Letters that touch every guide line, drawn while the site is built. */
function Heights() {
  const word = "Halfpage";
  const { glyphs, width } = setLine(castFor(word, starter()), word);
  const lines = [guides.ascender, guides.capital, guides.small, guides.descender];
  return (
    <figure className="heights">
      <svg viewBox={`0 -790 ${width} 1060`} role="img" aria-label="A word on its guide lines">
        {lines.map((y) => (
          <path key={y} className="heights-line" d={`M-4000 ${-y}H8000`} />
        ))}
        <path className="heights-base" d="M-4000 0H8000" />
        {glyphs.map(({ glyph, x, index }) => (
          <path key={index} className="heights-ink" transform={`translate(${x} 0)`} d={pathData(together(glyph.pieces).contours)} />
        ))}
      </svg>
      <ul>
        <li>
          <strong>Red line</strong> Every letter stands on it. Round letters may dip a hair below.
        </li>
        <li>
          <strong>Middle line</strong> The height of a, e, o and most small letters.
        </li>
        <li>
          <strong>Upper lines</strong> Capitals and digits end at the first, l, h and f at the second.
        </li>
        <li>
          <strong>Lowest line</strong> Tails of g, p and y reach down to it.
        </li>
      </ul>
    </figure>
  );
}

export default function Page() {
  return (
    <Leaf title="How it works" lead="Draw 87 characters, on screen or on paper. FontLab looks after the outlines, the spacing, the accents and the file." figure={<Heights />}>
      <Row title="Draw">
        <p>Pick a letter and draw it as you would write it. Several strokes are fine. The first letters go fastest in groups that share a movement: o, c, e and a, then n, h, m and u.</p>
        <p>The nib is only laid on afterwards. You can change width, angle and smoothing of a letter you have already drawn, or give the whole alphabet another pen.</p>
      </Row>
      <Row title="Or use paper">
        <p>Download the paper sheet, print it on A4 or Letter paper and write one character in each box with a dark felt pen. Stand on the red line and leave the corner marks free.</p>
        <p>Take a photo from above with all four marks in the picture. FontLab lays the sheet flat, evens out shadows and shows you every letter it found. You decide which ones to keep.</p>
      </Row>
      <Row title="Space">
        <p>The white on both sides of a letter comes from its shape, and pairs such as T and o are moved together. Type your own words into the text field to see it at work.</p>
        <p>If a pair still looks wrong, open the spacing view and drag the white between the two letters. Your correction stays, whatever else you change.</p>
      </Row>
      <Row title="Vary">
        <p>A hand never writes a letter the same way twice. So your font gets two more forms of every letter and digit, a little different in slant, size and curve. The three take turns as you type.</p>
        <p>The Variation slider beside your text sets how far they differ. At 0 every a looks like the one you drew.</p>
      </Row>
      <Row title="Download">
        <p>The font comes as OTF for most programs, as TTF for older ones and as WOFF for websites. A set of light, regular and bold is made from the same strokes, and the proof sheet shows everything on paper.</p>
        <p>Keep the project file as well. It holds your strokes, so you can go on drawing on any other device.</p>
      </Row>
      <Row title="Install" id="install">
        <dl>
          <div>
            <dt>Windows</dt>
            <dd>Double-click the font file, then choose Install.</dd>
          </div>
          <div>
            <dt>Mac</dt>
            <dd>Double-click the font file, then choose Install in Font Book.</dd>
          </div>
          <div>
            <dt>iPhone and iPad</dt>
            <dd>Use an app that installs fonts, then find the font under Settings, General, Fonts.</dd>
          </div>
          <div>
            <dt>Android</dt>
            <dd>Android cannot install a font for all apps. Many drawing and design apps can open the file as a font of their own.</dd>
          </div>
          <div>
            <dt>Linux</dt>
            <dd>Copy the file into the folder .local/share/fonts in your home folder.</dd>
          </div>
        </dl>
        <p>Unpack a ZIP file first. Close programs that were open and start them again, or the font may be missing from their list.</p>
        <p className="leaf-go">
          <a className="btn btn-main" href="/editor/">
            Open editor
          </a>
          <a href="/faq/">Read the FAQ</a>
        </p>
      </Row>
    </Leaf>
  );
}
