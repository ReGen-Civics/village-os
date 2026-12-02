/**
 * The parts of a member's words from joining that THEY chose to show, on their public profile (the lead, 1 Dec 2026;
 * GET /api/profiles/:handle/joining-words, behind the public sheet's own locks). A member who shows nothing shows
 * nothing here: no heading, no empty card.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import { JOINING_PARTS, emptyJoiningWords, joiningWordsOf, partHasWords, type JoiningWords } from "@shared/joiningWords";
import { JoiningPartRead, usePartTitles } from "./JoiningWordsRead";

export default function JoiningWordsPublic({ handle, className = "" }: { handle: string; className?: string }) {
  const { t } = useLingui();
  const titles = usePartTitles();
  const [words, setWords] = useState<JoiningWords | null>(null);
  useEffect(() => {
    let live = true;
    setWords(null);
    void gameFetch(`/api/profiles/${encodeURIComponent(handle)}/joining-words`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        // Only the parts sent are drawn; a part not sent stays empty, so it draws nothing.
        if (live && j && j.shown && typeof j.shown === "object") setWords(joiningWordsOf({ ...emptyJoiningWords(), ...j.shown }));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [handle]);
  if (!words) return null;
  const parts = JOINING_PARTS.filter((p) => partHasWords(words, p));
  if (parts.length === 0) return null;
  return (
    <section className={className} data-joining-public="">
      <h2 className="text-lg font-semibold text-sage">{t({ message: "In their own words", context: "joining words: the public profile's heading" })}</h2>
      <div className="mt-3 grid gap-5">
        {parts.map((part) => (
          <div key={part} className="grid gap-2">
            <h3 className="font-display text-base text-foreground">{titles[part]}</h3>
            <JoiningPartRead words={words} part={part} />
          </div>
        ))}
      </div>
    </section>
  );
}
