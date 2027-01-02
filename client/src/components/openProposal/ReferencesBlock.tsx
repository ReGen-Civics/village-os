/**
 * Up to six references and the background-check consent, on both proposal doors (AboutYou.tsx holds the value they fill
 * and its rules; the contract is shared/proposalAbout.ts). The references are third-party data: the form says who sees
 * them, and the server keeps them for the deciders only, away from every AI.
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { REFERENCES_MAX, REFERENCE_CONTACT_MAX, REFERENCE_HOW_MAX, REFERENCE_NAME_MAX, type ProposalReference } from "@shared/proposalAbout";
import { LimitSigns } from "@/components/form/LimitSigns";
import GrowingField from "@/components/form/GrowingField";
import MicInput from "@/components/form/MicInput";
import { ABOUT_FIELD, consentRequired, type AboutYouValue } from "@/components/openProposal/AboutYou";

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
