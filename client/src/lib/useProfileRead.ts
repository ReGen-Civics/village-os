/**
 * A READ THE PROFILE RUNS AGAIN when a write is announced (lib/profileRefresh.ts).
 *
 * Most cards on the sheet read their own endpoint on arrival. A role can start while its holder is looking at the page,
 * with the last agreement they align with, and the cards that had read once went on saying "No role yet" under a
 * headline that said the role had taken root, until a reload.
 *
 * `load` runs on mount, whenever it changes, and once for every announcement (`again` is true then). It is handed
 * `current`, which says whether its answer is still the one wanted: false once a newer read was asked for or the card
 * has gone, so a slow first answer never paints over the one that came after it.
 *
 * What a failed second read does is the caller's to decide, and there is one right answer: what is in hand stays.
 */
import { useCallback, useEffect, useRef } from "react";
import { onProfileRefresh } from "@/lib/profileRefresh";

export function useProfileRead(load: (current: () => boolean, again: boolean) => void): () => void {
  const newest = useRef(0);
  const run = useCallback(
    (again: boolean) => {
      const mine = ++newest.current;
      load(() => mine === newest.current, again);
    },
    [load],
  );
  useEffect(() => {
    run(false);
    const off = onProfileRefresh(() => run(true));
    return () => {
      newest.current += 1;
      off();
    };
  }, [run]);
  /** Ask again now: a retry. */
  return useCallback(() => run(true), [run]);
}
