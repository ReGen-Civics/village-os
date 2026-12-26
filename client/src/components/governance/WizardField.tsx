/**
 * ONE FIELD RENDERER FOR THE WHOLE WIZARD.
 *
 * Hypha's StepPayout serves payout, assignment, archetype and badge flavours
 * from one component by reading `fields.X` (harvest section 1). This is that,
 * generalized: every step of every proposal type renders through the switch
 * below, so a new proposal type adds entries to a config and no JSX anywhere.
 *
 * The field kinds, and why each exists:
 *
 *   text / textarea   ordinary words, with a live character count where a
 *                     length limit exists, because discovering a limit by
 *                     being truncated is a bad way to discover it.
 *   percent           a slider AND a number box. The slider is for choosing,
 *                     the box is for meaning 40 exactly. Sliders alone are
 *                     unusable with a keyboard at fine grain and unreadable
 *                     to anyone who needs the number.
 *   number / date     native inputs, because the platform's audience is on
 *                     phones and the native pickers are better than ours.
 *   choice            a select over declared options.
 *   pick              a select over a REMOTE list, or a search for members.
 *   changeSet         the mechanics dial editor, the one field with real
 *                     machinery behind it.
 *   seatSettings      a seat's terms, group by group from presets
 *                     (SeatSettingsEditor), judged by parseSeatSettings.
 *   seatPicks         one to five seats from the org chart, as a list
 *                     (SeatPicksField), for an application over several seats.
 *
 * ACCESSIBILITY. Every control has a real <label> tied by id, every problem is
 * announced through aria-describedby and role="alert", every target clears
 * 44px, and focus is always visible. A field in error is marked with
 * aria-invalid as well as colour.
 */
import BeyondTheRoleFields from "@/components/beyond/BeyondTheRoleFields";
import { beyondOf } from "@shared/beyondTheRole";
import { useEffect, useId, useState } from "react";
import { Plus, X } from "lucide-react";
import InfoTip from "@/components/InfoTip";
import type { FieldSpec } from "./wizardConfig";
import { isSearchSource, loadPickOptions, memberName, searchMembers, type PickOption } from "./pickSources";
import { SeatTermForRole, type SeatTermLook } from "@/components/power/SeatTermField";
import SeatSettingsEditor from "./SeatSettingsEditor";
import SeatPicksField from "./SeatPicksField";
import AboutYouField from "./AboutYouField";
import GoalsField from "./GoalsField";
import SeasonGoalField from "./SeasonGoalField";
import TermsOnOfferField from "./TermsOnOfferField";
import { AimAssist } from "./SeraDraftFields";
import { useVillagePresets } from "@/lib/seatPresetsRead";
import { Trans, useLingui } from "@lingui/react/macro";
import { useWizardWords } from "@/components/governance/wizardWords";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";

export interface MechanicsVariableLite {
  key: string;
  category: string;
  label: string;
  description: string;
  unit: string | null;
  min: number | null;
  max: number | null;
  choices: Array<{ value: string; label: string }> | null;
  value: string;
  ring: "open" | "founder";
  /** The server held the value back because it can carry a key. */
  withheld?: boolean;
}

const inputClass =
  "w-full min-h-[44px] rounded-lg border border-border px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive";

/** The wizard's look for a seat's end date: the same inputs as every other field. */
const TERM_LOOK: SeatTermLook = {
  label: "block text-sm font-semibold text-foreground",
  input: `mt-1 ${inputClass}`,
  line: "text-xs text-muted-foreground leading-relaxed",
  caution: "text-sm font-medium text-notice leading-relaxed",
  refusal: "text-sm font-medium text-destructive",
};

