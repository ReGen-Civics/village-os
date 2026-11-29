/**
 * THE TOWER'S READS: the existing routes, read as the person, with nothing new on the server (design/TOWER.md 4.3).
 *
 *   the letters    `GET /api/admin/comms/letters`: the choices of path and gathering, whether mail can go, the limit
 *   mail settings  `GET /api/admin/comms/settings`: the connection, the checklist, rehearsal, pause, who runs comms
 *
 * Each keeps its status, so a refusal (403) and a module that is off (404) each get their own sentence. Through
 * `commsCall`, path first, so the admin reach gate sees every route this folder calls.
 */
import { useCallback, useEffect, useState } from "react";
import type { LettersAnswer } from "@/components/admin/comms/lettersApi";
import { commsCall, type SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import { refusal } from "@/components/admin/adminApi";
import { isRefusalStatus } from "./deskBlock";
import { READ_TIMEOUT_MS } from "@/components/admin/gardenMount/gardenRead";

export type Read<T> = { phase: "loading" } | { phase: "ready"; body: T } | { phase: "failed"; status: number; error: string };

/**
 * A read the server REFUSED this person (401, or 403 for one without the mail power): the page says who may read it, with
 * no "Try again", because trying again changes nothing. Any other failed read (a 500, a network error) is a failure to load.
 */
export const refusedRead = (read: Read<unknown>): boolean => read.phase === "failed" && isRefusalStatus(read.status);

export function useRead<T>(path: string, password: string): [Read<T>, () => void, (body: T) => void] {
  const [state, setState] = useState<Read<T>>({ phase: "loading" });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A read that hangs ends as failed after READ_TIMEOUT_MS (QA P9-10), and reload reads again.
    const hung = new Promise<{ ok: false; status: number; data: null }>((done) => { timer = setTimeout(() => done({ ok: false, status: 0, data: null }), READ_TIMEOUT_MS); });
    void Promise.race([commsCall<T>(path, password), hung]).then((a) => {
      clearTimeout(timer);
      if (!live) return;
      if (a.ok) setState({ phase: "ready", body: a.data });
      else setState({ phase: "failed", status: a.status, error: refusal(a.data, "") });
    });
    return () => { live = false; clearTimeout(timer); };
  }, [path, password, round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const apply = useCallback((body: T) => setState({ phase: "ready", body }), []);
  return [state, reload, apply];
}

export const useLettersRead = (password: string) => useRead<LettersAnswer>("/admin/comms/letters", password);
export const useMailSettingsRead = (password: string) => useRead<SettingsPayload>("/admin/comms/settings", password);

/** What the desk shows around the press, from the mail settings read. Null until it is read. */
export function mailAroundThePress(read: Read<SettingsPayload>, admins: string): { rehearsingTo: string | null; paused: boolean; holders: string[] } | null {
  if (read.phase !== "ready") return null;
  const s = read.body;
  // Read with care: an answer from a server one release behind may lack a field, and the desk still draws.
  const rehearsal = Array.isArray(s.settings?.rehearsalTo) ? s.settings.rehearsalTo : [];
  const to = rehearsal.length > 0 ? rehearsal.join(", ") : admins;
  const holders = Array.isArray(s.holders) ? s.holders.map((h) => h.name) : [];
  return { rehearsingTo: s.lifecycle === "preview" ? to : null, paused: !!s.settings?.paused, holders };
}
