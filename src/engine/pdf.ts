// Writes PDF files: vector shapes, and words as Helvetica where that has the
// characters and as a picture where it does not.
import type { Outline } from "./letter";
import { Bytes } from "./otf/bytes";
import { deflated } from "./pack";
import type { Page, Painter } from "./paint";
import type { Contour } from "./vector";

/** Words drawn by the browser: how much ink each pixel has, 0 to 255, and where the baseline is, in pixels from the top. */
export type WordsPicture = { readonly width: number; readonly height: number; readonly baseline: number; readonly ink: Uint8Array };
export type DrawWords = (text: string, pixels: number) => WordsPicture | null;

const points = 72 / 25.4;
const short = (value: number) => String(Math.round(value * 1000) / 1000);
const colourOf = (hex: string) => [1, 3, 5].map((at) => short(Number.parseInt(hex.slice(at, at + 2), 16) / 255)).join(" ");

function path(contours: readonly Contour[]): string {
  let out = "";
  for (const contour of contours) {
    contour.forEach((entry, index) => {
      out += `${entry.map((value) => Math.round(value * 10) / 10).join(" ")} ${index === 0 ? "m" : entry.length === 6 ? "c" : "l"}\n`;
    });
    out += "h\n";
  }
  return `${out}f`;
}

/** Widths of Helvetica from the space on, in thousandths of the font size. */
const helvetica = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const isPlain = (text: string) => /^[ -~]*$/.test(text);
/** What Helvetica can write of a text. */
const plainOf = (text: string) => (isPlain(text) ? text : text.normalize("NFD").replace(/[^ -~]/g, ""));
/** At a font size of 1. */
const plainWidth = (plain: string) => [...plain].reduce((sum, character) => sum + helvetica[character.charCodeAt(0) - 32], 0) / 1000;

