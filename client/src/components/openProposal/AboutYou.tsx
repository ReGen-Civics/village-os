/**
 * ABOUT YOU (joining lane PR 2; the contract is shared/proposalAbout.ts).
 *
 *   AboutYouFacts    where you are based, your languages, your story with us
 *   ReferencesBlock  up to six references and the background-check consent
 *   AboutYouView     what the people who decide a proposal read
 *
 * Used by the open form (/propose-a-role) and by the member door's "About you"
 * step, so both ask the same things in the same words. The fields wear the
 * classes the rest of the site's forms wear (the profile's cards and inputs):
 * a `fieldClass` can be handed in where a host draws its own.
 *
 * The references are third-party data. The form says who sees them, and the
 * server keeps them for the deciders only, away from every AI.
 */
import { LimitSigns } from "@/components/form/LimitSigns";
import { useState, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
// A value import of the runtime: the build compiles the English of a file that imports it.
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import GrowingField from "@/components/form/GrowingField";
import {
  ABOUT_BASED_MAX,
  ABOUT_LANGUAGES_MAX,
  ABOUT_STORY_MAX,
  CHECK_WORDS,
  REFERENCES_MAX,
  REFERENCE_CONTACT_MAX,
  REFERENCE_HOW_MAX,
  REFERENCE_NAME_MAX,
  ABOUT_WORDS,
  checkConsentVersion,
  checkLine,
  checkNeeded,
  parseReferences,
  type BackgroundCheck,
  type ProposalAbout,
  type ProposalReference,
} from "@shared/proposalAbout";
import MicInput from "@/components/form/MicInput";
import PlaceQuestions from "@/components/openProposal/PlaceQuestions";
import { TypedEnglish } from "@/components/openProposal/TypedEnglish";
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

const BLANK_REF: ProposalReference = { name: "", how: "", contact: "" };

/** Reference rows drawn before "Add another reference" is pressed: the three the form always showed, of up to six (the lead, 19 Nov 2026). */
export const REFERENCE_ROWS_SHOWN = 3;

/** How many reference rows to draw: the first three, every row that holds something, and any the person added. */
export function referenceRowsToShow(refs: readonly ProposalReference[], added: number): number {
  let last = -1;
  refs.forEach((r, i) => {
    if (r && (r.name.trim() || r.how.trim() || r.contact.trim())) last = i;
  });
  return Math.min(REFERENCES_MAX, Math.max(REFERENCE_ROWS_SHOWN + added, last + 1));
}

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

export function ReferencesBlock({
  value,
  onChange,
  alwaysChecked,
  fieldClass = ABOUT_FIELD,
  idPrefix = "about",
  invalid,
}: {
  value: AboutYouValue;
  onChange: (next: AboutYouValue) => void;
  /** A role picked is always background-checked. */
  alwaysChecked: boolean;
  fieldClass?: string;
  idPrefix?: string;
  invalid?: boolean;
}) {
  const { t } = useLingui();
  const [added, setAdded] = useState(0);
  const shown = referenceRowsToShow(value.references, added);
  const rows = Array.from({ length: shown }, (_, i) => value.references[i] ?? BLANK_REF);
  const setRow = (i: number, next: ProposalReference) => onChange({ ...value, references: rows.map((r, k) => (k === i ? next : r)) });
  const needed = consentRequired(value, alwaysChecked);
  return (
    <fieldset className="grid gap-4" data-references="" aria-invalid={invalid || undefined}>
      <legend className="mb-1 text-sm font-semibold text-card-foreground">{t({ message: "References (optional)", context: "about you" })}</legend>
      <p className="text-sm text-muted-foreground">{t({ message: "If you give references, give at least two. We prefer three, and you can add up to six. Each needs a name, how you know them, and an email or phone number.", context: "about you" })}</p>
      {rows.map((r, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.2fr)]" data-reference-row={i}>
          <div className="min-w-0">
          <MicInput
            aria-label={t({ message: `Reference ${i + 1}: name`, context: "about you" })}
            placeholder={t({ message: "Name", context: "about you reference" })}
            autoComplete="off"
            value={r.name}
            onChange={(e) => setRow(i, { ...r, name: e.target.value })}
            className={fieldClass}
            aria-invalid={r.name.length > REFERENCE_NAME_MAX || undefined}
            aria-describedby={`${idPrefix}-ref-${i}-name-count`}
          />
          <LimitSigns value={r.name} max={REFERENCE_NAME_MAX} id={`${idPrefix}-ref-${i}-name-count`} voice={false} />
          </div>
          <div className="min-w-0">
          <GrowingField
            minRows={2}
            aria-label={t({ message: `Reference ${i + 1}: how you know them`, context: "about you" })}
            placeholder={t({ message: "How you know them", context: "about you reference" })}
            id={`${idPrefix}-ref-${i}-how`}
            limit={REFERENCE_HOW_MAX}
            autoComplete="off"
            value={r.how}
            onChange={(how) => setRow(i, { ...r, how })}
            clip={`reference-${i + 1}`}
            className={fieldClass}
          />
          </div>
          <div className="min-w-0">
          {/* textbox-ok: an email address or a phone number, which voice writes down badly */}
          <input
            aria-label={t({ message: `Reference ${i + 1}: email or phone`, context: "about you" })}
            placeholder={t({ message: "Email or phone", context: "about you reference" })}
            autoComplete="off"
            value={r.contact}
            onChange={(e) => setRow(i, { ...r, contact: e.target.value })}
            className={fieldClass}
            aria-invalid={r.contact.length > REFERENCE_CONTACT_MAX || undefined}
            aria-describedby={`${idPrefix}-ref-${i}-contact-count`}
          />
          <LimitSigns value={r.contact} max={REFERENCE_CONTACT_MAX} id={`${idPrefix}-ref-${i}-contact-count`} voice={false} />
          </div>
        </div>
      ))}
      {shown < REFERENCES_MAX && (
        <button
          type="button"
          className="inline-flex min-h-11 items-center justify-self-start rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setAdded((n) => n + 1)}
          data-reference-add=""
        >
          {t({ message: "Add another reference", context: "about you" })}
        </button>
      )}
      <div className="grid gap-2 rounded-lg border border-border bg-muted p-4 text-sm text-foreground" data-check-words="">
        <p className="font-semibold">{t({ message: "References and a background check", context: "about you" })}</p>
        {/* An always-checked role: the check is not an alternative to references (CHECK_WORDS_ALWAYS), and no cost is promised. */}
        {alwaysChecked ? (
          <>
            <p data-check-role="" className="font-semibold">
              {t({ message: "A check happens for this role whatever the references say.", context: "about you" })}
            </p>
            <p>{t({ message: "We still ask for references if you're shortlisted. We cover its cost. The provider depends on your country.", context: "about you" })}</p>
          </>
        ) : (
          <p>{t({ message: "If you leave the references blank, we'll run a background check instead. We cover its cost. The provider depends on your country.", context: "about you" })}</p>
        )}
        <p>{t({ message: "We contact your references only after our first conversation, and only with your OK.", context: "about you" })}</p>
        <p className="text-muted-foreground">{t({ message: "Only the people who decide your proposal see your references. No AI reads them. We delete them when we delete your proposal, or when we remove your name and email.", context: "about you" })}</p>
        {needed && (
          <label className="flex min-h-11 items-start gap-3 font-semibold" data-check-consent="">
            <input type="checkbox" id={`${idPrefix}-consent`} className="mt-1 size-5 shrink-0 accent-primary" checked={value.consent} onChange={(e) => onChange({ ...value, consent: e.target.checked })} />
            <span>{t({ message: "I have read this and I agree to the background check.", context: "about you" })}</span>
          </label>
        )}
      </div>
    </fieldset>
  );
}

