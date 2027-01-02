/**
 * THE GOODBYE'S LANGUAGE (the lead, 11 Dec 2026): beside "Send the not-invited letter" and the decline, English or
 * Español, starting on the applicant's own language. The letter and the role names it carries follow the choice (the
 * server's `goodbyeLanguage`). Two radio buttons in a fieldset, so a keyboard moves between them with the arrows.
 */
import { useLingui } from "@lingui/react/macro";
import type { ApplicantLanguage } from "@shared/applicantWords";

export default function GoodbyeLanguage({ value, onChange, name }: { value: ApplicantLanguage; onChange: (v: ApplicantLanguage) => void; name: string }) {
  const { t } = useLingui();
  const choices: Array<{ lang: ApplicantLanguage; label: string }> = [
    { lang: "en", label: t({ message: "English", context: "open proposal: the goodbye letter's language, the name of the language" }) },
    { lang: "es", label: t({ message: "Español", context: "open proposal: the goodbye letter's language, the name of the language" }) },
  ];
  return (
    <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1" data-goodbye-language={value}>
      <legend className="mb-1 w-full text-sm font-semibold text-foreground">{t({ message: "The letter's language", context: "open proposal: the goodbye letter's language, its label" })}</legend>
      {choices.map((c) => (
        <label key={c.lang} className="flex min-h-11 items-center gap-2 text-sm text-foreground" lang={c.lang}>
          <input type="radio" name={name} value={c.lang} checked={value === c.lang} onChange={() => onChange(c.lang)} className="size-5" />
          {c.label}
        </label>
      ))}
    </fieldset>
  );
}

/** The note's count, shown once it is near the limit (four fifths), so nothing is cut without warning. */
export function NoteCount({ length, max, id }: { length: number; max: number; id?: string }) {
  const { t } = useLingui();
  if (length < Math.floor(max * 0.8)) return null;
  return (
    <p id={id} className={`mt-1 text-sm ${length >= max ? "text-destructive" : "text-muted-foreground"}`} aria-live="polite" data-note-count="">
      {t({ message: `${length} of ${max} characters`, context: "open proposal: the note for the applicant, its length near the limit" })}
    </p>
  );
}
