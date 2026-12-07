/**
 * THE THREE QUESTIONS ON EVERY PROPOSAL (the lead, 30 Nov 2026; the shape, the words and the guardrail are
 * shared/proposalPlace.ts): where you live, your years in this kind of work, and whether you'd want to live here.
 *
 *   - Where you live: three choices you tap, real radio buttons (arrow keys move between them, Space chooses). The city
 *     and country box under it is the about block's own `based` (components/openProposal/AboutYou.tsx).
 *   - Years: a slider from 0 to 20 or more, a native range so every keyboard key a slider takes works, with its value
 *     said in words to a screen reader (`aria-valuetext`) and beside it. It stays unanswered until it is moved or a key
 *     is pressed on it: a slider always shows a value, and a value nobody chose would be a guess.
 *   - Live here: three choices, the village named from the brand.
 *
 * These answers are only shown to the people reviewing. The platform never filters, ranks or hides anyone on them.
 */
import { useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useVillageName } from "@/hooks/useVillageName";
import { EXPERIENCE_MAX, type LocationChoice, type WouldLive } from "@shared/proposalPlace";

const LABEL = "mb-2 block text-sm font-semibold text-card-foreground";
const PILL =
  "flex min-h-11 cursor-pointer items-center rounded-xl border border-border bg-card px-4 py-2 text-sm text-foreground transition-colors peer-checked:border-notice peer-checked:bg-notice/10 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-ring";

/**
 * The three questions still unanswered, as the form's gaps: each with its field, the words the form says, and the
 * place on the page the gap's link takes the cursor to. `t` is the page's own Lingui `t`.
 */
// `t` arrives as a value here, so the words are written with `msg` (compiled to a message id at build time) and only
// translated through `t`: a bare `t({ message })` outside the component is never compiled, so it has no id, no Spanish
// and cannot be changed with Edit words (scripts/build-i18n-catalogs.mjs refuses one in the built client).
export function placeGaps(v: PlaceValue, t: (d: MessageDescriptor) => string, idPrefix: string): Array<{ field: "location" | "experienceYears" | "wouldLive"; message: string; target: string }> {
  const out: Array<{ field: "location" | "experienceYears" | "wouldLive"; message: string; target: string }> = [];
  if (!v.location) out.push({ field: "location", message: t(msg({ message: "Choose where you live: nearby, planning to move nearby, or not planning to live nearby.", context: "proposal form check, the three questions" })), target: `#${idPrefix}-location` });
  if (v.experienceYears == null) out.push({ field: "experienceYears", message: t(msg({ message: "Say how many years you've done this kind of work, from 0 to 20 or more.", context: "proposal form check, the three questions" })), target: `#${idPrefix}-experience` });
  if (!v.wouldLive) out.push({ field: "wouldLive", message: t(msg({ message: "Say whether you'd want to live in the village yourself.", context: "proposal form check, the three questions" })), target: `#${idPrefix}-would-live` });
  return out;
}

export interface PlaceValue {
  location: LocationChoice | "";
  experienceYears: number | null;
  wouldLive: WouldLive | "";
}

