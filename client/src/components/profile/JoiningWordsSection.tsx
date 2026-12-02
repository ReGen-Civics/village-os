/**
 * YOUR WORDS FROM JOINING, ON YOUR OWN PROFILE (the lead, 1 Dec 2026; shared/joiningWords.ts, migration 0453).
 *
 * When a person is accepted, their own words from their proposal are copied here: About you's facts, the three
 * answers and Beyond the role. From then on they are theirs. They read them, edit them, and choose part by part what
 * shows on their public profile. Every part starts private. An edit here never reaches the proposal the village
 * decided on. A member with nothing kept sees nothing here at all.
 *
 * Showing a part saves at once, so the switch always says the truth about what a visitor can read.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { Pencil } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FIELD, H2, HINT, LABEL, TICK } from "@/components/journey/look";
import GrowingText from "@/components/sessions/GrowingText";
import MicInput from "@/components/form/MicInput";
import PlaceQuestions, { type PlaceValue } from "@/components/openProposal/PlaceQuestions";
import { useBeyondPrompts } from "@/components/beyond/useBeyondPrompts";
import { gameFetch } from "@/lib/gameApi";
import { BEYOND_KEYS, BEYOND_MAX } from "@shared/beyondTheRole";
import { ABOUT_STORY_MAX } from "@shared/proposalAbout";
import { JOINING_PARTS, hasJoiningWords, joiningShownOf, joiningWordsOf, partHasWords, type JoiningPart, type JoiningShown, type JoiningWords } from "@shared/joiningWords";
import { JoiningPartRead, usePartTitles } from "./JoiningWordsRead";

interface Kept {
  words: JoiningWords;
  shown: JoiningShown;
}

const keptOf = (raw: unknown): Kept | null => {
  const k = raw && typeof raw === "object" ? (raw as { words?: unknown; shown?: unknown }) : null;
  return k ? { words: joiningWordsOf(k.words), shown: joiningShownOf(k.shown) } : null;
};

export default function JoiningWordsSection() {
  const { t } = useLingui();
  const titles = usePartTitles();
  const prompts = useBeyondPrompts();
  const [kept, setKept] = useState<Kept | null>(null);
  const [draft, setDraft] = useState<JoiningWords | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void gameFetch("/api/profile/joining-words", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (live && j) setKept(keptOf(j.kept));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!kept || !hasJoiningWords(kept.words)) return null;

  const save = async (words: JoiningWords, shown: JoiningShown): Promise<boolean> => {
    setSaving(true);
    setError("");
    try {
      const r = await gameFetch("/api/profile/joining-words", { method: "PUT", body: JSON.stringify({ words, shown }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) {
        setError(typeof j?.error === "string" ? j.error : t({ message: "That did not save. Try again in a moment.", context: "joining words: a save that failed" }));
        return false;
      }
      setKept(keptOf(j?.kept) ?? { words, shown });
      return true;
    } catch {
      setError(t({ message: "That did not save. Try again in a moment.", context: "joining words: a save that failed" }));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const toggle = (part: JoiningPart, on: boolean) => void save(kept.words, { ...kept.shown, [part]: on });
  const saveDraft = async () => {
    if (draft && (await save(draft, kept.shown))) setDraft(null);
  };

  // Editing opens every part, so a part left empty at joining can be written now.
  const parts = draft ? JOINING_PARTS : JOINING_PARTS.filter((p) => partHasWords(kept.words, p));
  const placeValue: PlaceValue = draft ? { location: draft.place.location ?? "", experienceYears: draft.place.experienceYears, wouldLive: draft.place.wouldLive ?? "" } : { location: "", experienceYears: null, wouldLive: "" };

  return (
    <section id="joining-words" aria-labelledby="joining-words-h" className={`scroll-mt-28 ${CARD}`} data-joining-words="">
      <div className="mb-2 flex items-start justify-between gap-3">
        <h2 id="joining-words-h" className={H2}>
          {t({ message: "Your words from joining", context: "joining words: the section's title" })}
        </h2>
        {draft === null && (
          <button type="button" onClick={() => setDraft(kept.words)} className={BTN_SECONDARY} data-joining-edit="">
            <Pencil className="h-4 w-4" aria-hidden="true" />
            {t({ message: "Edit", context: "joining words: start editing" })}
          </button>
        )}
      </div>
      <p className={HINT}>
        {t({ message: "What you wrote in your proposal, copied here as yours. Change anything you like: the proposal the village decided on stays as it was.", context: "joining words: what this is" })}
      </p>
      <p className={`mt-1 ${HINT}`}>
        {t({ message: "Only you see these until you choose to show a part on your public profile.", context: "joining words: who sees them" })}
      </p>

      <div className="mt-6 grid gap-6">
        {parts.map((part) => (
          <div key={part} role="group" aria-labelledby={`joining-part-${part}`} className="grid gap-3 rounded-xl border border-border bg-muted p-4" data-joining-part={part}>
            <h3 id={`joining-part-${part}`} className="font-display text-lg text-foreground">
              {titles[part]}
            </h3>
            {draft === null ? (
              <JoiningPartRead words={kept.words} part={part} />
            ) : part === "about" ? (
              <div className="grid gap-3">
                {(
                  [
                    ["based", t({ message: "Your city and country (optional)", context: "about you, the place box under where you live" })],
                    ["languages", t({ message: "Languages you work in (optional)", context: "about you" })],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="grid gap-1">
                    <span className={LABEL}>{label}</span>
                    <MicInput value={draft.about[k]} onChange={(e) => setDraft({ ...draft, about: { ...draft.about, [k]: e.target.value } })} className={FIELD} data-joining-field={`about.${k}`} />
                  </label>
                ))}
                <div className="grid gap-1">
                  <span className={LABEL} aria-hidden="true">
                    {t({ message: "Your story with us, in a line (optional)", context: "about you" })}
                  </span>
                  <GrowingText
                    id="joining-about-story"
                    label={t({ message: "Your story with us, in a line (optional)", context: "about you" })}
                    placeholder=""
                    value={draft.about.story}
                    onValue={(v) => setDraft({ ...draft, about: { ...draft.about, story: v } })}
                    max={ABOUT_STORY_MAX}
                    minRows={3}
                    mic
                  />
                </div>
              </div>
            ) : part === "place" ? (
              <PlaceQuestions
                idPrefix="joining-place"
                value={placeValue}
                onChange={(v) => setDraft({ ...draft, place: { location: v.location || null, experienceYears: v.experienceYears, wouldLive: v.wouldLive || null } })}
              />
            ) : (
              <div className="grid gap-3">
                {BEYOND_KEYS.map((k) => (
                  <div key={k} className="grid gap-1">
                    <span className={LABEL} aria-hidden="true">
                      {prompts[k]}
                    </span>
                    <GrowingText id={`joining-beyond-${k}`} label={prompts[k]} placeholder="" value={draft.beyond[k]} onValue={(v) => setDraft({ ...draft, beyond: { ...draft.beyond, [k]: v } })} max={BEYOND_MAX} minRows={3} mic />
                  </div>
                ))}
              </div>
            )}
            {draft === null && (
              <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
                <input type="checkbox" className={TICK} checked={kept.shown[part]} disabled={saving} onChange={(e) => toggle(part, e.target.checked)} data-joining-show={part} />
                <span>{t({ message: "Show this on my public profile", context: "joining words: the switch for one part" })}</span>
              </label>
            )}
          </div>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive" data-joining-error="">
          {error}
        </p>
      )}
      {draft !== null && (
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={() => void saveDraft()} disabled={saving} className={BTN_PRIMARY} data-joining-save="">
            {saving ? t({ message: "Saving...", context: "joining words: while saving" }) : t({ message: "Save my words", context: "joining words: save the edit" })}
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(null);
              setError("");
            }}
            className={BTN_SECONDARY}
          >
            {t({ message: "Cancel", context: "joining words: stop editing" })}
          </button>
        </div>
      )}
    </section>
  );
}
