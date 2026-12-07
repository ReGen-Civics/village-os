/**
 * YOUR DRAFTS, under the desk (the lead's audit of old and new screens, 2 Dec 2026). The desk saves drafts, and until
 * now only the Letters room's History listed them. Here are the letters saved and not sent, and those taken off the
 * schedule, newest first, each with Open, which opens it on the desk with its words and its audience
 * (`&letter=<id>`, TowerPlace.tsx).
 *
 * From the letters read the desk already has: no new read, no new route. A letter to applicants is listed by its
 * audience's line, which names roles or a count and never a person.
 */
import { useState } from "react";
import { BTN_SECONDARY, CARD, EYEBROW, HINT, LEDE, TILE } from "@/components/journey/look";
import type { LetterView } from "@/components/admin/comms/lettersApi";
import type { TowerWords } from "./towerWords";

/** How many show before "Show more". */
export const DRAFTS_SHOWN = 5;

/** The letters a person may carry on with, newest first, leaving out the one already open. PURE. */
export function draftsOf(letters: readonly LetterView[] | null | undefined, openId: string | null): LetterView[] {
  // Read with care: an answer without its list draws nothing, never a crash.
  return (Array.isArray(letters) ? letters : [])
    .filter((l) => (l.state === "draft" || l.state === "cancelled") && l.id !== openId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
}

export default function DeskDrafts({ letters, openId, words, onOpen }: { letters: readonly LetterView[] | null | undefined; openId: string | null; words: TowerWords; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const drafts = draftsOf(letters, openId);
  if (drafts.length === 0) return null;
  const shown = all ? drafts : drafts.slice(0, DRAFTS_SHOWN);
  const day = (iso: string) => {
    const d = new Date(iso);
    return Number.isFinite(d.getTime()) ? d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
  };
  return (
    <section aria-labelledby="tower-drafts" className={`${CARD} space-y-3`} data-tower-drafts="">
      <div className="space-y-1">
        <h2 id="tower-drafts" className={EYEBROW}>{words.draftsHeading}</h2>
        <p className={LEDE}>{words.draftsLede}</p>
      </div>
      <ul className="space-y-2">
        {shown.map((l) => (
          <li key={l.id} className={`${TILE} flex flex-wrap items-center justify-between gap-3`} data-tower-draft={l.id}>
            <div className="min-w-0">
              <p className="break-words font-semibold text-foreground">{l.subject}</p>
              <p className={HINT}>
                {l.audienceLabel}
                {" · "}
                {l.state === "cancelled" ? words.draftOffSchedule : words.draftSaved(day(l.createdAt))}
              </p>
            </div>
            <button type="button" onClick={() => onOpen(l.id)} className={BTN_SECONDARY} aria-label={`${words.draftOpen}: ${l.subject}`}>{words.draftOpen}</button>
          </li>
        ))}
      </ul>
      {!all && drafts.length > DRAFTS_SHOWN && (
        <button type="button" onClick={() => setAll(true)} className={BTN_SECONDARY}>{words.draftsMore(drafts.length - DRAFTS_SHOWN)}</button>
      )}
    </section>
  );
}
