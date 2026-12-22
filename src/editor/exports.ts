// Files made from the font on the desk.
import { characters, groups } from "@/engine/characters";
import { casting, castFor, type Face, setLine } from "@/engine/face";
import { openType, trueType } from "@/engine/fontfile";
import { plainName, styles, webFont } from "@/engine/otf/font";
import { zipped } from "@/engine/pack";
import { canvasPainter, type Page, type PaperSize } from "@/engine/paint";
import { pdfFile } from "@/engine/pdf";
import { paintLine, proofPages } from "@/engine/proof";
import { longestTitle, sheetPage } from "@/engine/sheet/layout";
import { inSlices } from "@/engine/slices";
import { starter } from "@/engine/starter";
import { drawWords, pageFont } from "@/hand/words";
import { locale, plural, t } from "@/i18n";
import { fileName } from "@/kit";
import type { Work } from "./work";

export type Made = { readonly blob: Blob; readonly name: string };
export type Format = "otf" | "ttf" | "woff" | "family" | "proof";

/** How much thinner and fatter the strokes of the other two weights are. */
export const weights = { light: 0.62, regular: 1, bold: 1.5 } as const;

/** A font without a name still needs one, in files and in messages. */
export const titleOf = ({ name }: Pick<Work, "name">): string => name.trim() || t("My Hand");
/** What font menus will show. Old programs only take plain letters there. */
export const menuName = (work: Work): string => plainName(titleOf(work)) || "My Hand";

/** Every browser refuses a broken font, so no broken font leaves this page. */
async function checked(file: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  await new FontFace("Check", file.buffer).load();
  return file;
}

const faceOf = (work: Work, weight = 1, onStep?: () => void): Promise<Face> => inSlices(casting(work.letters, work.spacing, weight), { onStep });

/** The paper of the country: Letter in North America and a few places nearby, A4 elsewhere. */
export function usualPaper(): PaperSize {
  const region = new Intl.Locale(navigator.language).maximize().region ?? "";
  return ["US", "CA", "MX", "PH", "CL", "CO", "VE", "GT", "CR", "PA", "DO", "PR"].includes(region) ? "letter" : "a4";
}

/** Makes one file. `ready` is the font on screen, when it is already up to date. */
export async function made(format: Format, work: Work, ready: Face | null, onStep?: (done: number, all: number) => void): Promise<Made> {
  const family = titleOf(work);
  if (format === "family") {
    const files: { name: string; bytes: Uint8Array }[] = [];
    const all = Object.entries(weights) as [keyof typeof weights, number][];
    for (const [at, [style, weight]] of all.entries()) {
      onStep?.(at, all.length);
      const face = weight === 1 && ready ? ready : await faceOf(work, weight);
      files.push({ name: `${menuName(work)} ${styles[style].name}.otf`, bytes: await checked(openType(face, family, styles[style])) });
    }
    return { blob: new Blob([await zipped(files)], { type: "application/zip" }), name: fileName(family, "zip") };
  }
  const face = ready ?? (await faceOf(work));
  if (format === "otf") return { blob: new Blob([await checked(openType(face, family))], { type: "font/otf" }), name: fileName(family, "otf") };
  if (format === "ttf") return { blob: new Blob([await checked(trueType(face, family))], { type: "font/ttf" }), name: fileName(family, "ttf") };
  if (format === "woff") return { blob: new Blob([await checked(await webFont(openType(face, family)))], { type: "font/woff" }), name: fileName(family, "woff") };
  return { blob: new Blob([await proof(work, face)], { type: "application/pdf" }), name: fileName(t("{name} proof", { name: family }), "pdf") };
}

/** What is in a font: characters that somebody drew, and those that come from them. */
export function factsOf(face: Face): string {
  const inked = [...face.glyphs.values()].filter((glyph) => glyph.pieces.length);
  const drawn = inked.filter((glyph) => !glyph.made).length;
  const made = inked.length - drawn;
  return made
    ? plural(drawn, "{count} character drawn and {made} made from it", "{count} characters drawn and {made} made from them", { made })
    : plural(drawn, "{count} character drawn", "{count} characters drawn");
}

function proof(work: Work, face: Face): Promise<Uint8Array<ArrayBuffer>> {
  const added = Object.keys(work.letters).filter((character) => !characters.includes(character)).join("");
  const pages = proofPages({
    face,
    name: titleOf(work),
    text: work.text,
    groups: [...groups.map((group) => group.characters), added].filter(Boolean),
    size: usualPaper(),
    words: {
      facts: factsOf(face),
      sizes: t("Falling sizes"),
      glyphs: t("All characters. The blue ones are made from the drawn ones."),
      pairs: t("Strongest corrections between pairs, in thousandths of the font size"),
      date: new Intl.DateTimeFormat(locale(), { dateStyle: "long" }).format(new Date()),
    },
  });
  return pdfFile(pages, { title: titleOf(work), words: drawWords });
}

/** The empty sheet with boxes for these characters. Its title is written in the house hand. */
export function emptySheet(chosen: ReadonlySet<string>, size: PaperSize): Page {
  const title = t("Write one character in each box");
  const face = castFor(title, starter());
  const can = [...title].every((character) => face.glyphs.has(character));
  const { width } = setLine(face, title);
  const em = Math.min(8, (longestTitle / Math.max(1, width)) * 1000);
  return sheetPage(
    chosen,
    size,
    { title, how: [t("Use a dark felt pen and stand on the red line."), t("Then photograph the whole sheet from above.")], foot: "fontlab.deadlymind.com" },
    can ? { width: (width * em) / 1000, paint: (painter, x, y) => void paintLine(painter, face, title, x, y, em, "#1F2BD1") } : undefined,
  );
}

export async function sheetFile(chosen: ReadonlySet<string>, size: PaperSize, format: "pdf" | "png"): Promise<Made> {
  const page = emptySheet(chosen, size);
  const name = fileName(t("Paper sheet"), format);
  if (format === "pdf") return { blob: new Blob([await pdfFile([page], { title: t("Paper sheet"), words: drawWords })], { type: "application/pdf" }), name };
  const canvas = document.createElement("canvas");
  // 200 dots per inch.
  paintPage(canvas, page, 200 / 25.4);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("This browser cannot write pictures.");
  return { blob, name };
}

export function paintPage(canvas: HTMLCanvasElement, page: Page, scale: number): void {
  canvas.width = Math.round(page.width * scale);
  canvas.height = Math.round(page.height * scale);
  const context = canvas.getContext("2d");
  if (context) page.paint(canvasPainter(context, scale, pageFont()));
}
