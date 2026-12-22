import { locale, t } from "../i18n";
import { type SetOfLetters, type Point, brush, empty } from "./letters";

// The starter has A–Z and digits. Project and PostScript names are ASCII.
// Only built-in examples use these spellings, never imported or edited text.
type Example = "HELLO WORLD" | "Jetstream" | "My Hand" | "Hand Lettered";
const latin: Record<string, Record<Example, string>> = {
  ar: {
    "HELLO WORLD": "MARHABAN BILALAM", Jetstream: "Tayyar Nafith",
    "My Hand": "Khatti", "Hand Lettered": "Khatt Yadawi",
  },
  ru: {
    "HELLO WORLD": "PRIVET MIR", Jetstream: "Struynoe Techenie",
    "My Hand": "Moy Pocherk", "Hand Lettered": "Rukopisny Shrift",
  },
  uk: {
    "HELLO WORLD": "PRYVIT SVITE", Jetstream: "Strumeneva Techiia",
    "My Hand": "Mii Pocherk", "Hand Lettered": "Rukopysnyi Shryft",
  },
  hi: {
    "HELLO WORLD": "NAMASTE DUNIYA", Jetstream: "Jet Dhara",
    "My Hand": "Meri Likhavat", "Hand Lettered": "Hath Ki Likhavat",
  },
  bn: {
    "HELLO WORLD": "NOMOSKAR BISHWO", Jetstream: "Jet Probaho",
    "My Hand": "Amar Hater Lekha", "Hand Lettered": "Hater Lekha",
  },
  ja: {
    "HELLO WORLD": "KONNICHIWA SEKAI", Jetstream: "Jetto Kiryu",
    "My Hand": "Watashi no Moji", "Hand Lettered": "Tegaki Moji",
  },
  ko: {
    "HELLO WORLD": "ANNYEONG SESANGA", Jetstream: "Jeteu Giryu",
    "My Hand": "Nae Geulssi", "Hand Lettered": "Songeulssi",
  },
  zh: {
    "HELLO WORLD": "SHIJIE NI HAO", Jetstream: "Gaokong Jiliu",
    "My Hand": "Wode Shouxieti", "Hand Lettered": "Shouxieti",
  },
  ur: {
    "HELLO WORLD": "SALAM DUNIYA", Jetstream: "Tez Hawai Dhara",
    "My Hand": "Meri Likhai", "Hand Lettered": "Hath Ki Likhai",
  },
};
export function example(key: Example) {
  const native = t(key);
  const spelling = latin[locale()]?.[key] ?? native.normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/Đ/g, "D")
    .replace(/đ/g, "d")
    .replace(/ı/g, "i");
  return { native, spelling };
}

// Ordered pen strokes in a 6 x 8 grid for an editable starter alphabet.
const skeleton: Record<string, string> = {
  A: "08 30 68/16 56",
  B: "08 00 40 51 53 44 04/44 55 57 48 08",
  C: "61 50 20 02 06 28 58 67",
  D: "00 08 38 56 52 30 00",
  E: "60 00 08 68/04 44",
  F: "60 00 08/04 44",
  G: "61 50 20 02 06 28 58 67 65 35",
  H: "00 08/60 68/04 64",
  I: "20 40/30 38/28 48",
  J: "10 50 56 38 18 07",
  K: "00 08/60 04 68",
  L: "00 08 58",
  M: "08 00 35 60 68",
  N: "08 00 68 60",
  O: "20 40 62 66 48 28 06 02 20",
  P: "08 00 40 61 63 45 05",
  Q: "20 40 62 66 48 28 06 02 20/45 68",
  R: "08 00 40 61 63 44 04/34 68",
  S: "61 50 10 01 03 55 66 67 58 18 07",
  T: "00 60/30 38",
  U: "00 06 28 48 66 60",
  V: "00 38 60",
  W: "00 18 34 58 60",
  X: "00 68/60 08",
  Y: "00 34 60/34 38",
  Z: "00 60 08 68",
  "0": "20 40 52 56 48 28 16 12 20/16 52",
  "1": "12 30 38/18 58",
  "2": "02 20 40 62 63 08 68",
  "3": "00 50 24 54 66 57 48 18 07",
  "4": "48 40 05 65",
  "5": "60 00 04 44 66 57 48 08",
  "6": "50 30 02 06 28 48 66 55 44 04",
  "7": "00 60 18",
  "8": "10 50 61 63 54 14 03 01 10/14 05 07 18 58 67 65 54",
  "9": "18 38 66 62 40 20 02 13 24 64",
};
export function starter() {
  const letters: SetOfLetters = {};
  for (const [key, instructions] of Object.entries(skeleton)) {
    const ink = empty();
    for (const path of instructions.split("/")) {
      let previous: Point | undefined;
      for (const value of path.split(" ")) {
        const y = Number(value[1]),
          x = Number(value[0]);
        const point: Point = [20 + x * 8 + (8 - y) * 1.15, 11 + y * 8.9];
        brush(ink, previous || point, point, 11);
        previous = point;
      }
    }
    letters[key] = ink;
  }
  return letters;
}
