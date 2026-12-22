![The front page of FontLab: the word "hand" on ruled paper, its a drawn by hand](.github/screenshot.jpg)

# FontLab

Draw your own letters and turn them into a font. On screen with a mouse, a pen or a finger, or on paper with a felt pen and a photo.

**[Open FontLab](https://fontlab.deadlymind.com)**. It is free, needs no account, and belongs to [Loadout](https://deadlymind.com/en/loadout).

## What it can do

- **Draw 87 characters** on guide lines with a fine liner, a brush or a marker. Width, angle and smoothing can still be changed after a letter is drawn, because the strokes are kept, not only their outline.
- **Write on paper instead.** Download the sheet as PDF or PNG for A4 or Letter, fill the boxes, take a photo. FontLab finds the corner marks, lays the sheet flat, evens out shadows and traces every letter. You choose which ones to keep. A filled sample sheet is included.
- **Trace a single letter** from any picture.
- **Even spacing by itself.** The white around each letter is measured from its shape, pairs such as "To" are kerned, and both can be corrected by dragging the white between two letters.
- **Accents and signs for free.** From the 87 drawings FontLab makes over 300 more characters: é, ü, ł, ß, ấ, quotes, dashes, fractions, currency signs. Any other character can be drawn too.
- **Download** OpenType (.otf), TrueType (.ttf), web font (.woff), a set of light, regular and bold, or a proof sheet as PDF.
- **Nothing gets lost.** The font you are working on is kept in the browser, undo goes back 80 steps, and a project file takes all strokes to another device. Projects of the first version still open.
- Works with the keyboard, on a phone, without a connection after the first visit, in light and dark, and in 20 languages.

## Privacy

Everything happens in your browser. There is no server that could receive drawings or photos, no account, no analytics. The current font, your language and your theme stay in this browser's storage; the privacy page has a button that clears the saved work.

## How it is built

Next.js, exported as static files, React and TypeScript. The font engine in `src/engine` has no dependencies and does not know about the page.

- **The stroke is the source.** A letter is stored as what the hand did. Its ink is computed as a signed distance field (`field.ts`), the edge is read out of it with marching squares (`edge.ts`), and a curve fitter after Philip J. Schneider turns some 900 edge points into about 26 points with handles at the extremes, the way a type designer would place them (`fit.ts`). Strokes that cross melt into one shape, and the eraser works in the same field.
- **Its own font writer.** `otf/` writes CFF, TrueType and WOFF files byte by byte: shared outlines as subroutines, quadratic curves for TrueType, class kerning in GPOS. The tests read the files back with opentype.js, and the browser tests load every download as a font.
- **Spacing by area.** `spacing.ts` looks at each letter row by row from both sides and moves it until the white next to it is as large as everywhere else. What still stands out becomes a kerning value.
- **Reading paper.** `sheet/find.ts` looks for four ring marks and a strip of squares that says which boxes are on the sheet and which way up it lies. A projective map straightens the photo, and each box is traced against its own paper tone. This runs in a worker. The tests photograph an invented sheet from an angle, upside down and with a hard shadow.
- **PDF without a library.** The paper sheet and the proof are vector files written by `pdf.ts`.
- **Fonts while you draw.** After every stroke the whole font is cast again in slices of a few milliseconds and put on the page with the FontFace API. On the front page, the letter you draw replaces its box in every headline.
- **The site eats its own cooking.** Headlines are set in a font that the engine makes from `starter.ts` while the site is built (`src/app/fonts`).

## Development

Node.js 26.15.1.

```
npm ci
npm run dev      # http://localhost:3000
npm run check    # lint, types, unit tests, static build into out/
npm run e2e      # browser tests against out/
```

`src/editor` is the workspace, `src/home` the front page, `src/reader` the worker for photos, `src/kit` is shared by all Loadout apps. A push to `main` tests the project and publishes the static site with a SHA-256 checksum.