export default function WizardField({
  field,
  value,
  problem,
  onChange,
  /** The open dials, loaded once by the wizard and passed down. */
  dials,
  /** Every answer so far, for a field whose meaning depends on another one. */
  answers,
  /** Sets another answer: the drafts from Sera keep their marks under their own key (seraDraftAnswers.ts). */
  setAnswer,
  /** The day the picked person's place ends, when they sit in the picked role already (SeatAgainCard.tsx). */
  sitsUntil,
}: {
  field: FieldSpec;
  value: unknown;
  problem?: string;
  onChange: (next: unknown) => void;
  dials?: MechanicsVariableLite[];
  answers?: Record<string, unknown>;
  setAnswer?: (key: string, value: unknown) => void;
  sitsUntil?: string | null;
}) {
  const ww = useWizardWords();
  const { t } = useLingui();
  const id = useId();
  // The village's own presets, offered after the platform's (PR3). Asked only
  // by a terms field, and a reader without terms.read is answered an empty list.
  const villagePresets = useVillagePresets(field.kind === "seatSettings");
  const errorId = `${id}-problem`;
  const helpId = `${id}-help`;
  const describedBy = [problem ? errorId : null, field.help ? helpId : null].filter(Boolean).join(" ") || undefined;

  const fieldLabel = ww(field.label);
  const label = (
    <label htmlFor={id} className="block text-sm font-semibold text-foreground">
      {field.tip ? <InfoTip tip={ww(field.tip)}>{ww(field.label)}</InfoTip> : ww(field.label)}
      {field.required && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
      {field.required && <span className="sr-only"> <Trans context="WizardField, span">(required)</Trans></span>}
    </label>
  );

  const footer = (
    <>
      {field.help && (
        <p id={helpId} className="mt-1 text-xs text-muted-foreground leading-relaxed">
          {ww(field.help)}
        </p>
      )}
      {problem && (
        <p id={errorId} role="alert" className="mt-1 text-sm font-medium text-destructive">
          {problem}
        </p>
      )}
    </>
  );

  const common = {
    id,
    "aria-invalid": !!problem,
    "aria-describedby": describedBy,
    className: inputClass,
  } as const;

  switch (field.kind) {
    case "textarea": {
      const text = String(value ?? "");
      return (
        <div>
          {label}
          <GrowingTextField
            {...common}
            rows={field.rows ?? 4}
            maxLength={field.maxLength}
            placeholder={ww(field.placeholder)}
            value={text}
            onChange={(e) => onChange(e.target.value)}
          />
          {field.maxLength && (
            <p className="mt-1 text-right text-xs tabular-nums text-muted-foreground">
              <Trans context="WizardField, p">{text.length} of {field.maxLength}</Trans>
            </p>
          )}
          {footer}
        </div>
      );
    }

    case "percent": {
      const n = Number(value ?? 0);
      const safe = Number.isFinite(n) ? n : 0;
      return (
        <div>
          {label}
          <div className="mt-1 flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={safe}
              aria-labelledby={undefined}
              aria-label={t({ message: `${fieldLabel}, percent`, context: "proposal wizard, the slider of a percent field, with the field's name" })}
              onChange={(e) => onChange(Number(e.target.value))}
              className="h-11 flex-1 accent-notice focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span className="flex items-center gap-1">
              <input
                {...common}
                type="number"
                min={0}
                max={100}
                value={safe}
                onChange={(e) => onChange(Number(e.target.value))}
                className={`${inputClass} w-20 text-right tabular-nums`}
              />
              <span className="text-sm text-muted-foreground">%</span>
            </span>
          </div>
          {footer}
        </div>
      );
    }

    case "number":
      return (
        <div>
          {label}
          <input
            {...common}
            type="number"
            min={field.min}
            max={field.max}
            value={value === undefined || value === null ? "" : String(value)}
            placeholder={ww(field.placeholder)}
            onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
          />
          {footer}
        </div>
      );

    case "date":
      return (
        <div>
          {label}
          <input {...common} type="date" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
          {footer}
        </div>
      );

    case "seatTerm":
      return (
        <div>
          <SeatTermForRole
            roleId={field.roleKey ? String(answers?.[field.roleKey] ?? "") : ""}
            sitsUntil={sitsUntil}
            value={String(value ?? "")}
            onChange={onChange}
            inputId={id}
            labelNode={label}
            describedBy={describedBy}
            look={TERM_LOOK}
            byVote
          />
          {footer}
        </div>
      );

    case "seatSettings":
      // No single control to label: the editor is many, each labelled itself.
      return (
        <div>
          <p className="block text-sm font-semibold text-foreground">{ww(field.label)}</p>
          {field.help && (
            <p id={helpId} className="mt-1 text-xs text-muted-foreground leading-relaxed">
              {ww(field.help)}
            </p>
          )}
          <div className="mt-3">
            <SeatSettingsEditor
              value={value}
              onChange={onChange}
              prefillWholeId={field.prefillWhole}
              villagePresets={villagePresets}
            />
          </div>
          {problem && (
            <p id={errorId} role="alert" className="mt-2 text-sm font-medium text-destructive">
              {problem}
            </p>
          )}
        </div>
      );

    case "choice":
      return (
        <div>
          {label}
          <select {...common} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
            {(field.options ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {ww(o.label)}
              </option>
            ))}
          </select>
          {footer}
        </div>
      );

    case "pick":
      return (
        <PickField
          field={field}
          value={value}
          onChange={onChange}
          labelNode={label}
          footerNode={footer}
          inputId={id}
          describedBy={describedBy}
          invalid={!!problem}
        />
      );

    case "seatPicks":
      return (
        <SeatPicksField field={field} value={value} onChange={onChange} describedBy={describedBy} invalid={!!problem} footerNode={footer} />
      );

    case "seasonGoal":
      return <SeasonGoalField field={field} value={value} onChange={onChange} problem={problem} />;

    case "aboutYou":
      return <AboutYouField field={field} value={value} onChange={onChange} answers={answers ?? {}} problem={problem} setAnswer={setAnswer} />;

    case "beyondTheRole":
      // The step's own label titles it, so the section names itself for a screen reader only.
      return <BeyondTheRoleFields value={beyondOf(value)} onChange={onChange} idPrefix="door-beyond" hideTitle />;

    case "goalsList":
      return <GoalsField field={field} value={value} onChange={onChange} answers={answers ?? {}} problem={problem} />;

    case "termsOnOffer":
      return <TermsOnOfferField field={field} value={value} onChange={onChange} answers={answers ?? {}} problem={problem} />;

    case "changeSet":
      return (
        <div>
          {label}
          <ChangeSetField
            value={Array.isArray(value) ? (value as Array<{ key: string; to: string }>) : []}
            dials={dials ?? []}
            onChange={onChange}
          />
          {footer}
        </div>
      );

    case "text":
    default: {
      const text = String(value ?? "");
      return (
        <div>
          {label}
          <MicInput
            {...common}
            type="text"
            maxLength={field.maxLength}
            placeholder={ww(field.placeholder)}
            value={text}
            onChange={(e) => onChange(e.target.value)}
          />
          {field.key === "aim" && <AimAssist value={text} answers={answers ?? {}} onChange={onChange} setAnswer={setAnswer} />}
          {footer}
        </div>
      );
    }
  }
}

