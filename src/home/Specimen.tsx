"use client";
// The same strokes in every size and weight, then as a poster.
import { useEffect, useState } from "react";
import { Dial } from "@/board/Dial";
import { casting, onlyFor, usualSpacing } from "@/engine/face";
import { quickType } from "@/engine/fontfile";
import { outlineOf } from "@/engine/letter";
import { inSlices, unlessStopped } from "@/engine/slices";
import { pathData } from "@/engine/vector";
import { sample } from "@/hand/covers";
import { gap } from "@/hand/gap";
import { families, install, uninstall } from "@/hand/install";
import { useLocale } from "@/use-locale";
import { useHands } from "./Hands";

export function Specimen() {
  useLocale();
  const { letters, mine, drawn } = useHands();
  const [weight, setWeight] = useState(100);
  // Sample texts keep their language when a translation cannot be written with this alphabet.
  const falls = [
    sample("Pack a big box with my five dozen jaunty quail drawings."),
    sample("Handwriting at breakfast, lunch and a late snack"),
    sample("A font made by hand is allowed to wobble. That is what makes a birthday card, a jam label or a map of the back garden look as if somebody was there."),
    sample("Small print stays legible too, all the way down to the size of a library card."),
  ];
  const poster = [sample("The Alphabet Ball"), sample("Saturday, a quarter past eight, at the town hall"), sample("Capitals pay double. Commas wait at the bar.")];
  const texts = [...falls, ...poster].join("");

  useEffect(() => {
    if (weight === 100) {
      uninstall(families.weight);
      return;
    }
    const stop = new AbortController();
    inSlices(casting(onlyFor(texts, letters), usualSpacing, weight / 100), { signal: stop.signal, budget: 14 })
      .then((face) => install(families.weight, quickType(face, families.weight), stop.signal))
      .catch(unlessStopped);
    return () => stop.abort();
  }, [weight, letters, texts]);
  useEffect(() => () => uninstall(families.weight), []);

  const star = outlineOf(drawn ? mine : gap, drawn ? weight / 100 : 1);
  return (
    <section className="falls">
      <div className="falls-head">
        <h2 className="hand">Draw it once, use it at any size</h2>
        <Dial className="falls-dial" label="Weight of the strokes, in per cent" value={weight} min={50} max={180} step={5} onChange={setWeight} />
      </div>
      <div className="falls-lines" lang="en" translate="no">
        {falls.map((text, at) => (
          <p key={text} className={`hand falls-line falls-${at + 1}`}>
            {text}
          </p>
        ))}
      </div>
      <div className="poster" lang="en" translate="no">
        <svg className="poster-star" viewBox="250 -500 500 530" aria-hidden="true">
          <path d={pathData(star?.contours ?? [])} />
        </svg>
        {poster.map((text, at) => (
          <p key={text} className={`hand poster-${at + 1}`}>
            {text}
          </p>
        ))}
      </div>
    </section>
  );
}
