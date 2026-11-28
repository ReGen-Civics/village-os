/**
 * THE TOWER, the garden's place for everything the village sends (design/TOWER.md). Drawn only in the garden, on
 * `/admin?tab=tower`, which the Tower's door opens (towerMount.ts). With the garden's switch off it is never drawn
 * and never fetched.
 *
 * Its first page is the desk: write to the village, see who it reaches, send. The eight rooms (Calendar and the seven
 * comms tabs) stay today's pages, whole, and open inside the Tower as they did.
 */
import { useCallback, useEffect, useState } from "react";
import type { LettersAnswer } from "@/components/admin/comms/lettersApi";
import { commsCall } from "@/components/admin/comms/commsSettingsApi";
import { refusal } from "@/components/admin/adminApi";
import { useTowerWords } from "./towerWords";
import WriteDesk from "./WriteDesk";

export interface TowerPlaceProps {
  password: string;
  /** Opens one of Admin's tabs: a room, or another place's page. */
  onOpenTab: (tab: string) => void;
}

/** The letters read: the choices of path and gathering, whether mail can go, today's limit. */
export type LettersRead = { phase: "loading" } | { phase: "ready"; body: LettersAnswer } | { phase: "failed"; status: number; error: string };

export function useLettersRead(password: string): [LettersRead, () => void] {
  const [state, setState] = useState<LettersRead>({ phase: "loading" });
  const load = useCallback(() => {
    let live = true;
    // The same route the Letters room reads, with its status kept: a refusal (403) and a module that is off (404)
    // each get their own sentence on the desk.
    void commsCall<LettersAnswer>("/admin/comms/letters", password).then((a) => {
      if (!live) return;
      if (a.ok) setState({ phase: "ready", body: a.data });
      else setState({ phase: "failed", status: a.status, error: refusal(a.data, "") });
    });
    return () => { live = false; };
  }, [password]);
  useEffect(() => load(), [load]);
  return [state, load];
}

export default function TowerPlace({ password }: TowerPlaceProps) {
  const words = useTowerWords();
  const [letters, reload] = useLettersRead(password);
  return (
    <div className="mx-auto w-full max-w-[44rem] space-y-6" data-tower-place="">
      <WriteDesk password={password} words={words} letters={letters.phase === "ready" ? letters.body : null} onSent={reload} />
    </div>
  );
}
