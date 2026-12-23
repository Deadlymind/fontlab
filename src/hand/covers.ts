import { characters } from "@/engine/characters";
import { canMake } from "@/engine/derive";
import { t } from "@/i18n";

/** Can the house alphabet, and everything made from it, write this? */
export const covers = (text: string): boolean => [...text].every((character) => /[\n \u00A0\u202F]/.test(character) || characters.includes(character) || canMake(character));

/** A sample text in the reader's language, or the English one when the hand cannot write that language. */
export function sample(text: string): string {
  const own = t(text);
  return covers(own) ? own : text;
}

/** The letter a in all its forms. */
export const formsOfA = /[aæàáâãäåāăąǎạảấầẩẫậắằẳẵặª]/g;
