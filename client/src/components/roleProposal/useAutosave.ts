/**
 * AUTOSAVE ON EVERY CHANGE, for the role proposal steps (role proposals PR C).
 *
 * A change marks its group dirty (`roles`, `newRoles`, `settings`, `season`,
 * the four groups `PUT /api/governance/role-proposals/:id` takes) and the save
 * runs once the member pauses. One save runs at a time: a change made while one
 * is in flight is sent after it, so the server never holds an older group than
 * the page. A save that fails keeps its groups dirty, says "Not saved, try
 * again", and is sent again by the next change or by Try again.
 *
 * `flush` sends whatever is waiting now and answers whether it saved, so a
 * page can save before it moves to another step or draws the preview.
 *
 * NOTHING HERE CAN HOLD THE PAGE (23 Dec 2026). A save always ends: with the
 * answer, with whatever went wrong, or by itself after `giveUpMs`. And nobody
 * waits in a loop: whoever asks while a save is on its way is handed that
 * save's own promise. It used to go round `while (inflight) await inflight`,
 * where a finished save nobody cleared would have spun for good and frozen the
 * tab, and a save that never answered kept every later one waiting for ever.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export type Group = "roles" | "newRoles" | "settings" | "season";
export type SaveStatus = "idle" | "saving" | "saved" | "failed";
export type SaveResult = { ok: true } | { ok: false; error: string };
/** Sends these groups. `signal` is called off once the save has waited too long, so its request stops too. */
export type Send = (groups: ReadonlySet<Group>, signal: AbortSignal) => Promise<SaveResult>;

/**
 * `delayMs`: how long a pause in typing is, before the save runs. Tests set it to 0.
 * `giveUpMs`: how long one save may take. Long enough for a weak signal, short enough that somebody still looks.
 */
export const AUTOSAVE = { delayMs: 900, giveUpMs: 20_000 };

const NO_ANSWER: SaveResult = { ok: false, error: "" };

/**
 * One save's answer. It always comes and it is never a throw: a `send` that throws, rejects or says nothing for
 * `giveUpMs` did not save. A request called off may have landed all the same, and sending the same groups again does
 * no harm, because a group replaces the one stored.
 */
function answerOf(send: Send, groups: ReadonlySet<Group>): Promise<SaveResult> {
  return new Promise((answer) => {
    const stop = new AbortController();
    const clock = setTimeout(() => {
      answer(NO_ANSWER);
      stop.abort();
    }, AUTOSAVE.giveUpMs);
    const ended = (r: SaveResult) => {
      clearTimeout(clock);
      answer(r);
    };
    // Called inside an async function, so a `send` that throws at once is a refusal like any other.
    (async () => send(groups, stop.signal))().then(ended, () => ended(NO_ANSWER));
  });
}

export function useAutosave(send: Send) {
  const sendRef = useRef(send);
  sendRef.current = send;
  const dirty = useRef(new Set<Group>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The run on its way, or null. The run clears it itself, in its own `finally`. */
  const running = useRef<Promise<boolean> | null>(null);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const flush = useCallback((): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    // A run sends what was changed meanwhile before it ends, so its answer is this call's answer too.
    if (running.current) return running.current;
    // With something to send, a run waits at least once, so it is noted below before its `finally` can clear it.
    if (!dirty.current.size) return Promise.resolve(true);
    const run = (async () => {
      try {
        // Every turn sends one save: a run ends when nothing is left to send, or at the first save that did not land.
        while (dirty.current.size) {
          const groups = new Set(dirty.current);
          dirty.current.clear();
          setStatus("saving");
          const r = await answerOf(sendRef.current, groups);
          if (!r.ok) {
            groups.forEach((g) => dirty.current.add(g));
            setError(r.error || null);
            setStatus("failed");
            return false;
          }
        }
        setError(null);
        setStatus("saved");
        return true;
      } finally {
        running.current = null;
      }
    })();
    running.current = run;
    return run;
  }, []);

  const touch = useCallback(
    (g: Group) => {
      dirty.current.add(g);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void flush();
      }, AUTOSAVE.delayMs);
    },
    [flush],
  );

  /** Forget what waits to be saved: the page is about to read a newer copy, and the old one must not be sent. */
  const reset = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    dirty.current.clear();
    setError(null);
    setStatus("idle");
  }, []);

  // Leaving by a link sends what is still waiting: the last change, or the words a save did not land with. Closing the tab asks first.
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (dirty.current.size) e.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => {
      window.removeEventListener("beforeunload", ask);
      if (dirty.current.size) void flush();
    };
  }, [flush]);

  return { status, error, touch, flush, reset };
}
