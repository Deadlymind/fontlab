// The site's own fonts, made by the app's engine while the site is built: the
// house alphabet for headlines, boxes for the letter that visitors draw
// themselves, and a pale stand-in for what is still missing in the editor.
import { cast, usualSpacing } from "@/engine/face";
import { quickType } from "@/engine/fontfile";
import type { Letter } from "@/engine/letter";
import { webFont } from "@/engine/otf/font";
import { starter } from "@/engine/starter";
import { gap } from "@/hand/gap";

export const dynamic = "force-static";
export const dynamicParams = false;

type Recipe = { letters: Readonly<Record<string, Letter>>; name: string; vary?: number; tint?: readonly [number, number, number, number] };
const files: Record<string, () => Recipe> = {
  "house.woff": () => ({ letters: starter(), name: "House Hand" }),
  "missing.woff": () => ({ letters: { a: gap }, name: "House Gap", vary: 0 }),
  "ghost.woff": () => ({ letters: starter(), name: "Ghost Hand", vary: 0, tint: [255, 255, 255, 104] }),
};

export const generateStaticParams = () => Object.keys(files).map((file) => ({ file }));

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { letters, name, tint, vary = usualSpacing.vary } = files[(await params).file]();
  // A fixed date, so that the same letters always give the same file.
  const file = await webFont(quickType(cast(letters, { ...usualSpacing, vary }), name, { date: 0, tint }));
  return new Response(file, { headers: { "content-type": "font/woff" } });
}
