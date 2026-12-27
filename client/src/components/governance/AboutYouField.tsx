/**
 * THE MEMBER DOOR'S "ABOUT YOU" STEP (joining lane PR 2): where you are based,
 * your languages, your story with us, up to six references, and the
 * background-check consent. The same pieces as the open form's section
 * (components/openProposal/AboutYou.tsx), so both doors ask the same things.
 *
 * What the member's profile already holds is not asked again: their time zone
 * lives on the profile (TimeZoneField), and the earliest start is the terms
 * step's "First day". Links and files stay on the open form.
 *
 * Whether a role picked is always background-checked comes from the org chart
 * the wizard already holds (`alwaysChecked` on the role).
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useVillageLinks } from "@/lib/gameApi";
import type { FieldSpec } from "./wizardConfig";
import { StoryAssist } from "./SeraDraftFields";
import { ReferencesBlock } from "@/components/openProposal/ReferencesBlock";
import { AboutYouFacts, aboutYouOf, aboutYouProblem } from "@/components/openProposal/AboutYou";
import { loadOrg } from "./pickSources";
import { PLACE_WORDS } from "@shared/proposalPlace";
import { pickedSeats } from "./SeatPicksField";
import { useWizardWords } from "@/components/governance/wizardWords";

/** Whether any role picked is always background-checked, from the org chart's roles. */
export function alwaysCheckedIn(roles: ReadonlyArray<Record<string, any>> | null | undefined, ids: readonly string[]): boolean {
  return ids.some((id) => (roles ?? []).find((r) => String(r?.id) === id)?.alwaysChecked === true);
}

/** The org chart's roles as last read, so the step's verdict (which is synchronous) can ask the same question the field does. The route judges it again. */
let known: Array<Record<string, any>> | null = null;

/** Whether any role picked in these answers is always checked, as last read off the org chart. */
export const aboutYouAlwaysChecked = (a: Record<string, unknown>): boolean => alwaysCheckedIn(known, pickedSeats(a.seatIds ?? a.seatId));

/** The step's verdict. */
export const aboutYouStepProblem = (v: unknown, a: Record<string, unknown>): string | null =>
  placeProblem(aboutYouOf(v)) ?? aboutYouProblem(v, alwaysCheckedIn(known, pickedSeats(a.seatIds ?? a.seatId)));

/**
 * The three questions on every proposal (shared/proposalPlace.ts), asked of a member's seat proposal too: the first one
 * still unanswered, in the words the role proposal form says. A plain string, as the step's other checks are; the
 * wizard draws it through the catalog.
 */
export function placeProblem(v: { location: string; experienceYears: number | null; wouldLive: string }): string | null {
  if (!v.location) return PLACE_WORDS.en.refusal.location;
  if (v.experienceYears == null) return PLACE_WORDS.en.refusal.experienceYears;
  if (!v.wouldLive) return PLACE_WORDS.en.refusal.wouldLive;
  return null;
}

export function useAlwaysChecked(ids: readonly string[]): boolean {
  const [org, setOrg] = useState<Array<Record<string, any>> | null>(null);
  useEffect(() => {
    let alive = true;
    void loadOrg().then((o) => {
      known = Array.isArray(o?.roles) ? o.roles : [];
      if (alive) setOrg(known);
    });
    return () => {
      alive = false;
    };
  }, []);
  return alwaysCheckedIn(org, ids);
}

const FIELD = "w-full min-h-[44px] rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-deep aria-[invalid=true]:border-coral";

export default function AboutYouField({
  field,
  value,
  onChange,
  answers,
  problem,
  setAnswer,
}: {
  field: FieldSpec;
  value: unknown;
  onChange: (next: unknown) => void;
  answers: Record<string, unknown>;
  problem?: string | null;
  setAnswer?: (key: string, value: unknown) => void;
}) {
  const ww = useWizardWords();
  const v = aboutYouOf(value);
  const always = useAlwaysChecked(pickedSeats(answers.seatIds ?? answers.seatId));
  const { t } = useLingui();
  const { contactEmail } = useVillageLinks();
  return (
    <div className="grid gap-5" data-about-field="">
      {field.help && <p className="text-sm text-muted-foreground">{ww(field.help)}</p>}
      {contactEmail && (
        <p className="text-sm text-muted-foreground" data-door-files-line="">
          {t`Send links, a CV or any other files to ${contactEmail} with your name in the subject line.`}
        </p>
      )}
      <AboutYouFacts
        value={v}
        onChange={onChange}
        fieldClass={FIELD}
        idPrefix="door-about"
        storyAssist={<StoryAssist story={v.story} answers={answers} onStory={(story) => onChange({ ...v, story })} setAnswer={setAnswer} />}
      />
      <ReferencesBlock value={v} onChange={onChange} alwaysChecked={always} fieldClass={FIELD} idPrefix="door-about" invalid={!!problem} />
      {problem && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {problem === PLACE_WORDS.en.refusal.location
            ? t({ message: "Choose where you live: nearby, planning to move nearby, or not planning to live nearby.", context: "proposal form check, the three questions" })
            : problem === PLACE_WORDS.en.refusal.experienceYears
              ? t({ message: "Say how many years you've done this kind of work, from 0 to 20 or more.", context: "proposal form check, the three questions" })
              : problem === PLACE_WORDS.en.refusal.wouldLive
                ? t({ message: "Say whether you'd want to live in the village yourself.", context: "proposal form check, the three questions" })
                : problem}
        </p>
      )}
    </div>
  );
}

/** The review step's reading of the answers: what will be sent, in a few lines. */
export function aboutYouReview(v: unknown): string {
  const a = aboutYouOf(v);
  const given = a.references.filter((r) => r.name.trim() || r.contact.trim()).length;
  return [
    a.based.trim() && i18n._(msg({ message: `Based in: ${a.based.trim()}`, context: "role proposal, review step, About you summary line" })),
    a.languages.trim() && i18n._(msg({ message: `Languages: ${a.languages.trim()}`, context: "role proposal, review step, About you summary line" })),
    a.story.trim() && i18n._(msg({ message: `Story with us: ${a.story.trim()}`, context: "role proposal, review step, About you summary line" })),
    given
      ? i18n._(msg({ message: `References: ${given}`, context: "role proposal, review step, About you summary line" }))
      : i18n._(msg({ message: "References: none, so a background check", context: "role proposal, review step, About you summary line" })),
    a.consent && i18n._(msg({ message: "Background check: agreed", context: "role proposal, review step, About you summary line" })),
  ]
    .filter(Boolean)
    .join("\n");
}