/** A select over a remote list, or a search where listing everyone is wrong. */
function PickField({
  field,
  value,
  onChange,
  labelNode,
  footerNode,
  inputId,
  describedBy,
  invalid,
}: {
  field: FieldSpec;
  value: unknown;
  onChange: (next: unknown) => void;
  labelNode: React.ReactNode;
  footerNode: React.ReactNode;
  inputId: string;
  describedBy?: string;
  invalid: boolean;
}) {
  const { t } = useLingui();
  const [options, setOptions] = useState<PickOption[] | null>(null);
  const [query, setQuery] = useState("");
  const searched = field.source ? isSearchSource(field.source) : false;

  useEffect(() => {
    if (!field.source || searched) {
      setOptions([]);
      return;
    }
    let alive = true;
    loadPickOptions(field.source).then((o) => {
      if (alive) setOptions(o);
    });
    return () => {
      alive = false;
    };
  }, [field.source, searched]);

  useEffect(() => {
    if (!searched) return;
    let alive = true;
    const t = setTimeout(() => {
      searchMembers(query).then((o) => {
        if (alive) setOptions(o);
      });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query, searched]);

  if (searched) {
    // Whoever is picked stays in sight when the search has moved on, or was never typed into (a form opened with them picked).
    const picked = (options ?? []).some((o) => o.value === String(value ?? "")) ? undefined : memberName(value);
    return (
      <div>
        {labelNode}
        {picked && (
          <p className="mt-1 flex min-h-[44px] items-center rounded-lg border border-notice bg-notice/10 px-3 text-sm font-semibold text-foreground" data-picked="">
            {picked}
          </p>
        )}
        <MicInput
          id={inputId}
          type="search"
          value={query}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          placeholder={t({ message: "Type two letters of a name", context: "WizardField, placeholder" })}
          onChange={(e) => setQuery(e.target.value)}
          className={inputClass}
        />
        {(options ?? []).length > 0 && (
          <ul className="mt-1 space-y-1">
            {(options ?? []).map((o) => (
              <li key={o.value}>
                <button
                  type="button"
                  onClick={() => onChange(o.value)}
                  aria-pressed={String(value ?? "") === o.value}
                  className={`flex min-h-[44px] w-full items-center justify-between rounded-lg border px-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    String(value ?? "") === o.value
                      ? "border-notice bg-notice/10 font-semibold text-foreground"
                      : "border-border text-foreground hover:bg-muted"
                  }`}
                >
                  <span>{o.label}</span>
                  {o.hint && <span className="text-xs text-muted-foreground">{o.hint}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {footerNode}
      </div>
    );
  }

  const empty = options !== null && options.length === 0;
  return (
    <div>
      {labelNode}
      <select
        id={inputId}
        value={String(value ?? "")}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        disabled={options === null || empty}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass}
      >
        <option value="">{options === null ? t({ message: "Loading", context: "proposal wizard, the empty choice of a list that is still loading" }) : empty ? t({ message: "Nothing to pick yet", context: "proposal wizard, the empty choice of a list with nothing in it" }) : t({ message: "Choose one", context: "proposal wizard, the empty choice of a list" })}</option>
        {(options ?? []).map((o) => (
          <option key={o.value} value={o.value}>
            {o.hint ? `${o.label} (${o.hint})` : o.label}
          </option>
        ))}
      </select>
      {empty && (
        <p className="mt-1 text-xs text-muted-foreground">
          <Trans context="WizardField, p">This village has nothing here yet, so this kind of proposal has nothing to point at.
        </Trans></p>
      )}
      {footerNode}
    </div>
  );
}

/**
 * THE DIAL EDITOR: pick a rule the village governs, say what it becomes.
 *
 * Only `ring: "open"` variables appear. Founder-held dials and the
 * constitution are not proposals a member can make, and offering them here
 * would be an invitation the server would refuse.
 *
 * Each staged change shows the value it is moving FROM, because a proposal to
 * set something to 9 means nothing until you know it is 7 today.
 */
function ChangeSetField({
  value,
  dials,
  onChange,
}: {
  value: Array<{ key: string; to: string }>;
  dials: MechanicsVariableLite[];
  onChange: (next: Array<{ key: string; to: string }>) => void;
}) {
  const { t } = useLingui();
  const [adding, setAdding] = useState("");
  const open = dials.filter((d) => d.ring === "open");
  const staged = new Set(value.map((c) => c.key));
  const available = open.filter((d) => !staged.has(d.key));
  const byKey = new Map(open.map((d) => [d.key, d]));

  const add = (key: string) => {
    const dial = byKey.get(key);
    if (!dial) return;
    onChange([...value, { key, to: dial.value }]);
    setAdding("");
  };

  return (
    <div className="mt-1 space-y-3">
      {value.length > 0 && (
        <ul className="space-y-2">
          {value.map((change) => {
            const dial = byKey.get(change.key);
            const nowValue = dial?.withheld ? t({ message: "kept private", context: "proposal wizard, the value of a rule that is not shown" }) : dial?.value ?? "?";
            const unit = dial?.unit ? ` ${dial.unit}` : "";
            const minWord = dial?.min ?? t({ message: "any", context: "proposal wizard, no lower limit on a rule's value" });
            const maxWord = dial?.max ?? t({ message: "any", context: "proposal wizard, no upper limit on a rule's value" });
            return (
              <li key={change.key} className="rounded-lg border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground">{dial?.label ?? change.key}</span>
                    {dial?.description && (
                      <span className="block text-xs text-muted-foreground leading-relaxed">{dial.description}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => onChange(value.filter((c) => c.key !== change.key))}
                    aria-label={t({ message: `Take ${dial?.label ?? change.key} out of this proposal`, context: "proposal wizard, button that removes one rule change" })}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    <Trans context="WizardField, span">now <strong className="tabular-nums text-foreground">{nowValue}</strong>
                    {unit}</Trans>
                  </span>
                  <span className="text-xs text-muted-foreground" aria-hidden="true">
                    <Trans context="WizardField, span">to
                  </Trans></span>
                  {dial?.choices ? (
                    <select
                      value={change.to}
                      aria-label={t({ message: `New value for ${dial.label}`, context: "proposal wizard, the list of values for one rule change" })}
                      onChange={(e) =>
                        onChange(value.map((c) => (c.key === change.key ? { ...c, to: e.target.value } : c)))
                      }
                      className={`${inputClass} w-auto`}
                    >
                      {dial.choices.map((ch) => (
                        <option key={ch.value} value={ch.value}>
                          {ch.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={change.to}
                      aria-label={t({ message: `New value for ${dial?.label ?? change.key}`, context: "proposal wizard, the box for the new value of one rule change" })}
                      min={dial?.min ?? undefined}
                      max={dial?.max ?? undefined}
                      onChange={(e) =>
                        onChange(value.map((c) => (c.key === change.key ? { ...c, to: e.target.value } : c)))
                      }
                      className={`${inputClass} w-32 tabular-nums`}
                    />
                  )}
                  {dial && (dial.min !== null || dial.max !== null) && (
                    <span className="text-xs text-muted-foreground">
                      <Trans context="WizardField, span">allowed {minWord} to {maxWord}</Trans>
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {available.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="add-dial" className="sr-only">
            <Trans context="WizardField, label">Add a rule to this proposal
          </Trans></label>
          <select
            id="add-dial"
            value={adding}
            onChange={(e) => add(e.target.value)}
            className={`${inputClass} sm:w-auto sm:min-w-[16rem]`}
          >
            <option value="">{t({ message: "Add a rule to change", context: "proposal wizard, the empty choice of the list of rules that can be changed" })}</option>
            {available.map((d) => (
              <option key={d.key} value={d.key}>
                {d.category}: {d.label}
              </option>
            ))}
          </select>
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Trans context="WizardField, span"><Plus className="w-3 h-3" aria-hidden="true" />
            {available.length} more the village governs
          </Trans></span>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {open.length === 0
            ? t({ message: "The list of dials has not loaded, or this village governs none of them yet.", context: "proposal wizard, note when the list of rules is empty" })
            : t({ message: "Every rule the village governs is already in this proposal.", context: "proposal wizard, note when every rule is already chosen" })}
        </p>
      )}
    </div>
  );
}
