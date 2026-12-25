/**
 * What the people who decide a proposal read of its "About you" (AboutYou.tsx holds the fields the applicant fills in;
 * the contract is shared/proposalAbout.ts).
 */
import { useLingui } from "@lingui/react/macro";
// A value import of the runtime: the build compiles the English of a file that imports it.
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { ABOUT_WORDS, checkLine, type BackgroundCheck, type ProposalAbout, type ProposalReference } from "@shared/proposalAbout";
import { TypedEnglish } from "@/components/openProposal/TypedEnglish";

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
