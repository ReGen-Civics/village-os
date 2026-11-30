/**
 * THE STORY SWITCHES, AS THE STAGE PRESSES THEM (design STAGE.md 2.5).
 *
 * Where they stand is read from `GET /api/game/config` (storyState.ts), the answer every page reads, so a holder of
 * the story power who is not an admin sees what they may change (D6) and no gate is touched. A press goes through the
 * one route that has always changed them, `PUT /api/admin/brochure-pages`, as the person, behind its own gate
 * (`story.tell`). After the server answers, the config is read again so every page, menu and footer on this screen
 * redraws from what the server now serves: the Stage never shows a state it guessed.
 */
import { useCallback, useState } from "react";
import type { BrochurePatch, BrochureState } from "@shared/brochure";
import { refreshGameConfig, useGameConfig } from "@/lib/gameApi";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { storyFrom } from "./storyState";

export interface StorySwitches {
  /** Null until the config has said where they stand. */
  state: BrochureState | null;
  busy: boolean;
  /** The last refusal, in the server's own sentence, and which switch it answered ("all" or a page's address). */
  error: { at: string; text: string } | null;
  /** The switches the last press left, as the server answered, so the line after it reads from the server. */
  saved: { at: string; state: BrochureState } | null;
  send: (at: string, patch: BrochurePatch) => Promise<boolean>;
}

export function useStorySwitches(token: string, fallback: string): StorySwitches {
  const config = useGameConfig();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<StorySwitches["error"]>(null);
  const [saved, setSaved] = useState<StorySwitches["saved"]>(null);
  const state = storyFrom(config);

  const send = useCallback(
    async (at: string, patch: BrochurePatch): Promise<boolean> => {
      setBusy(true);
      setError(null);
      setSaved(null);
      try {
        const res = await fetch(`${API_BASE}/admin/brochure-pages`, {
          method: "PUT",
          headers: authHeaders(token, { "Content-Type": "application/json" }),
          body: JSON.stringify(patch),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(refusal(d, fallback));
        const answered: BrochureState = { enabled: Boolean(d.enabled), hidden: Array.isArray(d.hidden) ? d.hidden : [], open: Array.isArray(d.open) ? d.open : [] };
        await refreshGameConfig();
        setSaved({ at, state: answered });
        return true;
      } catch (e) {
        setError({ at, text: e instanceof Error ? e.message : fallback });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [token, fallback],
  );

  return { state, busy, error, saved, send };
}
