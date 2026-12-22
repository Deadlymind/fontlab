// Fonts made on this page, put to use on this page.
const installed = new Map<string, FontFace>();

/** Names for the fonts that are made while somebody draws. The style sheets use the same ones. */
export const families = { own: "Own Hand", weight: "Own Weight", paper: "Paper Hand", working: "Working Hand", ghost: "Ghost Hand" } as const;

/** Offers a font file under a name. The one before stays until the new one is ready, so that text never flashes. */
export async function install(family: string, file: Uint8Array<ArrayBuffer>, signal?: AbortSignal): Promise<void> {
  const face = new FontFace(family, file.buffer);
  await face.load();
  signal?.throwIfAborted();
  const before = installed.get(family);
  document.fonts.add(face);
  installed.set(family, face);
  if (before) document.fonts.delete(before);
}

export function uninstall(family: string): void {
  const face = installed.get(family);
  if (!face) return;
  document.fonts.delete(face);
  installed.delete(family);
}
