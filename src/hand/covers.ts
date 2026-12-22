import { t } from "@/i18n";

/** What the house alphabet and everything made from it can write. */
const latin = /^[\n\x20-\x7E\u00A1-\u017E\u01A0\u01A1\u01AF\u01B0\u01CD-\u01DC\u0218-\u021B\u1EA0-\u1EF9\u2010-\u203A\u20AC\u2122\u2212]*$/;

export const covers = (text: string): boolean => latin.test(text);

/** A sample text in the reader's language, or the English one when the hand cannot write that language. */
export function sample(text: string): string {
  const own = t(text);
  return covers(own) ? own : text;
}

/** The letter a in all its forms. */
export const formsOfA = /[aæàáâãäåāăąǎạảấầẩẫậắằẳẵặª]/g;
