/**
 * ABOUT YOU (joining lane PR 2; the contract is shared/proposalAbout.ts).
 *
 *   AboutYouFacts    where you are based, your languages, your story with us
 *
 * The references and the background-check consent are ReferencesBlock.tsx, which the open form loads after its first
 * view. What the people who decide a proposal read is AboutYouView.tsx.
 *
 * Used by the open form (/propose-a-role) and by the member door's "About you"
 * step, so both ask the same things in the same words. The fields wear the
 * classes the rest of the site's forms wear (the profile's cards and inputs):
 * a `fieldClass` can be handed in where a host draws its own.
 *
 * The references are third-party data. The form says who sees them, and the
 * server keeps them for the deciders only, away from every AI.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import GrowingField from "@/components/form/GrowingField";
import {
  ABOUT_BASED_MAX,
  ABOUT_LANGUAGES_MAX,
  ABOUT_STORY_MAX,
  ABOUT_WORDS,
  checkConsentVersion,
  checkNeeded,
  parseReferences,
  type ProposalAbout,
  type ProposalReference,
} from "@shared/proposalAbout";
import PlaceQuestions from "@/components/openProposal/PlaceQuestions";
export { placeGaps } from "@/components/openProposal/PlaceQuestions";
import { isExperienceYears, isLocationChoice, isWouldLive, type LocationChoice, type WouldLive } from "@shared/proposalPlace";

export const ABOUT_FIELD =
  "w-full rounded-lg border border-border bg-background px-4 py-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const LABEL = "mb-2 block text-sm font-semibold text-card-foreground";

export interface AboutYouValue {
  based: string;
  languages: string;
  story: string;
  /** The three questions (shared/proposalPlace.ts): "" or null while unanswered. */
  location: LocationChoice | "";
  experienceYears: number | null;
  wouldLive: WouldLive | "";
  references: ProposalReference[];
  consent: boolean;
}

export const EMPTY_ABOUT_YOU: AboutYouValue = { based: "", languages: "", story: "", location: "", experienceYears: null, wouldLive: "", references: [], consent: false };

/** The value as the answers hold it, from anything. */
export function aboutYouOf(v: unknown): AboutYouValue {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const s = (x: unknown) => (typeof x === "string" ? x : "");
  const refs = Array.isArray(o.references) ? (o.references as any[]).map((r) => ({ name: s(r?.name), how: s(r?.how), contact: s(r?.contact) })) : [];
  return {
    based: s(o.based),
    languages: s(o.languages),
    story: s(o.story),
    location: isLocationChoice(o.location) ? o.location : "",
    experienceYears: isExperienceYears(o.experienceYears) ? o.experienceYears : null,
    wouldLive: isWouldLive(o.wouldLive) ? o.wouldLive : "",
    references: refs,
    consent: o.consent === true,
  };
}

/** Whether the references are all blank (a blank row is one with nothing in it). */
export const referencesBlank = (refs: readonly ProposalReference[]): boolean => refs.every((r) => !r.name.trim() && !r.how.trim() && !r.contact.trim());

/** Whether the consent tick is required: references all blank, or a role picked is always checked. */
export function consentRequired(v: AboutYouValue, alwaysChecked: boolean): boolean {
  const judged = parseReferences(v.references);
  // A half-filled reference is a problem of its own; it does not count as given.
  const given = judged.ok ? judged.value : [];
  return checkNeeded(given, alwaysChecked).needed;
}

/** The step's verdict, in the shared rules' own words. */
export function aboutYouProblem(raw: unknown, alwaysChecked: boolean): string | null {
  const v = aboutYouOf(raw);
  const judged = parseReferences(v.references);
  if (!judged.ok) return judged.error;
  if (checkNeeded(judged.value, alwaysChecked).needed && !v.consent) return ABOUT_WORDS.needConsent;
  return null;
}

/** What goes to the server for the section: the references, the facts, and the tick with the wording version shown. */
export function aboutYouBody(v: AboutYouValue, alwaysChecked = false): { references: ProposalReference[]; about: ProposalAbout; checkConsent?: { given: true; version: string } } {
  const about: ProposalAbout = {};
  if (v.based.trim()) about.based = v.based.trim();
  if (v.languages.trim()) about.languages = v.languages.trim();
  if (v.story.trim()) about.story = v.story.trim();
  if (v.location) about.location = v.location;
  if (v.experienceYears != null) about.experienceYears = v.experienceYears;
  if (v.wouldLive) about.wouldLive = v.wouldLive;
  const refs = v.references.map((r) => ({ name: r.name.trim(), how: r.how.trim(), contact: r.contact.trim() })).filter((r) => r.name || r.how || r.contact);
  return { references: refs, about, ...(v.consent ? { checkConsent: { given: true as const, version: checkConsentVersion(alwaysChecked) } } : {}) };
}

export function AboutYouFacts({
  value,
  onChange,
  fieldClass = ABOUT_FIELD,
  idPrefix = "about",
  storyAssist,
}: {
  value: AboutYouValue;
  onChange: (next: AboutYouValue) => void;
  fieldClass?: string;
  idPrefix?: string;
  /** "Ask Sera for a first draft" and the draft mark for the story line, when the page can offer them (shared/seraDrafts.ts). */
  storyAssist?: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <div className="grid gap-4" data-about-facts="">
      <PlaceQuestions value={value} onChange={onChange} idPrefix={idPrefix} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${idPrefix}-based`} className={LABEL}>
            {t({ message: "Your city and country (optional)", context: "about you, the place box under where you live" })}
          </label>
          <GrowingField minRows={2} id={`${idPrefix}-based`} clip="based" limit={ABOUT_BASED_MAX} value={value.based} onChange={(based) => onChange({ ...value, based })} className={fieldClass} />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-languages`} className={LABEL}>
            {t({ message: "Languages you work in (optional)", context: "about you" })}
          </label>
          <GrowingField minRows={2} id={`${idPrefix}-languages`} clip="languages" limit={ABOUT_LANGUAGES_MAX} value={value.languages} onChange={(languages) => onChange({ ...value, languages })} className={fieldClass} />
        </div>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-story`} className={LABEL}>
          {t({ message: "Your story with us, in a line (optional)", context: "about you" })}
        </label>
        <GrowingField minRows={2} id={`${idPrefix}-story`} clip="story" limit={ABOUT_STORY_MAX} value={value.story} onChange={(story) => onChange({ ...value, story })} className={fieldClass} />
        {storyAssist && <div className="mt-2 grid gap-2">{storyAssist}</div>}
      </div>
    </div>
  );
}