function Choices<K extends string>({ name, legend, choices, value, onPick, id }: { name: string; legend: string; choices: ReadonlyArray<{ key: K; words: string }>; value: K | ""; onPick: (k: K) => void; id: string }) {
  return (
    <fieldset id={id} tabIndex={-1} className="scroll-mt-24 outline-none" data-place-question={name}>
      <legend className={LABEL}>{legend}</legend>
      <div className="flex flex-wrap gap-2" role="presentation">
        {choices.map((c) => (
          <label key={c.key} className="relative">
            <input type="radio" name={`${id}-choice`} value={c.key} checked={value === c.key} onChange={() => onPick(c.key)} className="peer sr-only" data-place-choice={c.key} />
            <span className={PILL}>{c.words}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function PlaceQuestions<V extends PlaceValue>({ value, onChange, idPrefix }: { value: V; onChange: (next: V) => void; idPrefix: string }) {
  const { t } = useLingui();
  const village = useVillageName();
  const years = value.experienceYears;
  const yearsSaid = (n: number) =>
    n >= EXPERIENCE_MAX
      ? t({ message: `${EXPERIENCE_MAX} or more years`, context: "proposal form, years of experience, the slider's top" })
      : n === 0
        ? t({ message: "Under a year", context: "proposal form, years of experience, zero" })
        : n === 1
          ? t({ message: "1 year", context: "proposal form, years of experience, one" })
          : t({ message: `${n} years`, context: "proposal form, years of experience, several" });
  const notYet = t({ message: "Not answered yet: move the slider", context: "proposal form, years of experience, before it is moved" });
  const setYears = (raw: string) => {
    const n = Math.max(0, Math.min(EXPERIENCE_MAX, Math.round(Number(raw))));
    if (Number.isFinite(n) && n !== value.experienceYears) onChange({ ...value, experienceYears: n });
  };
  return (
    <div className="grid gap-5" data-place-questions="">
      <Choices
        id={`${idPrefix}-location`}
        name="location"
        legend={t({ message: "Where do you live?", context: "proposal form, the location question" })}
        value={value.location}
        onPick={(location) => onChange({ ...value, location })}
        choices={[
          { key: "nearby", words: t({ message: "I live nearby", context: "proposal form, the location question, a choice" }) },
          { key: "moving", words: t({ message: "I'm planning to move nearby", context: "proposal form, the location question, a choice" }) },
          { key: "not_nearby", words: t({ message: "I don't plan to live nearby", context: "proposal form, the location question, a choice" }) },
        ]}
      />
      <div data-place-question="experienceYears">
        <label htmlFor={`${idPrefix}-experience`} className={LABEL}>
          {t({ message: "Years of experience in this kind of work", context: "proposal form, the experience question" })}
        </label>
        <div className="flex items-center gap-4">
          <input
            id={`${idPrefix}-experience`}
            type="range"
            min={0}
            max={EXPERIENCE_MAX}
            step={1}
            value={years ?? 0}
            aria-valuetext={years == null ? notYet : yearsSaid(years)}
            onChange={(e) => setYears(e.target.value)}
            // A key or a press that leaves the value where it stood still answers (0 is an answer too).
            onKeyUp={(e) => years == null && setYears(e.currentTarget.value)}
            onPointerUp={(e) => years == null && setYears(e.currentTarget.value)}
            className="min-h-11 w-full scroll-mt-24 accent-notice"
            data-answered={years == null ? "false" : "true"}
          />
          <output htmlFor={`${idPrefix}-experience`} className="w-32 shrink-0 text-sm font-semibold text-foreground" data-place-years="">
            {/* "Not yet" read as an answer (7 Dec 2026 walk): someone new to the work left it there and was told to answer. */}
            {years == null ? t({ message: "Move the slider", context: "proposal form, years of experience, before it is moved, beside the slider" }) : yearsSaid(years)}
          </output>
        </div>
      </div>
      <Choices
        id={`${idPrefix}-would-live`}
        name="wouldLive"
        legend={t({ message: `Would you want to live at ${village} yourself?`, context: "proposal form, the live here question, the village's name from the brand" })}
        value={value.wouldLive}
        onPick={(wouldLive) => onChange({ ...value, wouldLive })}
        choices={[
          { key: "yes", words: t({ message: "Yes, I'd love to", context: "proposal form, the live here question, a choice" }) },
          { key: "later", words: t({ message: "Maybe later", context: "proposal form, the live here question, a choice" }) },
          // voice-ok: the lead's own words for this choice, 30 Nov 2026
          { key: "no", words: t({ message: "No, I want to help but not live there", context: "proposal form, the live here question, a choice" }) },
        ]}
      />
    </div>
  );
}
