/**
 * THE LETTERS TICK on the role proposal form and on "Start a conversation" (the lead, 1 Dec 2026;
 * shared/proposalLettersYes.ts). Unticked until the applicant ticks it, and never required: unticked, the proposal
 * goes exactly as before and nothing is recorded.
 *
 * The words are the village's setting. The platform's own words are shown in the reader's language; a village's own
 * words are shown as the village wrote them.
 */
import { useLingui } from "@lingui/react/macro";
import { TICK } from "@/components/journey/look";
import { LETTERS_TICK_DEFAULT, lettersTickWords } from "@shared/proposalLettersYes";

export default function LettersTick({ id, words, checked, onChange }: { id: string; words: string | null | undefined; checked: boolean; onChange: (next: boolean) => void }) {
  const { t } = useLingui();
  const set = lettersTickWords(words);
  const shown =
    set === LETTERS_TICK_DEFAULT
      ? t({ message: "Yes, send me news and invitations from the village, like open calls and gatherings. I can stop any time.", context: "role proposal form: the letters tick" })
      : set;
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border/60 px-4 py-3" data-letters-tick="">
      <input id={id} type="checkbox" className={`${TICK} mt-0.5`} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 break-words text-foreground">{shown}</span>
    </label>
  );
}