/** What the server sends a decider (and nobody else). */
export interface ServedAboutYou {
  references: ProposalReference[];
  about: ProposalAbout;
  backgroundCheck: BackgroundCheck | null;
}

const CONSENT_MONTHS = [
  msg({ message: "Jan", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "Feb", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "Mar", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "Apr", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "May", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "Jun", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "Jul", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "Aug", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "Sep", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "Oct", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "Nov", context: "role application, about you, month shown in the consent day" }),
  msg({ message: "Dec", context: "role application, about you, month shown in the consent day" }),
] as const;
/**
 * The consent day as `formatDay` in shared/roleSheet.ts writes it ("10 Nov 2026", local time). Written here
 * on purpose (batch 153): importing roleSheet into this component reshuffled rollup's small-chunk merging until
 * two lazy-only modules rode the first page, and the boot-set guard refused the build.
 */
function consentDay(at: string): string {
  const t = new Date(at);
  return Number.isNaN(t.getTime()) ? "" : `${t.getDate()} ${i18n._(CONSENT_MONTHS[t.getMonth()])} ${t.getFullYear()}`;
}

export function AboutYouView({ about, typedIn, name = null }: { about: ServedAboutYou | null | undefined; /** The applicant's first name: this part is read by somebody else. */ name?: string | null; /** The language they applied in: Spanish facts offer "In English", translated on this device (TypedEnglish.tsx; the lead, 11 Dec 2026: "Yes, include About you too"). References are never offered. */ typedIn?: string | null }) {
  const { t } = useLingui();
  if (!about) return null;
  const { references, backgroundCheck } = about;
  const facts = [
    about.about.based && { label: t({ message: "Based in", context: "about you" }), text: about.about.based },
    about.about.languages && { label: t({ message: "Languages", context: "about you" }), text: about.about.languages },
    about.about.story && { label: t({ message: "Story with us", context: "about you" }), text: about.about.story },
  ].filter(Boolean) as Array<{ label: string; text: string }>;
  if (!facts.length && !references.length && !backgroundCheck) return null;
  const consent = backgroundCheck?.consent;
  // "10 Nov 2026", the way the rest of the card writes a day, never the ISO form (audit P5).
  const day = consent ? consentDay(consent.at) : "";
  return (
    <section aria-labelledby="op-aboutyou" className="grid gap-3" data-aboutyou="">
      <h2 id="op-aboutyou" className="text-lg font-bold text-foreground">
        {name
          ? t({ message: `About ${name}, references and background check`, context: "about you heading, as the people who decide read it" })
          : t({ message: "About them, references and background check", context: "about you heading, as the people who decide read it, no name known" })}
      </h2>
      <p className="text-sm text-muted-foreground">{t({ message: "Only the people who decide this proposal see these. No AI reads them on our side. A decider may translate them on their own device; nothing is sent or saved. They are deleted with the proposal.", context: "about you" })}</p>
      {facts.length > 0 && (
        <dl className="grid gap-1 text-sm">
          {facts.map((f) => (
            <div key={f.label} className="flex flex-wrap gap-x-3">
              <dt className="font-semibold text-foreground">{f.label}</dt>
              <dd className="min-w-0 break-words text-foreground">
                {f.text}
                {typedIn === "es" && <TypedEnglish text={f.text} />}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {references.length > 0 && (
        <ul className="grid gap-2" data-references-list="">
          {references.map((r, i) => (
            <li key={i} className="rounded-lg border border-border bg-card p-3 text-sm">
              <span className="font-semibold text-foreground">{r.name}</span>
              <span className="block text-muted-foreground">{r.how}</span>
              <span className="block break-all text-foreground">{r.contact}</span>
            </li>
          ))}
        </ul>
      )}
      {backgroundCheck && (
        <div className="grid gap-1 text-sm text-foreground" data-check-line="">
          <p className="font-semibold">{checkLine(backgroundCheck)}</p>
          <p className="text-muted-foreground">{consent ? ABOUT_WORDS.consentGiven(day) : ABOUT_WORDS.noConsent}</p>
        </div>
      )}
    </section>
  );
}

export { CHECK_WORDS };