export async function pdfFile(pages: readonly Page[], { title, words, date = new Date() }: { title: string; words?: DrawWords; date?: Date }): Promise<Uint8Array<ArrayBuffer>> {
  const objects: Uint8Array[] = [];
  const reserve = () => objects.push(new Uint8Array(0));
  const latin = (text: string) => new Bytes().text(text).done();
  const put = (id: number, body: string, stream?: Uint8Array) => {
    objects[id - 1] = stream ? new Bytes().text(`${body}\nstream\n`).add(stream).text("\nendstream").done() : latin(body);
  };
  const packed = async (id: number, entries: string, data: Uint8Array) => {
    const bytes = await deflated(data);
    put(id, `<< ${entries} /Length ${bytes.length} /Filter /FlateDecode >>`, bytes);
  };

  const catalogue = reserve();
  const tree = reserve();
  const about = reserve();
  const font = reserve();
  put(font, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const shapes = new Map<Outline, number>();
  const pictures = new Map<string, { id: number; picture: WordsPicture }>();
  const measured = new Map<string, number>();
  /** How wide words are at a font size of 1, whoever writes them. */
  const widthOf = (text: string): number => {
    if (isPlain(text) || !words) return plainWidth(plainOf(text));
    const width = measured.get(text) ?? (words(text, 32)?.width ?? 0) / 32;
    measured.set(text, width);
    return width;
  };
  const kids: number[] = [];

  for (const page of pages) {
    const id = reserve();
    const contents = reserve();
    kids.push(id);
    const used = new Set<number>();
    let out = "";
    const later: { id: number; picture: WordsPicture }[] = [];
    const newShapes: { id: number; outline: Outline }[] = [];
    const height = page.height * points;
    const at = (x: number, y: number) => `${short(x * points)} ${short(height - y * points)}`;
    const painter: Painter = {
      rect(x, y, width, tall, colour) {
        out += `${colourOf(colour)} rg ${at(x, y + tall)} ${short(width * points)} ${short(tall * points)} re f\n`;
      },
      line(x1, y1, x2, y2, thickness, colour) {
        out += `${colourOf(colour)} RG ${short(thickness * points)} w ${at(x1, y1)} m ${at(x2, y2)} l S\n`;
      },
      circle(x, y, radius, colour, thickness) {
        const k = radius * 0.5523;
        out += `${colourOf(colour)} ${thickness ? "RG" : "rg"} ${thickness ? `${short(thickness * points)} w ` : ""}${at(x + radius, y)} m `;
        out += `${at(x + radius, y - k)} ${at(x + k, y - radius)} ${at(x, y - radius)} c ${at(x - k, y - radius)} ${at(x - radius, y - k)} ${at(x - radius, y)} c `;
        out += `${at(x - radius, y + k)} ${at(x - k, y + radius)} ${at(x, y + radius)} c ${at(x + k, y + radius)} ${at(x + radius, y + k)} ${at(x + radius, y)} c h ${thickness ? "S" : "f"}\n`;
      },
      shape(outline, x, y, size, colour) {
        let shape = shapes.get(outline);
        if (!shape) {
          shape = reserve();
          shapes.set(outline, shape);
          newShapes.push({ id: shape, outline });
        }
        used.add(shape);
        const scale = (size * points) / 1000;
        out += `q ${colourOf(colour)} rg ${scale.toFixed(5)} 0 0 ${scale.toFixed(5)} ${at(x, y)} cm /X${shape} Do Q\n`;
      },
      words(text, x, y, size, colour, align = "start") {
        if (!text) return;
        const back = align === "middle" ? 0.5 : align === "end" ? 1 : 0;
        if (isPlain(text) || !words) {
          const plain = plainOf(text);
          out += `BT ${colourOf(colour)} rg /F1 ${short(size * points)} Tf ${at(x - plainWidth(plain) * size * back, y)} Td (${plain.replace(/[\\()]/g, "\\$&")}) Tj ET\n`;
          return;
        }
        // 300 dots per inch, and at least 32 pixels for the font size.
        const pixels = Math.max(32, Math.round((size / 25.4) * 300));
        const key = `${pixels} ${text}`;
        let known = pictures.get(key);
        if (!known) {
          const picture = words(text, pixels);
          if (!picture) return;
          known = { id: reserve(), picture };
          pictures.set(key, known);
          later.push(known);
        }
        used.add(known.id);
        const { picture } = known;
        const unit = size / pixels;
        const width = picture.width * unit;
        out += `q ${colourOf(colour)} rg ${short(width * points)} 0 0 ${short(picture.height * unit * points)} ${at(x - width * back, y + (picture.height - picture.baseline) * unit)} cm /X${known.id} Do Q\n`;
      },
      width: (text, size) => widthOf(text) * size,
    };
    page.paint(painter);

    for (const { id: shape, outline } of newShapes) {
      const { left, bottom, right, top } = outline.box;
      await packed(shape, `/Type /XObject /Subtype /Form /BBox [${[left, bottom, right, top].map((value, side) => (side < 2 ? Math.floor(value) - 1 : Math.ceil(value) + 1)).join(" ")}]`, latin(path(outline.contours)));
    }
    for (const { id: image, picture } of later) {
      // A solid colour that shows through a mask: the words keep their colour on any ground.
      const mask = reserve();
      await packed(mask, `/Type /XObject /Subtype /Image /Width ${picture.width} /Height ${picture.height} /ColorSpace /DeviceGray /BitsPerComponent 8`, picture.ink);
      await packed(image, `/Type /XObject /Subtype /Form /BBox [0 0 1 1] /Resources << /ExtGState << /G1 << /SMask << /Type /Mask /S /Luminosity /G ${mask + 1} 0 R >> >> >> >>`, latin("/G1 gs 0 0 1 1 re f"));
      const group = reserve();
      await packed(group, `/Type /XObject /Subtype /Form /BBox [0 0 1 1] /Group << /S /Transparency /CS /DeviceGray >> /Resources << /XObject << /M ${mask} 0 R >> >>`, latin("/M Do"));
    }
    await packed(contents, "", latin(out));
    put(id, `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${short(page.width * points)} ${short(height)}] /Contents ${contents} 0 R /Resources << /Font << /F1 ${font} 0 R >> /XObject << ${[...used].map((name) => `/X${name} ${name} 0 R`).join(" ")} >> >> >>`);
  }

  // Titles in UTF-16, so every language fits.
  const wide = `<FEFF${Array.from({ length: title.length }, (_, index) => title.charCodeAt(index).toString(16).padStart(4, "0")).join("")}>`;
  put(catalogue, `<< /Type /Catalog /Pages ${tree} 0 R /ViewerPreferences << /DisplayDocTitle true /PrintScaling /None >> >>`);
  put(tree, `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((kid) => `${kid} 0 R`).join(" ")}] >>`);
  put(about, `<< /Title ${wide} /Producer (FontLab) /CreationDate (D:${date.toISOString().replace(/\D/g, "").slice(0, 14)}Z) >>`);

  const file = new Bytes().text("%PDF-1.4\n%\u00E2\u00E3\u00CF\u00D3\n");
  const places: number[] = [];
  objects.forEach((body, which) => {
    places.push(file.length);
    file.text(`${which + 1} 0 obj\n`).add(body).text("\nendobj\n");
  });
  const start = file.length;
  file.text(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((place) => `${String(place).padStart(10, "0")} 00000 n \n`).join("")}`);
  file.text(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogue} 0 R /Info ${about} 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return file.done();
}
