/**
 * A PERSON'S OWN WORDS FROM THEIR PROPOSAL, READ (the lead, 1 Dec 2026; shared/joiningWords.ts).
 *
 * One part per block, each only when it holds words: About you's facts, the three answers, Beyond the role. Drawn
 * the same for the person on their own profile and, for the parts they chose to show, on their public profile. The
 * labels are the proposal form's own words (components/openProposal/AboutYou.tsx, PlaceQuestions.tsx), so the
 * person reads back what they were asked. Nothing here judges, ranks or sorts anyone.
 */
import { useLingui } from "@lingui/react/macro";
import { useVillageName } from "@/hooks/useVillageName";
import { useBeyondPrompts } from "@/components/beyond/useBeyondPrompts";
import { BEYOND_KEYS } from "@shared/beyondTheRole";
import { EXPERIENCE_MAX, type LocationChoice, type WouldLive } from "@shared/proposalPlace";
import { partHasWords, type JoiningPart, type JoiningWords } from "@shared/joiningWords";

const DT = "text-sm font-semibold text-foreground";
const DD = "whitespace-pre-wrap text-base leading-relaxed text-muted-foreground";

/** The proposal form's own words for each choice, keyed by the union so a new choice cannot draw blank. */
export function usePlaceSaid() {
  const { t } = useLingui();
  const village = useVillageName();
  const location: Record<LocationChoice, string> = {
    nearby: t({ message: "I live nearby", context: "proposal form, the location question, a choice" }),
    moving: t({ message: "I'm planning to move nearby", context: "proposal form, the location question, a choice" }),
    not_nearby: t({ message: "I don't plan to live nearby", context: "proposal form, the location question, a choice" }),
  };
  const wouldLive: Record<WouldLive, string> = {
    yes: t({ message: "Yes, I'd love to", context: "proposal form, the live here question, a choice" }),
    later: t({ message: "Maybe later", context: "proposal form, the live here question, a choice" }),
    // voice-ok: the lead's own words for this choice, 30 Nov 2026
    no: t({ message: "No, I want to help but not live there", context: "proposal form, the live here question, a choice" }),
  };
  const years = (n: number) =>
    n >= EXPERIENCE_MAX
      ? t({ message: `${EXPERIENCE_MAX} or more years`, context: "proposal form, years of experience, the slider's top" })
      : n === 0
        ? t({ message: "Under a year", context: "proposal form, years of experience, zero" })
        : n === 1
          ? t({ message: "1 year", context: "proposal form, years of experience, one" })
          : t({ message: `${n} years`, context: "proposal form, years of experience, several" });
  return {
    location,
    wouldLive,
    years,
    locationQ: t({ message: "Where do you live?", context: "proposal form, the location question" }),
    yearsQ: t({ message: "Years of experience in this kind of work", context: "proposal form, the experience question" }),
    wouldLiveQ: t({ message: `Would you want to live at ${village} yourself?`, context: "proposal form, the live here question, the village's name from the brand" }),
  };
}

/** Each part's title, in the person's language. */
export function usePartTitles(): Record<JoiningPart, string> {
  const { t } = useLingui();
  return {
    about: t({ message: "About you", context: "joining words: a part's title" }),
    place: t({ message: "Where you live and your experience", context: "joining words: a part's title" }),
    beyond: t({ message: "Beyond the role", context: "beyond the role: the section's title" }),
  };
}

export function JoiningPartRead({ words, part }: { words: JoiningWords; part: JoiningPart }) {
  const { t } = useLingui();
  const place = usePlaceSaid();
  const prompts = useBeyondPrompts();
  if (!partHasWords(words, part)) return null;
  const rows: Array<{ q: string; a: string }> = [];
  if (part === "about") {
    if (words.about.based.trim()) rows.push({ q: t({ message: "Based in", context: "about you" }), a: words.about.based });
    if (words.about.languages.trim()) rows.push({ q: t({ message: "Languages", context: "about you" }), a: words.about.languages });
    if (words.about.story.trim()) rows.push({ q: t({ message: "Story with us", context: "about you" }), a: words.about.story });
  } else if (part === "place") {
    if (words.place.location) rows.push({ q: place.locationQ, a: place.location[words.place.location] });
    if (words.place.experienceYears !== null) rows.push({ q: place.yearsQ, a: place.years(words.place.experienceYears) });
    if (words.place.wouldLive) rows.push({ q: place.wouldLiveQ, a: place.wouldLive[words.place.wouldLive] });
  } else {
    for (const k of BEYOND_KEYS) if (words.beyond[k].trim()) rows.push({ q: prompts[k], a: words.beyond[k] });
  }
  return (
    <dl className="grid gap-3" data-joining-read={part}>
      {rows.map((r) => (
        <div key={r.q} className="grid gap-1">
          <dt className={DT}>{r.q}</dt>
          <dd className={DD}>{r.a}</dd>
        </div>
      ))}
    </dl>
  );
}
