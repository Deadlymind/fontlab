"use client";
// The font that follows the hand: cast again after every change, in slices.
import { useEffect, useRef, useState } from "react";
import { casting, type Face } from "@/engine/face";
import { quickTyping } from "@/engine/fontfile";
import { inSlices, unlessStopped } from "@/engine/slices";
import { families, install, uninstall } from "@/hand/install";
import { drawnCount, type Work } from "./work";

export type Live = { readonly work: Work; readonly face: Face };

/**
 * The newest finished font. While a dial is being dragged it follows as fast as this device can.
 * With null it waits: a sample that is about to make room for a draft is not worth the work.
 */
export function useLive(work: Work | null): Live | null {
  const [live, setLive] = useState<Live | null>(null);
  const wanted = useRef<Work>(undefined);
  const latest = useRef<Face>(undefined);
  const busy = useRef(false);
  const stop = useRef<AbortController>(undefined);

  useEffect(() => {
    const gone = new AbortController();
    stop.current = gone;
    return () => {
      gone.abort();
      busy.current = false;
      uninstall(families.working);
    };
  }, []);

  useEffect(() => {
    if (!work) return;
    wanted.current = work;
    if (busy.current) return;
    busy.current = true;
    const signal = stop.current?.signal;
    const follow = async () => {
      let before: Live | null = null;
      while (wanted.current && before?.work !== wanted.current) {
        const now: Work = wanted.current;
        const face: Face = await inSlices(casting(now.letters, now.spacing, 1, before?.face ?? latest.current), { signal, budget: 9 });
        latest.current = face;
        if (drawnCount(now)) await install(families.working, await inSlices(quickTyping(face, families.working), { signal, budget: 9 }), signal);
        else uninstall(families.working);
        signal?.throwIfAborted();
        before = { work: now, face };
        setLive(before);
      }
      busy.current = false;
    };
    follow().catch((error: unknown) => {
      // The next change gets a new try. Until then the last good font stays.
      busy.current = false;
      unlessStopped(error);
    });
  }, [work]);

  return live;
}
