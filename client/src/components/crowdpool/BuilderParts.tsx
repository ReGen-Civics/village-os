/**
 * The builder's role and parts steps (lane MEMBER, split out of Builder.tsx with no change in behaviour): the role in
 * tens of a percent and years (R5, R8, R20; research REC-06, REC-14), cash and goods under the member who brings them
 * (research REC-11, REC-17, REC-23), and the field helpers they share.
 */
import { createContext, useContext, useEffect, useId, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { APPRAISED_KINDS, isCountedKind, partValue, rolePeriodValueMinor, type AppraisedKind, type CashPart, type GoodsPart, type RolePart } from "@shared/crowdpool";
import CommitmentSlider from "@/components/roleCard/CommitmentSlider";
import { useNumber } from "@/components/form/LimitSigns";
import MicInput from "@/components/form/MicInput";
import { trimWords } from "@/components/form/trimWords";
import ValueCallout from "@/components/roleCard/ValueCallout";
import { BTN_NOTICE, BTN_SECONDARY, CARD, FIELD, H2, HINT, LABEL, NOTE, TICK, TILE } from "@/components/journey/look";
import type { CampaignRead, CrowdpoolRole, OfferDraft } from "./api";
import { minorFromTyped, moneyMinor, moneyNeeded, moneyRate, typedFromMinor } from "./format";
import { limitState, overBy } from "@shared/applyLimits";
import { OFFER_WORDS_MAX } from "@shared/crowdpoolRoutes";
import { MAKER_REF, addPart, newCashPart, newGoodsPart, newRolePart, removePart, roleByFigure, switchRole, updatePart } from "./offerDraft";
import { partKindWord, perWord } from "./words";
import type { BuilderProps } from "./Builder";

function BroughtBy({ part, draft, onChange }: { part: CashPart | GoodsPart; draft: OfferDraft; onChange: (d: OfferDraft) => void }) {
  const { t } = useLingui();
  const ids = useId();
  if (draft.holders.length < 2) return null;
  const name = (ref: string) => (ref === MAKER_REF ? t({ message: "You", context: "crowdpool offer: the maker, in a household's list" }) : draft.holderLabels[ref] || ref);
  return (
    <div className="grid gap-1" data-brought-by="">
      <label htmlFor={`${ids}-by`} className={LABEL}>{t({ message: "Brought by", context: "crowdpool builder: which member brings a part" })}</label>
      <select
        id={`${ids}-by`}
        className={FIELD}
        value={part.holderRef ?? ""}
        onChange={(e) => onChange(updatePart(draft, part.id, (p) => ({ ...(p as CashPart | GoodsPart), holderRef: e.target.value || null })))}
      >
        <option value="">{t({ message: "All of us together", context: "crowdpool builder: a part the household brings as a whole" })}</option>
        {draft.holders.map((h) => (
          <option key={h.ref} value={h.ref}>
            {name(h.ref)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The facts each refusal's sentence may name, formatted for the reader. */
function yearsOptions(max: number): number[] {
  const top = Math.max(1, Math.floor(max));
  return Array.from({ length: top }, (_, i) => i + 1);
}

/**
 * Walk 3 W14: the money fields whose text does not read as a number yet, marked by id. The builder holds Send while
 * any is marked; a field that goes away (its part removed) unmarks itself.
 */
export const UnreadableAmounts = createContext<(id: string, unreadable: boolean) => void>(() => undefined);

/** A money field in whole units that keeps what the person typed while they type it. */
function MoneyField({ id, minor, currency, onChange, label, hintId }: { id: string; minor: number; currency: string; onChange: (minor: number) => void; label: string; hintId?: string }) {
  const { t } = useLingui();
  const mark = useContext(UnreadableAmounts);
  const [text, setText] = useState(minor > 0 ? typedFromMinor(minor, currency) : "");
  const [bad, setBad] = useState(false);
  useEffect(() => () => mark(id, false), [id, mark]);
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className={LABEL}>
        {label} <span className="font-normal text-muted-foreground">({currency})</span>
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        className={`${FIELD} aria-invalid:border-destructive`}
        value={text}
        aria-invalid={bad ? true : undefined}
        aria-describedby={[bad ? `${id}-unreadable` : null, hintId ?? null].filter(Boolean).join(" ") || undefined}
        onChange={(e) => {
          setText(e.target.value);
          const m = e.target.value.trim() === "" ? 0 : minorFromTyped(e.target.value, currency);
          setBad(m === null);
          mark(id, m === null);
          // W14: words in the field count as nothing, never as the number they began with.
          onChange(m ?? 0);
        }}
      />
      {bad && (
        <p id={`${id}-unreadable`} className="text-sm font-medium text-foreground" data-amount-unreadable="">
          {t({ message: "Write a number, like 18000.", context: "crowdpool builder: a money field that does not read as a number, walk W14" })}
        </p>
      )}
    </div>
  );
}

/**
 * How many of a thing: it keeps what the person typed while they type it, so the field can be emptied and written again,
 * and it selects itself on focus. It used to hold a number alone, so typing after its first "1" made 11 (live test, 17 Dec
 * 2026). Left empty or at nothing, it goes back to the last number that counted.
 */
function QuantityField({ id, quantity, onChange, label }: { id: string; quantity: number; onChange: (n: number) => void; label: string }) {
  const [text, setText] = useState(String(quantity));
  return (
    <div className="grid content-start gap-1">
      <label htmlFor={id} className={LABEL}>{label}</label>
      <input
        id={id}
        type="number"
        min={1}
        step={1}
        inputMode="numeric"
        className={FIELD}
        value={text}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(n) && n > 0) onChange(n);
        }}
        onBlur={() => setText(String(quantity))}
      />
    </div>
  );
}

// ── 3. The role (R5, R8, R20; research REC-06, REC-14) ───────────────────────

function RoleBlock({ part, read, roles, draft, onChange, seasons }: { part: RolePart; read: CampaignRead; roles: CrowdpoolRole[]; draft: OfferDraft; onChange: (d: OfferDraft) => void; seasons: NonNullable<BuilderProps["seasons"]> }) {
  const { t, i18n } = useLingui();
  const ids = useId();
  const s = read.settings;
  const cur = s.currency;
  const value = partValue(part, s, read.table);
  const period = rolePeriodValueMinor(part, cur);
  const role = roles.find((r) => r.roleId === part.roleId) ?? null;
  const hidden = role?.bandHidden === true;
  // R55: its card lists no pay in this campaign's currency, so the person proposes what it is worth.
  const byFigure = roleByFigure(part, s, hidden ? [part.roleId] : []);
  const y = part.years;
  const years = t({ message: `${plural(y, { one: "# year", other: "# years" })}`, context: "crowdpool builder: a number of years" });
  const set = (change: Partial<RolePart>) => onChange(updatePart(draft, part.id, (p) => ({ ...(p as RolePart), ...change })));
  const holderName = (ref: string) => (ref === MAKER_REF ? t({ message: "You", context: "crowdpool offer: the maker, in a household's list" }) : draft.holderLabels[ref] || ref);
  // Walk 3 W12: a role part starts with no role chosen; the rest of the block waits for the choice.
  const chosen = part.roleId !== "";
  return (
    <div className={`${TILE} grid gap-4`} data-role-block={part.id} data-role-chosen={chosen ? "yes" : "no"}>
      <div className="grid gap-1">
        <label htmlFor={`${ids}-role`} className={LABEL}>{t({ message: "Role", context: "crowdpool builder: the role picker" })}</label>
        <select
          id={`${ids}-role`}
          className={FIELD}
          value={part.roleId}
          data-role-pick=""
          onChange={(e) => {
            const next = roles.find((r) => r.roleId === e.target.value);
            if (next) onChange(updatePart(draft, part.id, () => switchRole(part, next)));
          }}
        >
          {!chosen && (
            <option value="" disabled>
              {t({ message: "Choose a role", context: "crowdpool builder: add the first role" })}
            </option>
          )}
          {roles.map((r) => (
            <option key={r.roleId} value={r.roleId}>
              {r.comingSoon ? t({ message: `${r.name} (opening soon)`, context: "crowdpool builder: a coming-soon role in the picker" }) : r.name}
            </option>
          ))}
        </select>
        {role?.aim && <p className={HINT}>{role.aim}</p>}
      </div>

      {chosen && (
      <>

      {draft.holders.length > 1 && (
        <div className="grid gap-1">
          <label htmlFor={`${ids}-holder`} className={LABEL}>{t({ message: "Who holds it", context: "crowdpool builder: the role's holder" })}</label>
          <select id={`${ids}-holder`} className={FIELD} value={part.holderRef} onChange={(e) => set({ holderRef: e.target.value })}>
            {draft.holders.map((h) => (
              <option key={h.ref} value={h.ref}>
                {holderName(h.ref)}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Commitment in tens of a percent, never hours (research section 0, correction 3; StepTerms.tsx). */}
      {part.commitmentMin !== null && part.commitmentMin >= 100 ? (
        <p className={NOTE} data-role-whole="">{t({ message: "This role is taken whole, at 100% of your time and attention.", context: "crowdpool builder: a role offered whole" })}</p>
      ) : (
        <CommitmentSlider
          idPrefix={ids}
          min={part.commitmentMin ?? 10}
          value={part.commitmentPct}
          onChange={(pct) => set({ commitmentPct: pct })}
          amounts={!hidden && value.valueMinor !== null ? moneyMinor(value.valueMinor, cur) : null}
        />
      )}

      <div className="grid gap-1">
        <label htmlFor={`${ids}-years`} className={LABEL}>{t({ message: "For how many years", context: "crowdpool builder: the role's years" })}</label>
        <select id={`${ids}-years`} className={FIELD} value={part.years} onChange={(e) => set({ years: Number(e.target.value) })} data-role-years="">
          {yearsOptions(s.maxYears).map((y) => (
            <option key={y} value={y}>
              {t({ message: `${plural(y, { one: "# year", other: "# years" })}`, context: "crowdpool builder: a number of years" })}
            </option>
          ))}
        </select>
        <p className={HINT}>{t({ message: `Up to ${s.maxYears} years, counted from when you confirm.`, context: "crowdpool builder: the most years, R20" })}</p>
      </div>

      {seasons.length > 0 && (
        <div className="grid gap-1" data-role-season="">
          <label htmlFor={`${ids}-season`} className={LABEL}>{t({ message: "Starting in", context: "crowdpool builder: the role's first season, research REC-06" })}</label>
          <select id={`${ids}-season`} className={FIELD} value={part.startSeasonId ?? ""} onChange={(e) => set({ startSeasonId: e.target.value || null })}>
            <option value="">{t({ message: "The first season after I confirm", context: "crowdpool builder: no first season chosen" })}</option>
            {seasons.map((se) => (
              <option key={se.id} value={se.id}>
                {se.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {byFigure && (
        <div className="grid gap-1" data-role-figure={part.statedValueMinor ?? 0}>
          <MoneyField
            key={part.roleId}
            id={`${ids}-figure`}
            minor={part.statedValueMinor ?? 0}
            currency={cur}
            onChange={(m) => set({ statedValueMinor: m })}
            label={t({ message: `What you think this role is worth, at ${part.commitmentPct}% for ${years}`, context: "crowdpool builder: the figure a person proposes for a role with no listed pay, R55" })}
            hintId={`${ids}-figure-hint`}
          />
          <p id={`${ids}-figure-hint`} className={HINT}>
            {t({ message: `This role lists no pay in ${cur} yet, so you propose its value for the whole time you offer. A steward agrees the value with you. Until then your figure counts.`, context: "crowdpool builder: why a role asks the person for a figure, R55" })}
          </p>
        </div>
      )}

      {/* With no figure yet the field above says what to do, and a value past the cap is said with the total. */}
      {(hidden || value.valueMinor !== null) && (
      <div className="grid gap-1" data-role-value={hidden ? "hidden" : value.valueMinor ?? undefined}>
        <p className="font-display text-xl text-notice">
          {hidden
            ? t({ message: "The village works out this role's value from what it pays for it, and counts it toward your place.", context: "crowdpool builder: a role whose band this reader may not read" })
            : byFigure && !value.agreed
            ? t({ message: `Your figure counts ${moneyMinor(value.valueMinor ?? 0, cur)} toward your place until a steward agrees the value.`, context: "crowdpool builder: a role at the figure its person proposes, R55" })
            : t({ message: `This role is worth ${moneyMinor(value.valueMinor ?? 0, cur)} toward your place.`, context: "crowdpool builder: a role's value, research REC-14" })}
        </p>
        {!hidden && value.valueMinor !== null && period !== null && part.band && (
          <p className={HINT} data-role-method="">
            {t({
              message: `How this is worked out: the village values a role at what it pays for it. At ${part.commitmentPct}% that is ${moneyMinor(period, cur)} ${perWord(i18n, part.band.per)}, for ${plural(part.years, { one: "# year", other: "# years" })}.`,
              context: "crowdpool builder: a role's value method, research REC-14",
            })}
          </p>
        )}
      </div>
      )}
      <ValueCallout />
      </>
      )}
      <button type="button" className={`${BTN_SECONDARY} justify-self-start`} onClick={() => onChange(removePart(draft, part.id))}>
        <Trash2 className="size-4" aria-hidden="true" />
        {t({ message: "Remove this role", context: "crowdpool builder: remove a role" })}
      </button>
    </div>
  );
}

export function RoleSection({ read, roles, draft, onChange, seasons }: { read: CampaignRead; roles: CrowdpoolRole[]; draft: OfferDraft; onChange: (d: OfferDraft) => void; seasons: NonNullable<BuilderProps["seasons"]> }) {
  const { t } = useLingui();
  const ids = useId();
  const roleParts = draft.parts.filter((p): p is RolePart => p.kind === "role");
  const canAdd = roles.length > 0 && (roleParts.length === 0 || draft.seatKind !== "person");
  return (
    <section className={CARD} aria-labelledby={`${ids}-h`} data-builder-roles="">
      <h2 id={`${ids}-h`} className={H2}>{t({ message: "3. Your role", context: "crowdpool builder: step heading" })}</h2>
      <p className={`${NOTE} mt-2`}>
        {t({ message: "Every co-founder takes a role. It is how you help build the village, and what it is worth over the years you offer counts toward your place.", context: "crowdpool builder: the role-required line, research section 13" })}
      </p>
      {roles.length === 0 && <p className={`${HINT} mt-2`}>{t({ message: "The village has not listed roles for this campaign yet.", context: "crowdpool builder: no roles in the library" })}</p>}
      <div className="mt-4 grid gap-3">
        {roleParts.map((p) => (
          <RoleBlock key={p.id} part={p} read={read} roles={roles} draft={draft} onChange={onChange} seasons={seasons} />
        ))}
      </div>
      {canAdd && (
        <button type="button" className={`${BTN_NOTICE} mt-4`} onClick={() => onChange(addPart(draft, newRolePart(null, MAKER_REF, read.settings)))} data-add-role="">
          <Plus className="size-4" aria-hidden="true" />
          {roleParts.length === 0 ? t({ message: "Choose a role", context: "crowdpool builder: add the first role" }) : t({ message: "Add another role", context: "crowdpool builder: a household adds a role" })}
        </button>
      )}
    </section>
  );
}

// ── 4. Anything else (research REC-11, REC-23) ───────────────────────────────

function CashBlock({ part, read, draft, onChange }: { part: CashPart; read: CampaignRead; draft: OfferDraft; onChange: (d: OfferDraft) => void }) {
  const { t } = useLingui();
  const ids = useId();
  const s = read.settings;
  const cur = s.currency;
  const set = (change: Partial<CashPart>) => onChange(updatePart(draft, part.id, (p) => ({ ...(p as CashPart), ...change })));
  const place = draft.place;
  // The guidance beside the cash part (R2, REC-23): the share of the cash still needed one open place carries,
  // straight off the server's `publicCashPerOpenPlace`. It blocks nothing.
  const lotShare =
    place.kind === "lot"
      ? read.cash.perLot.find((l) => l.lotId === place.preferredLotIds[0]) ??
        read.cash.perLot.find((l) => l.categoryId === place.categoryId && l.minimumMinor === s.categories.find((c) => c.id === place.categoryId)?.minimumMinor) ??
        null
      : null;
  const share = place.kind === "seat" ? read.cash.perSeatMinor : lotShare ? lotShare.shareMinor : null;
  const instalments = part.instalments ?? [];
  return (
    <div className={`${TILE} grid gap-3`} data-part-block={part.id} data-part-kind="cash">
      <MoneyField id={`${ids}-amount`} minor={part.amountMinor} currency={cur} onChange={(m) => set({ amountMinor: m })} label={t({ message: "Cash", context: "crowdpool builder: the cash amount" })} />
      <BroughtBy part={part} draft={draft} onChange={onChange} />
      {share !== null && share > 0 && (
        <p className={HINT} data-cash-guidance="">
          {t({ message: `This place's share of the cash still needed is ${moneyNeeded(share, cur)}. Offers that bring at least that are more likely to be accepted.`, context: "crowdpool builder: cash guidance beside the cash part, R2 and REC-23" })}
        </p>
      )}
      <div className="grid gap-1">
        <label htmlFor={`${ids}-years`} className={LABEL}>{t({ message: "Paid within", context: "crowdpool builder: years to pay cash" })}</label>
        <select id={`${ids}-years`} className={FIELD} value={part.years} onChange={(e) => set({ years: Number(e.target.value) })}>
          {yearsOptions(s.maxYears).map((y) => (
            <option key={y} value={y}>
              {t({ message: `${plural(y, { one: "# year", other: "# years" })}`, context: "crowdpool builder: a number of years" })}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2" data-instalments="">
        <p className={LABEL}>{t({ message: "Payment dates (optional)", context: "crowdpool builder: proposed cash dates, clarify Q21" })}</p>
        <p className={HINT}>{t({ message: "Propose when you would pay. Nothing falls due before the village accepts the offers, and the dates add up to the cash above.", context: "crowdpool builder: what proposed dates mean, clarify Q21" })}</p>
        {instalments.map((i, n) => (
          // On a phone the date takes its own line: three across could not shrink, so the amount had 60 px and the section ran
          // past the screen's edge (walk of the live QA fixes, 24 Dec 2026).
          <div key={n} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" data-instalment={n}>
            <div className="col-span-2 grid min-w-0 gap-1 sm:col-span-1">
              <label htmlFor={`${ids}-due-${n}`} className={LABEL}>{t({ message: "Date", context: "crowdpool builder: an instalment's date" })}</label>
              <input id={`${ids}-due-${n}`} type="date" className={FIELD} value={i.dueOn} onChange={(e) => set({ instalments: instalments.map((x, k) => (k === n ? { ...x, dueOn: e.target.value } : x)) })} />
            </div>
            <MoneyField id={`${ids}-amt-${n}`} minor={i.amountMinor} currency={cur} onChange={(m) => set({ instalments: instalments.map((x, k) => (k === n ? { ...x, amountMinor: m } : x)) })} label={t({ message: "Amount", context: "crowdpool builder: an instalment's amount" })} />
            <button type="button" className={BTN_SECONDARY} onClick={() => { const rest = instalments.filter((_, k) => k !== n); set({ instalments: rest.length ? rest : undefined }); }} aria-label={t({ message: "Remove this date", context: "crowdpool builder: remove an instalment" })}>
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ))}
        <button type="button" className={`${BTN_SECONDARY} justify-self-start`} onClick={() => set({ instalments: [...instalments, { dueOn: "", amountMinor: 0 }] })}>
          <Plus className="size-4" aria-hidden="true" />
          {t({ message: "Add a payment date", context: "crowdpool builder: add an instalment" })}
        </button>
      </div>
      <button type="button" className={`${BTN_SECONDARY} justify-self-start`} onClick={() => onChange(removePart(draft, part.id))}>
        <Trash2 className="size-4" aria-hidden="true" />
        {t({ message: "Remove cash", context: "crowdpool builder: remove the cash part" })}
      </button>
    </div>
  );
}

/**
 * What a person writes about a part (live test L3). The house rule for a limit is "shown and never cut"
 * (components/form/LimitSigns.tsx): no maxLength, because that cuts a paste in silence and dictated words pass it. Every
 * word stays, the count shows near the limit, the trim shows past it, Send waits (`wordsTooLong`), and the server
 * refuses a longer one in place of cutting it.
 */
function WordsField({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  const { i18n } = useLingui();
  const n = useNumber();
  const state = limitState(value.length, OFFER_WORDS_MAX);
  const over = state === "over";
  return (
    <>
      <MicInput id={id} className={`${FIELD}${over ? " border-destructive" : ""}`} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-invalid={over || undefined} aria-describedby={state === "room" ? undefined : `${id}-count`} />
      {state !== "room" && (
        <p id={`${id}-count`} className={over ? "text-sm font-medium text-foreground" : HINT} data-words-count={state}>
          <span className="block tabular-nums">{`${n(value.length)} / ${n(OFFER_WORDS_MAX)}`}</span>
          {over && <span className="block">{trimWords(overBy(value, OFFER_WORDS_MAX), i18n)}</span>}
        </p>
      )}
    </>
  );
}

function GoodsBlock({ part, read, draft, onChange }: { part: GoodsPart; read: CampaignRead; draft: OfferDraft; onChange: (d: OfferDraft) => void }) {
  const { t, i18n } = useLingui();
  const ids = useId();
  const s = read.settings;
  const cur = s.currency;
  const set = (change: Partial<GoodsPart>) => onChange(updatePart(draft, part.id, (p) => ({ ...(p as GoodsPart), ...change })));
  const guide = read.table.guides[part.kind as AppraisedKind] ?? null;
  // What a person knows and who they know is shared, never lent or counted (contract `SHARED_KINDS`): one field asks it.
  const counted = isCountedKind(part.kind);
  return (
    <div className={`${TILE} grid gap-3`} data-part-block={part.id} data-part-kind={part.kind}>
      <p className="font-semibold text-foreground">{partKindWord(i18n, part.kind)}</p>
      <BroughtBy part={part} draft={draft} onChange={onChange} />
      {counted && (
      <fieldset className="flex flex-wrap gap-4">
        <legend className="sr-only">{t({ message: "Give or lend", context: "crowdpool builder: goods mode, for screen readers" })}</legend>
        {(["give", "lend"] as const).map((m) => (
          <label key={m} className="inline-flex min-h-11 cursor-pointer items-center gap-2">
            <input type="radio" name={`${ids}-mode`} value={m} className={TICK} checked={part.mode === m} onChange={() => set({ mode: m })} aria-labelledby={`${ids}-mode-${m}`} />
            <span id={`${ids}-mode-${m}`} className="text-foreground">{m === "give" ? t({ message: "Give it to the village", context: "crowdpool builder: goods given" }) : t({ message: "Lend it for a time", context: "crowdpool builder: goods lent" })}</span>
          </label>
        ))}
      </fieldset>
      )}
      {counted ? (
      <div className="grid gap-2 sm:grid-cols-[minmax(6rem,1fr)_2fr]">
        <QuantityField id={`${ids}-qty`} quantity={part.quantity} onChange={(quantity) => set({ quantity })} label={t({ message: "How many", context: "crowdpool builder: goods quantity" })} />
        <div className="grid gap-1">
          <label htmlFor={`${ids}-unit`} className={LABEL}>{t({ message: "Of what", context: "crowdpool builder: goods unit" })}</label>
          <WordsField id={`${ids}-unit`} value={part.unit} onChange={(unit) => set({ unit })} placeholder={t({ message: "small tractors, seedlings", context: "crowdpool builder: goods unit examples" })} />
        </div>
      </div>
      ) : (
        <div className="grid gap-1" data-part-shared="">
          <label htmlFor={`${ids}-unit`} className={LABEL}>
            {part.kind === "knowledge"
              ? t({ message: "What you know", context: "crowdpool builder: the know-how a person brings" })
              : t({ message: "Who you can connect the village with", context: "crowdpool builder: the connections a person brings" })}
          </label>
          <WordsField
            id={`${ids}-unit`}
            value={part.unit}
            onChange={(unit) => set({ unit, quantity: 1, mode: "give" })}
            placeholder={part.kind === "knowledge"
              ? t({ message: "permaculture design, building with bamboo", context: "crowdpool builder: know-how examples" })
              : t({ message: "a land lawyer, a seed bank", context: "crowdpool builder: connection examples" })}
          />
        </div>
      )}
      <MoneyField id={`${ids}-value`} minor={part.statedValueMinor} currency={cur} onChange={(m) => set({ statedValueMinor: m })} label={t({ message: "What you think it is worth", context: "crowdpool builder: stated value" })} />
      <p className={HINT}>
        {t({ message: "A steward agrees the value with you. Until then your figure counts.", context: "crowdpool builder: stated values are agreed later" })}
        {guide && ` ${t({ message: `The village's guide: ${moneyRate(guide.valuePerUnitMinor, cur)} per ${guide.unit}.`, context: "crowdpool builder: the village's per-unit guide" })}`}
      </p>
      <div className="grid gap-1">
        <label htmlFor={`${ids}-years`} className={LABEL}>{t({ message: "Delivered within", context: "crowdpool builder: years to deliver" })}</label>
        <select id={`${ids}-years`} className={FIELD} value={part.years} onChange={(e) => set({ years: Number(e.target.value) })}>
          {yearsOptions(s.maxYears).map((y) => (
            <option key={y} value={y}>
              {t({ message: `${plural(y, { one: "# year", other: "# years" })}`, context: "crowdpool builder: a number of years" })}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        className={`${BTN_SECONDARY} justify-self-start`}
        onClick={() => onChange(removePart(draft, part.id))}
        aria-label={t({ message: `Remove: ${partKindWord(i18n, part.kind)}`, context: "crowdpool builder: remove a part, for screen readers, which heard the same word on every part" })}
      >
        <Trash2 className="size-4" aria-hidden="true" />
        {t({ message: "Remove", context: "crowdpool builder: remove a part" })}
      </button>
    </div>
  );
}

export function PartsSection({ read, draft, onChange }: { read: CampaignRead; draft: OfferDraft; onChange: (d: OfferDraft) => void }) {
  const { t, i18n } = useLingui();
  const ids = useId();
  const others = draft.parts.filter((p) => p.kind !== "role");
  const hasCash = others.some((p) => p.kind === "cash");
  return (
    <section className={CARD} aria-labelledby={`${ids}-h`} data-builder-parts="">
      <h2 id={`${ids}-h`} className={H2}>{t({ message: "4. Anything else you bring", context: "crowdpool builder: step heading" })}</h2>
      <div className="mt-4 grid gap-3">
        {others.map((p) => (p.kind === "cash" ? <CashBlock key={p.id} part={p} read={read} draft={draft} onChange={onChange} /> : <GoodsBlock key={p.id} part={p as GoodsPart} read={read} draft={draft} onChange={onChange} />))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2" data-add-parts="">
        {!hasCash && (
          <button type="button" className={BTN_NOTICE} onClick={() => onChange(addPart(draft, newCashPart()))} data-add-part="cash">
            <Plus className="size-4" aria-hidden="true" />
            {partKindWord(i18n, "cash")}
          </button>
        )}
        {APPRAISED_KINDS.map((k) => (
          <button key={k} type="button" className={BTN_NOTICE} onClick={() => onChange(addPart(draft, newGoodsPart(k)))} data-add-part={k}>
            <Plus className="size-4" aria-hidden="true" />
            {partKindWord(i18n, k)}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Which cash refusal the investor door says: cash alone, or cash with other help and no role (K7, R40). */
