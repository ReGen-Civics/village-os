import { authToken, gameFetch } from "@/lib/gameApi";
import type { CompiledCatalog } from "./i18n";
import { clearMyWords, setMyWords } from "./villageWords";

/**
 * THE HOLDER'S WAITING WORDS (docs/EDIT_WORDS_SPEC.md, 8.1): a person who may edit words sees their own future, so
 * they read GET /api/words-desk once after sign-in and lay `mine` over the published words.
 *
 * A lazy chunk: the first page does not carry it, and only a signed-in person loads it. It asks the server whether the
 * person holds `story.tell` (GET /api/me/capabilities, the same answer lib/myCapabilities.ts reads) and asks the desk only
 * if they do, so a member without the power makes no request a refusal would answer. It does not import
 * myCapabilities: that module sits in a shared chunk, and importing it would pull that chunk's whole neighbourhood in
 * ahead of the desk. A failed read changes nothing.
 */
export async function loadMyWords(): Promise<void> {
  try {
    if (!authToken()) return clearMyWords();
    const caps = await gameFetch("/api/me/capabilities").then((r) => (r.ok ? r.json() : null));
    if (!Array.isArray(caps?.capabilities) || !caps.capabilities.includes("story.tell")) return clearMyWords();
    const r = await gameFetch("/api/words-desk");
    if (!r.ok) return;
    const body = (await r.json()) as { mine?: Record<string, CompiledCatalog> } | null;
    const next = body?.mine && typeof body.mine === "object" ? body.mine : {};
    setHeld(next);
  } catch {
    // The holder keeps what they had; the page reads as the platform's words and the village's.
  }
}

/** The languages this person's waiting words were last laid for, so one the desk no longer lists is emptied. */
const laidFor = new Set<string>();

function setHeld(next: Record<string, CompiledCatalog>): void {
  laidFor.forEach((locale) => {
    if (!next[locale]) setMyWords(locale, {});
  });
  laidFor.clear();
  Object.keys(next).forEach((locale) => {
    laidFor.add(locale);
    setMyWords(locale, next[locale]);
  });
}
