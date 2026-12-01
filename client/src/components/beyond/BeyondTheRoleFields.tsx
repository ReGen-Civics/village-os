/**
 * BEYOND THE ROLE, THE FORM (look A, the lead, 1 Dec 2026): four optional prompts, all open, each with its mic,
 * after the roles are picked. Used by the role proposal's own step and by the member door. Nothing here is ever
 * required: the form that holds it sends the same with or without it. Each answer is kept exactly as written.
 */
import GrowingText from "@/components/sessions/GrowingText";
import { BEYOND_KEYS, BEYOND_MAX, type BeyondAnswers } from "@shared/beyondTheRole";
import { useBeyondWords } from "./beyondWords";
import { useBeyondPrompts } from "./useBeyondPrompts";

const PANEL = "grid gap-2 rounded-xl border border-border bg-card p-4 text-foreground";

export default function BeyondTheRoleFields({
  value,
  onChange,
  idPrefix,
  headingId,
  headingClassName = "font-display text-xl text-foreground",
  hideTitle = false,
}: {
  value: BeyondAnswers;
  onChange: (next: BeyondAnswers) => void;
  /** Each box's id is `${idPrefix}-${key}`. */
  idPrefix: string;
  /** The heading's id, for a step that moves focus to it. */
  headingId?: string;
  headingClassName?: string;
  /**
   * The host already titles the step (the role proposal's step heading, the wizard's step label), so the section
   * draws no heading of its own: it takes its name from the host's heading (`headingId`), or from its title.
   */
  hideTitle?: boolean;
}) {
  const w = useBeyondWords();
  const prompts = useBeyondPrompts();
  return (
    <section
      className="grid gap-4"
      {...(hideTitle && !headingId ? { "aria-label": w.title } : { "aria-labelledby": headingId ?? `${idPrefix}-title` })}
      data-beyond-the-role=""
    >
      <div className="grid gap-1">
        {!hideTitle && (
          <h2 id={headingId ?? `${idPrefix}-title`} tabIndex={-1} className={`${headingClassName} outline-none`}>
            {w.title}
          </h2>
        )}
        <p className="text-sm leading-relaxed text-muted-foreground">{w.lede}</p>
        <p className="text-sm text-foreground" data-beyond-optional="">
          {w.optional}
        </p>
      </div>
      <p className="text-sm font-semibold text-notice">{w.kept}</p>
      {BEYOND_KEYS.map((k) => (
        <div key={k} className={PANEL} data-beyond-prompt={k}>
          <label htmlFor={`${idPrefix}-${k}`} className="font-medium text-foreground">
            {prompts[k]}
          </label>
          <GrowingText
            id={`${idPrefix}-${k}`}
            label={prompts[k]}
            placeholder={w.placeholder}
            value={value[k]}
            onValue={(v) => onChange({ ...value, [k]: v })}
            max={BEYOND_MAX}
            minRows={3}
            mic
          />
        </div>
      ))}
    </section>
  );
}
