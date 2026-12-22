// A note that this browser keeps a font of the visitor's own. The font itself is read a moment after the
// first paint. The note can be read before it, so that the sample does not flash up first.
const note = "fontlab-own-font";

/** Runs at the top of every page, before anything is painted. */
export const lookBack = `try{if(localStorage.getItem("${note}"))document.documentElement.setAttribute("data-returning","")}catch(e){}`;

export function remember(kept: boolean): void {
  try {
    if (kept) localStorage.setItem(note, "1");
    else localStorage.removeItem(note);
  } catch {
    // Storage is switched off. Then there is no font to come back to either.
  }
}
