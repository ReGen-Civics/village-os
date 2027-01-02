/**
 * Beyond the role's four prompts as this village words them (GET /api/governance/beyond-the-role/prompts): the
 * village's own words where it wrote some, read as written; the platform's prompt in the reader's language
 * otherwise. Until the read answers, and if it fails, the platform's prompts show, so the form is never blank.
 */
import { useEffect, useState } from "react";
import { BEYOND_KEYS, type BeyondKey } from "@shared/beyondTheRole";
import { gameFetch } from "@/lib/gameApi";
import { platformPrompt, useBeyondWords } from "./beyondWords";
import { useMemberReads } from "@/lib/memberReads";

type VillagePrompts = Partial<Record<BeyondKey, string | null>>;

export function useBeyondPrompts(): Record<BeyondKey, string> {
  const w = useBeyondWords();
  const [village, setVillage] = useState<VillagePrompts>({});
  // The village's own words are a member's read (terms.read): until then the platform's prompts show (rehearsal finding 14).
  const member = useMemberReads();
  useEffect(() => {
    if (!member) return;
    let live = true;
    void gameFetch("/api/governance/beyond-the-role/prompts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (live && j && j.prompts && typeof j.prompts === "object") setVillage(j.prompts as VillagePrompts);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [member]);
  const out = {} as Record<BeyondKey, string>;
  for (const k of BEYOND_KEYS) {
    const own = village[k];
    out[k] = typeof own === "string" && own.trim() ? own : platformPrompt(w, k);
  }
  return out;
}
