import type { Letter } from "@/engine/letter";
import { writeKey } from "@/kit";

/** Where the front page leaves letters for the editor to pick up. */
export const fromHome = "from-home";
export type FromHome = {
  readonly letters: Readonly<Record<string, Letter>>;
  /** A whole font with a name of its own, or letters for the font that is being made. */
  readonly name?: string;
};

/** Takes letters along to the editor. The editor opens even when this device stores nothing. */
export async function openWith(letters: FromHome, href: string): Promise<void> {
  await writeKey(fromHome, letters).catch(() => undefined);
  window.location.assign(href);
}

/** The draft of the editor. Raise the version when its shape changes. */
export const draft = { name: "editor", version: 1 } as const;
/** The fonts that were open before the current one, the newest first. Until December 2026 it held only one, without a list. */
export const before = "editor-before";
