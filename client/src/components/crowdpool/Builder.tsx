/**
 * THE OFFER BUILDER (MEMBER-2 to MEMBER-7): one offer, many parts, one running total against the place's minimum
 * (research REC-13), in the order a person thinks: the place first (REC-15), who is offering, the role every
 * co-founder takes (R5, R8), anything else they bring, then one summary with Send.
 *
 * ONE RULE SET. The builder runs the contract's own `checkOffer` on every change, the same function the server runs
 * on submit, so every unmet rule shows here as a sentence with a next step before Send (REC-22), and Send stays
 * locked and names the rule. A cash-only offer opens two doors of the same size, "Add a role" and the investor route,
 * with no error colour (REC-21).
 *
 * FIGURES. Each one is a contract output: `checkOffer` (total, minimum, the gap in money), `partValue` and
 * `rolePeriodValueMinor` (a role's value and its method line), `offerValue` on a subset (subtotals), and the
 * server's `publicCashPerOpenPlace` (the cash guidance beside the cash part, REC-23). Nothing here adds two of them.
 */
import { useId, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import {
  APPRAISED_KINDS,
  PREFERRED_LOTS_MAX,
  SEAT_KINDS,
  checkOffer,
  needsValuation,
  subtotalsByHolder,
  WHOLE_OFFER,
  type HolderSubtotal,
  offerValue,
  partValue,
  rolePeriodValueMinor,
  type AppraisedKind,
  type CashPart,
  type GoodsPart,
  type OfferCheck,
  type OfferPart,
  type RefusalCode,
  type RolePart,
} from "@shared/crowdpool";
import CommitmentSlider from "@/components/roleCard/CommitmentSlider";
import MicInput from "@/components/form/MicInput";
import ValueCallout from "@/components/roleCard/ValueCallout";
import { BTN_NOTICE, BTN_SECONDARY, CARD, EYEBROW, FIELD, H2, HINT, LABEL, LINK, NOTE, QUIET, TICK, TILE } from "@/components/journey/look";
import { sendableEmail, type CampaignRead, type CrowdpoolRole, type OfferDraft, type RouteCode } from "./api";
import { CofounderLine, DOOR_FILLED, DoorPair, InvestorDoor } from "./Cofounder";
import { useShareNames } from "@/components/ContributionWord";
import { tokensNoun } from "@shared/contributionToken";
import { minorFromTyped, moneyMinor, typedFromMinor, villageDay, villageToday, zonePlace } from "./format";
import OfferSummary, { NameField } from "./OfferSummary";
import {
  MAKER_REF,
  addHolder,
  addPart,
  setHolderEmail,
  asContractOffer,
  canRankMore,
  categoryChosen,
  chooseCategory,
  choosePlaceKind,
  moveLot,
  newCashPart,
  newGoodsPart,
  newRolePart,
  rankLot,
  removeHolder,
  removePart,
  renameHolder,
  setSeatKind,
  switchRole,
  unrankLot,
  updatePart,
} from "./offerDraft";
import { lotRuleWords, partKindWord, perWord, rankWord, refusalWords, routeWordsFor, seatKindWord, type RefusalFacts } from "./words";

export type SaveState = "idle" | "saving" | "saved" | "failed";

export interface BuilderProps {
  read: CampaignRead;
  roles: CrowdpoolRole[];
  draft: OfferDraft;
  onChange: (d: OfferDraft) => void;
  saveState: SaveState;
  onRetrySave: () => void;
  onSend: () => void;
  sending: boolean;
  /** Codes the server refused the send with, worded by the same table. */
  serverRefusals: RefusalCode[];
  /** ENGINE's own answer when it is not a refusal of the offer's rules (a closed campaign, a slow-down, ...). */
  serverRoute: RouteCode | null;
  /** The field ENGINE named with that answer, when it changes the words (K16's `holders`). */
  serverField?: string | null;
  /** The village's seasons, for a role's first season (research REC-06); empty hides the choice. */
  seasons?: Array<{ id: string; name: string; startsOn: string; endsOn: string }>;
  /** Today in the village's zone, YYYY-MM-DD: seasons already over are not offered. */
  today?: string | null;
  /** The server's own checkOffer on the last saved offer: it decides when a role's band is hidden from this reader. */
  serverCheck?: OfferCheck | null;
  /** K16: asks the server again who of the people named has confirmed, and takes its answer into the draft. */
  onCheckHolders?: () => Promise<void>;
}

/** Who brings a cash or goods part in a household (research REC-17): one member, or the household together. */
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
export function refusalFacts(check: OfferCheck, read: CampaignRead, roleMin: number | null): RefusalFacts {
  const cur = read.settings.currency;
  return {
    mode: read.settings.mode,
    gap: moneyMinor(check.gapMinor, cur),
    minimum: moneyMinor(check.needValueMinor, cur),
    minCash: moneyMinor(read.settings.minCashPerPlaceMinor, cur),
    cashGap: moneyMinor(check.cashGapMinor, cur),
    maxYears: read.settings.maxYears,
    minRoleYears: read.settings.minRoleYears,
    roleMin,
  };
}

/** The refusals to show as sentences: one per code and part, the cash-only door drawn apart, and no "unknown
 * category" before a category was ever chosen (the builder asks for one instead). */
export function shownRefusals(check: OfferCheck, draft: OfferDraft) {
  const seen = new Set<string>();
  return check.refusals.filter((r) => {
    // Cash with no role is said once, in the door that offers the investor route (R40, K7).
    if (r.code === "CASH_ONLY" || r.code === "CASH_NEEDS_ROLE") return false;
    if (r.code === "NO_ROLE" && check.investorDoor) return false;
    if (r.code === "UNKNOWN_CATEGORY" && !categoryChosen(draft.place)) return false;
    const key = `${r.code}:${r.partId ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function yearsOptions(max: number): number[] {
  const top = Math.max(1, Math.floor(max));
  return Array.from({ length: top }, (_, i) => i + 1);
}

/** A money field in whole units that keeps what the person typed while they type it. */
function MoneyField({ id, minor, currency, onChange, label }: { id: string; minor: number; currency: string; onChange: (minor: number) => void; label: string }) {
  const [text, setText] = useState(minor > 0 ? typedFromMinor(minor, currency) : "");
  const [bad, setBad] = useState(false);
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className={LABEL}>
        {label} <span className="font-normal text-muted-foreground">({currency})</span>
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        className={FIELD}
        value={text}
        aria-invalid={bad || undefined}
        onChange={(e) => {
          setText(e.target.value);
          const m = e.target.value.trim() === "" ? 0 : minorFromTyped(e.target.value, currency);
          setBad(m === null);
          if (m !== null) onChange(m);
        }}
      />
    </div>
  );
}

// ── 1. The place (research REC-07, REC-15, REC-16; R27) ──────────────────────

function PlaceSection({ read, draft, onChange, check }: { read: CampaignRead; draft: OfferDraft; onChange: (d: OfferDraft) => void; check: OfferCheck }) {
  const { t, i18n } = useLingui();
  const s = read.settings;
  const cur = s.currency;
  const ids = useId();
  const place = draft.place;
  const openLots = new Set(read.cash.perLot.map((l) => l.lotId));
  const rule = lotRuleWords(i18n, read.lotRule);
  const partner = place.kind === "none";
  return (
    <section className={CARD} aria-labelledby={`${ids}-h`} data-builder-place="">
      <h2 id={`${ids}-h`} className={H2}>
        {s.mode === "lots" ? t({ message: "1. Your lot", context: "crowdpool builder: step heading" }) : t({ message: "1. Your place", context: "crowdpool builder: step heading, by places" })}
      </h2>

      {s.mode === "lots" && !partner && (
        <fieldset className="mt-4 grid gap-2" data-builder-categories="">
          <legend className={`${LABEL} mb-2`}>{t({ message: "Choose a category", context: "crowdpool builder: the first choice, research REC-15" })}</legend>
          {s.categories.map((c) => {
            const on = place.kind === "lot" && place.categoryId === c.id;
            return (
              <label key={c.id} className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${on ? "border-notice bg-muted" : "border-border"}`} data-category-option={c.id}>
                <span className="inline-flex min-w-0 flex-1 items-center gap-3">
                  <input type="radio" name={`${ids}-category`} className={TICK} checked={on} onChange={() => onChange(chooseCategory(draft, c.id))} />
                  <span className="font-medium text-foreground">{c.label}</span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-right font-display text-lg text-notice" data-category-minimum="">{t({ message: `minimum ${moneyMinor(c.minimumMinor, cur)}`, context: "crowdpool builder: a category's minimum" })}</span>
              </label>
            );
          })}
        </fieldset>
      )}

      {s.mode === "seats" && !partner && (
        <p className={`${NOTE} mt-3`} data-builder-seat="">
          {t({ message: `Your offer takes one place in the village, which asks ${moneyMinor(s.valuePerSeatMinor, cur)} of value.`, context: "crowdpool builder: the place, by places" })}
        </p>
      )}

      {place.kind === "lot" && place.categoryId !== "" && (
        <div className="mt-6 grid gap-3" data-builder-lots="">
          <p className={EYEBROW}>{t({ message: "The lots you'd like most", context: "crowdpool builder: ranked lots, heading" })}</p>
          {/* The rule comes BEFORE the picker (research REC-16): people read how lots are given out before they choose. */}
          <div className={QUIET} data-lot-rule="">
            <p className={NOTE}>{rule.rule}</p>
            <p className={`${HINT} mt-1`}>{rule.promise}</p>
          </div>
          {place.preferredLotIds.length > 0 && (
            <ol className="grid gap-2" data-ranked-lots="">
              {place.preferredLotIds.map((id, i) => {
                const lot = s.lots.find((l) => l.id === id);
                const outOfReach = check.preferredLotsOutOfReach.includes(id);
                return (
                  <li key={id} className={`${TILE} flex flex-wrap items-center justify-between gap-2`} data-ranked-lot={id}>
                    <span>
                      <span className="block text-xs font-semibold uppercase tracking-widest text-notice">{rankWord(i18n, i + 1)}</span>
                      <span className="font-medium text-foreground">{lot?.label ?? id}</span>
                      {outOfReach && <span className={`${HINT} block`}>{t({ message: "Your offer does not reach this lot's own minimum yet.", context: "crowdpool builder: a ranked lot priced above the offer" })}</span>}
                    </span>
                    <span className="flex gap-1">
                      <button type="button" className={BTN_SECONDARY} disabled={i === 0} onClick={() => onChange(moveLot(draft, id, -1))} aria-label={t({ message: `Move ${lot?.label ?? id} up`, context: "crowdpool builder: reorder a ranked lot" })}>
                        <ArrowUp className="size-4" aria-hidden="true" />
                      </button>
                      <button type="button" className={BTN_SECONDARY} disabled={i === place.preferredLotIds.length - 1} onClick={() => onChange(moveLot(draft, id, 1))} aria-label={t({ message: `Move ${lot?.label ?? id} down`, context: "crowdpool builder: reorder a ranked lot" })}>
                        <ArrowDown className="size-4" aria-hidden="true" />
                      </button>
                      <button type="button" className={BTN_SECONDARY} onClick={() => onChange(unrankLot(draft, id))} aria-label={t({ message: `Take ${lot?.label ?? id} off your list`, context: "crowdpool builder: remove a ranked lot" })}>
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          {!canRankMore(place) && (
            <p className={HINT} data-rank-full="">{t({ message: `You have ranked ${PREFERRED_LOTS_MAX} lots, the most you can. Take one off to choose another.`, context: "crowdpool builder: no more lots can be ranked" })}</p>
          )}
          <ul className="grid gap-1" data-lot-picker="">
            {s.lots
              .filter((l) => l.categoryId === place.categoryId && !place.preferredLotIds.includes(l.id))
              .map((l) => {
                const taken = !openLots.has(l.id);
                return (
                  <li key={l.id} className={`${QUIET} flex flex-wrap items-center justify-between gap-2`} data-pick-lot={l.id}>
                    <span className="font-medium text-foreground">
                      {l.label}
                      {taken && <span className={`${HINT} ml-2`}>{t({ message: "Taken", context: "crowdpool builder: a lot another offer holds" })}</span>}
                    </span>
                    <button type="button" className={BTN_NOTICE} disabled={taken || !canRankMore(place)} onClick={() => onChange(rankLot(draft, l.id))}>
                      <Plus className="size-4" aria-hidden="true" />
                      {t({ message: `Add as ${rankWord(i18n, place.preferredLotIds.length + 1).toLowerCase()}`, context: "crowdpool builder: rank a lot next" })}
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      )}

      <label className="mt-6 flex min-h-11 cursor-pointer items-center gap-3" data-partner-toggle="">
        <input type="checkbox" className={TICK} checked={partner} onChange={(e) => onChange(choosePlaceKind(draft, s, e.target.checked ? "none" : "place"))} />
        <span className={NOTE}>
          {s.mode === "lots"
            ? t({ message: "I'm a partner bringing things, and I won't take a lot.", context: "crowdpool builder: a partner taking no place, clarify Q15" })
            : t({ message: "I'm a partner bringing things, and I won't take a place.", context: "crowdpool builder: a partner taking no place, by places" })}
        </span>
      </label>
    </section>
  );
}

// ── 2. Who is offering (R1, R9) ──────────────────────────────────────────────

function WhoSection({ draft, onChange, onCheckHolders }: { draft: OfferDraft; onChange: (d: OfferDraft) => void; onCheckHolders?: () => Promise<void> }) {
  const { t, i18n } = useLingui();
  const ids = useId();
  const [newName, setNewName] = useState("");
  const [checking, setChecking] = useState(false);
  const others = draft.holders.filter((h) => h.ref !== MAKER_REF);
  // Someone has an address and has not confirmed yet: the person can ask the server again (K16).
  const waiting = others.some((h) => draft.holderVerified?.[h.ref] !== true && sendableEmail(draft.holderEmails[h.ref]) !== null);
  return (
    <section className={CARD} aria-labelledby={`${ids}-h`} data-builder-who="">
      <h2 id={`${ids}-h`} className={H2}>{t({ message: "2. Who is offering", context: "crowdpool builder: step heading" })}</h2>
      <fieldset className="mt-4 grid gap-2">
        <legend className="sr-only">{t({ message: "Who is offering", context: "crowdpool builder: who offers, for screen readers" })}</legend>
        {SEAT_KINDS.map((k) => {
          const w = seatKindWord(i18n, k);
          const on = draft.seatKind === k;
          return (
            <label key={k} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${on ? "border-notice bg-muted" : "border-border"}`} data-seat-kind={k}>
              <input type="radio" name={`${ids}-kind`} className={`${TICK} mt-0.5`} checked={on} onChange={() => onChange(setSeatKind(draft, k))} />
              <span>
                <span className="block font-medium text-foreground">{w.title}</span>
                <span className={HINT}>{w.line}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      {draft.seatKind !== "person" && (
        <div className="mt-4 grid gap-2" data-holders="">
          <p className={LABEL}>{t({ message: "The people on this offer", context: "crowdpool builder: household or organisation members" })}</p>
          <p className={HINT}>{t({ message: "Names and addresses stay between you and the stewards.", context: "crowdpool builder: member names are private" })}</p>
          {/* K16: everyone named confirms their own address, so the stewards know who is on the offer. */}
          <p className={NOTE} data-holders-confirm="">
            {t({ message: "Each person you name gets an email to confirm their address as soon as your offer saves. The stewards can shortlist your offer once everyone named on it has confirmed.", context: "crowdpool builder: every named person confirms before the stewards act, K16" })}
          </p>
          <p className={`${QUIET} text-foreground`}>{t({ message: "You", context: "crowdpool offer: the maker, in a household's list" })}</p>
          {others.map((h) => {
            const email = draft.holderEmails[h.ref] ?? "";
            const verified = draft.holderVerified?.[h.ref] === true;
            const malformed = email.trim() !== "" && sendableEmail(email) === null;
            return (
              <div key={h.ref} className={`${QUIET} grid gap-2`} data-holder={h.ref} data-holder-state={verified ? "confirmed" : sendableEmail(email) ? "waiting" : "no-address"}>
                <div className="flex items-center gap-2">
                  <MicInput className={FIELD} value={draft.holderLabels[h.ref] ?? ""} onChange={(e) => onChange(renameHolder(draft, h.ref, e.target.value))} aria-label={t({ message: "Name", context: "crowdpool builder: a member's name" })} />
                  <button type="button" className={BTN_SECONDARY} onClick={() => onChange(removeHolder(draft, h.ref))} aria-label={t({ message: "Remove this person", context: "crowdpool builder: remove a member" })}>
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </div>
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  className={FIELD}
                  value={email}
                  disabled={verified}
                  aria-invalid={malformed || undefined}
                  onChange={(e) => onChange(setHolderEmail(draft, h.ref, e.target.value))}
                  aria-label={t({ message: "Their email", context: "crowdpool builder: a member's email, K16" })}
                  data-holder-email=""
                />
                <p className={HINT}>
                  {verified
                    ? t({ message: "Confirmed their address.", context: "crowdpool builder: a member confirmed, K16" })
                    : malformed
                      ? t({ message: "That address does not look complete yet.", context: "crowdpool builder: a member's malformed email, K16" })
                      : sendableEmail(email)
                        ? t({ message: "They confirm from the email we send them.", context: "crowdpool builder: a member not yet confirmed, K16" })
                        : t({ message: "Add their email so they can confirm.", context: "crowdpool builder: a member with no email yet, K16" })}
                </p>
              </div>
            );
          })}
          {waiting && onCheckHolders && (
            <button
              type="button"
              className={`${BTN_SECONDARY} justify-self-start`}
              disabled={checking}
              onClick={() => {
                setChecking(true);
                void onCheckHolders().finally(() => setChecking(false));
              }}
              data-holders-check=""
            >
              {t({ message: "Check who has confirmed", context: "crowdpool builder: ask the server again who has confirmed, K16" })}
            </button>
          )}
          <div className="flex items-end gap-2">
            <div className="grid flex-1 gap-1">
              <label htmlFor={`${ids}-new`} className={LABEL}>{t({ message: "Add a person", context: "crowdpool builder: add a member" })}</label>
              <MicInput id={`${ids}-new`} className={FIELD} value={newName} onChange={(e) => setNewName(e.target.value)} />
            </div>
            <button
              type="button"
              className={BTN_NOTICE}
              disabled={newName.trim() === ""}
              onClick={() => {
                onChange(addHolder(draft, newName.trim()));
                setNewName("");
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              {t({ message: "Add", context: "crowdpool builder: add a member, button" })}
            </button>
          </div>
        </div>
      )}
    </section>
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
  const set = (change: Partial<RolePart>) => onChange(updatePart(draft, part.id, (p) => ({ ...(p as RolePart), ...change })));
  const holderName = (ref: string) => (ref === MAKER_REF ? t({ message: "You", context: "crowdpool offer: the maker, in a household's list" }) : draft.holderLabels[ref] || ref);
  return (
    <div className={`${TILE} grid gap-4`} data-role-block={part.id}>
      <div className="grid gap-1">
        <label htmlFor={`${ids}-role`} className={LABEL}>{t({ message: "Role", context: "crowdpool builder: the role picker" })}</label>
        <select
          id={`${ids}-role`}
          className={FIELD}
          value={part.roleId}
          onChange={(e) => {
            const next = roles.find((r) => r.roleId === e.target.value);
            if (next) onChange(updatePart(draft, part.id, () => switchRole(part, next)));
          }}
        >
          {roles.map((r) => (
            <option key={r.roleId} value={r.roleId}>
              {r.comingSoon ? t({ message: `${r.name} (opening soon)`, context: "crowdpool builder: a coming-soon role in the picker" }) : r.name}
            </option>
          ))}
        </select>
        {role?.aim && <p className={HINT}>{role.aim}</p>}
      </div>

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

      <div className="grid gap-1" data-role-value={hidden ? "hidden" : value.valueMinor === null ? "unpriced" : value.valueMinor}>
        <p className="font-display text-xl text-notice">
          {hidden
            ? t({ message: "The village works out this role's value from what it pays for it, and counts it toward your place.", context: "crowdpool builder: a role whose band this reader may not read" })
            : value.valueMinor !== null
            ? t({ message: `This role is worth ${moneyMinor(value.valueMinor, cur)} toward your place.`, context: "crowdpool builder: a role's value, research REC-14" })
            : t({ message: "A steward agrees this role's value with you, because its card lists no pay in this campaign's currency.", context: "crowdpool builder: a role nobody can price yet" })}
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
      <ValueCallout />
      <button type="button" className={`${BTN_SECONDARY} justify-self-start`} onClick={() => onChange(removePart(draft, part.id))}>
        <Trash2 className="size-4" aria-hidden="true" />
        {t({ message: "Remove this role", context: "crowdpool builder: remove a role" })}
      </button>
    </div>
  );
}

function RoleSection({ read, roles, draft, onChange, seasons }: { read: CampaignRead; roles: CrowdpoolRole[]; draft: OfferDraft; onChange: (d: OfferDraft) => void; seasons: NonNullable<BuilderProps["seasons"]> }) {
  const { t } = useLingui();
  const ids = useId();
  const roleParts = draft.parts.filter((p): p is RolePart => p.kind === "role");
  const canAdd = roles.length > 0 && (roleParts.length === 0 || draft.seatKind !== "person");
  return (
    <section className={CARD} aria-labelledby={`${ids}-h`} data-builder-roles="">
      <h2 id={`${ids}-h`} className={H2}>{t({ message: "3. Your role", context: "crowdpool builder: step heading" })}</h2>
      <p className={`${NOTE} mt-2`}>
        {t({ message: "Every co-founder takes a role. It is how you help build the village, and it counts toward your place at the role's pay for the years you offer.", context: "crowdpool builder: the role-required line, research section 13" })}
      </p>
      {roles.length === 0 && <p className={`${HINT} mt-2`}>{t({ message: "The village has not listed roles for this campaign yet.", context: "crowdpool builder: no roles in the library" })}</p>}
      <div className="mt-4 grid gap-3">
        {roleParts.map((p) => (
          <RoleBlock key={p.id} part={p} read={read} roles={roles} draft={draft} onChange={onChange} seasons={seasons} />
        ))}
      </div>
      {canAdd && (
        <button type="button" className={`${BTN_NOTICE} mt-4`} onClick={() => onChange(addPart(draft, newRolePart(roles[0], MAKER_REF, read.settings)))} data-add-role="">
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
          {t({ message: `This place's share of the cash still needed is ${moneyMinor(share, cur)}. Offers that bring at least that are more likely to be accepted.`, context: "crowdpool builder: cash guidance beside the cash part, R2 and REC-23" })}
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
          <div key={n} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2" data-instalment={n}>
            <div className="grid gap-1">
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

function GoodsBlock({ part, read, draft, onChange }: { part: GoodsPart; read: CampaignRead; draft: OfferDraft; onChange: (d: OfferDraft) => void }) {
  const { t, i18n } = useLingui();
  const ids = useId();
  const s = read.settings;
  const cur = s.currency;
  const set = (change: Partial<GoodsPart>) => onChange(updatePart(draft, part.id, (p) => ({ ...(p as GoodsPart), ...change })));
  const guide = read.table.guides[part.kind as AppraisedKind] ?? null;
  return (
    <div className={`${TILE} grid gap-3`} data-part-block={part.id} data-part-kind={part.kind}>
      <p className="font-semibold text-foreground">{partKindWord(i18n, part.kind)}</p>
      <BroughtBy part={part} draft={draft} onChange={onChange} />
      <fieldset className="flex flex-wrap gap-4">
        <legend className="sr-only">{t({ message: "Give or lend", context: "crowdpool builder: goods mode, for screen readers" })}</legend>
        {(["give", "lend"] as const).map((m) => (
          <label key={m} className="inline-flex min-h-11 cursor-pointer items-center gap-2">
            <input type="radio" name={`${ids}-mode`} className={TICK} checked={part.mode === m} onChange={() => set({ mode: m })} />
            <span className="text-foreground">{m === "give" ? t({ message: "Give it to the village", context: "crowdpool builder: goods given" }) : t({ message: "Lend it for a time", context: "crowdpool builder: goods lent" })}</span>
          </label>
        ))}
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1">
          <label htmlFor={`${ids}-qty`} className={LABEL}>{t({ message: "How many", context: "crowdpool builder: goods quantity" })}</label>
          <input id={`${ids}-qty`} type="number" min={1} step={1} inputMode="numeric" className={FIELD} value={part.quantity} onChange={(e) => set({ quantity: Number(e.target.value) })} />
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${ids}-unit`} className={LABEL}>{t({ message: "Of what", context: "crowdpool builder: goods unit" })}</label>
          <MicInput id={`${ids}-unit`} className={FIELD} value={part.unit} onChange={(e) => set({ unit: e.target.value })} placeholder={t({ message: "tools, seedlings, introductions", context: "crowdpool builder: goods unit examples" })} />
        </div>
      </div>
      <MoneyField id={`${ids}-value`} minor={part.statedValueMinor} currency={cur} onChange={(m) => set({ statedValueMinor: m })} label={t({ message: "What you think it is worth", context: "crowdpool builder: stated value" })} />
      <p className={HINT}>
        {t({ message: "A steward agrees the value with you. Until then your figure counts.", context: "crowdpool builder: stated values are agreed later" })}
        {guide && ` ${t({ message: `The village's guide: ${moneyMinor(guide.valuePerUnitMinor, cur)} per ${guide.unit}.`, context: "crowdpool builder: the village's per-unit guide" })}`}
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
      <button type="button" className={`${BTN_SECONDARY} justify-self-start`} onClick={() => onChange(removePart(draft, part.id))}>
        <Trash2 className="size-4" aria-hidden="true" />
        {t({ message: "Remove", context: "crowdpool builder: remove a part" })}
      </button>
    </div>
  );
}

function PartsSection({ read, draft, onChange }: { read: CampaignRead; draft: OfferDraft; onChange: (d: OfferDraft) => void }) {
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
export function doorCode(check: OfferCheck): "CASH_ONLY" | "CASH_NEEDS_ROLE" {
  return check.refusals.some((r) => r.code === "CASH_ONLY") ? "CASH_ONLY" : "CASH_NEEDS_ROLE";
}

// ── The running total (research REC-13, REC-17, REC-20, REC-21, REC-22) ──────

/** One member's subtotal: the stated value, and the part of it still awaiting a steward's valuation (K19). */
function MemberSubtotal({ st, cur }: { st: HolderSubtotal | undefined; cur: string }) {
  const { t } = useLingui();
  return (
    <dd className="text-right text-foreground">
      <span data-member-value="">{moneyMinor(st?.valueMinor ?? 0, cur)}</span>
      {st && st.awaitingMinor > 0 && (
        <span className={`block ${HINT}`} data-member-awaiting={st.awaitingMinor}>
          {t({ message: `${moneyMinor(st.awaitingMinor, cur)} awaiting valuation`, context: "crowdpool builder: a member's stated value awaiting a steward's valuation, K19" })}
        </span>
      )}
    </dd>
  );
}

function TotalPanel({ read, draft, check, onAddRole, hideFigures }: { read: CampaignRead; draft: OfferDraft; check: OfferCheck; onAddRole: () => void; hideFigures: boolean }) {
  const { t, i18n } = useLingui();
  const tokens = tokensNoun(useShareNames().equity);
  const s = read.settings;
  const cur = s.currency;
  const takesPlace = draft.place.kind !== "none";
  // K19 (v1.2.3): the parts still awaiting a steward's valuation are the contract's own list (`needsValuation`). Those
  // with no figure at all are left out of the total; those at the person's stated figure count for Send only.
  const awaitingIds = needsValuation(draft, s, read.table);
  const noFigure = new Set(check.unpriced.map((u) => u.partId));
  const waitingOnStewards = awaitingIds.filter((id) => noFigure.has(id)).length;
  const statedAwaiting = awaitingIds.length - waitingOnStewards;
  const sub = (parts: OfferPart[]) => offerValue({ parts }, s, read.table).valueMinor;
  // Each member's share, the contract's own (`subtotalsByHolder`, v1.2.5): the stated value, and of it what still
  // awaits a steward's valuation (K19). The person's own page may show the stated figure; public pages never do.
  const byHolder = subtotalsByHolder(draft, s, read.table);
  const roles = draft.parts.filter((p) => p.kind === "role");
  const cash = draft.parts.filter((p) => p.kind === "cash");
  const things = draft.parts.filter((p) => p.kind !== "role" && p.kind !== "cash");
  // With a hidden band, the gap's figure would give the band away: its sentence is said without one, below.
  const refusals = shownRefusals(check, draft).filter((r) => !(hideFigures && r.code === "VALUE_BELOW_MINIMUM"));
  const minLabel = s.mode === "lots" ? t({ message: "Your lot's minimum", context: "crowdpool builder: the minimum, by lots" }) : t({ message: "A place's minimum", context: "crowdpool builder: the minimum, by places" });
  return (
    <section className={CARD} aria-labelledby="cp-total-h" data-builder-total="">
      <h2 id="cp-total-h" className={H2}>{t({ message: "Your offer so far", context: "crowdpool builder: the running total's heading" })}</h2>
      {takesPlace && categoryChosen(draft.place) && (
        <p className="mt-3 flex items-baseline justify-between gap-3 text-foreground" data-total-minimum={check.needValueMinor}>
          <span>{minLabel}</span>
          <span className="font-display text-xl text-notice">{moneyMinor(check.needValueMinor, cur)}</span>
        </p>
      )}
      <dl className="mt-3 grid gap-1 text-sm">
        {roles.length > 0 && !hideFigures && (
          <div className="flex justify-between gap-3" data-subtotal="role">
            <dt className="text-muted-foreground">{t({ message: "Roles", context: "crowdpool builder: subtotal" })}</dt>
            <dd className="text-foreground">{moneyMinor(sub(roles), cur)}</dd>
          </div>
        )}
        {cash.length > 0 && (
          <div className="flex justify-between gap-3" data-subtotal="cash">
            <dt className="text-muted-foreground">{t({ message: "Cash", context: "crowdpool builder: subtotal" })}</dt>
            <dd className="text-foreground">{moneyMinor(sub(cash), cur)}</dd>
          </div>
        )}
        {things.length > 0 && (
          <div className="flex justify-between gap-3" data-subtotal="things">
            <dt className="text-muted-foreground">{t({ message: "Things, land and know-how", context: "crowdpool builder: subtotal" })}</dt>
            <dd className="text-foreground">{moneyMinor(sub(things), cur)}</dd>
          </div>
        )}
        {/* A household: what each member brings, and what all of them bring together (research REC-17). */}
        {draft.holders.length > 1 &&
          !hideFigures &&
          draft.holders.map((h) => (
            <div key={h.ref} className="flex justify-between gap-3" data-member-subtotal={h.ref}>
              <dt className="text-muted-foreground">
                {t({ message: `Brought by ${h.ref === MAKER_REF ? t({ message: "you", context: "crowdpool builder: the maker, lower case" }) : draft.holderLabels[h.ref] || h.ref}`, context: "crowdpool builder: a household member's subtotal" })}
              </dt>
              <MemberSubtotal st={byHolder[h.ref]} cur={cur} />
            </div>
          ))}
        {draft.holders.length > 1 && draft.parts.some((p) => p.kind !== "role" && !p.holderRef) && (
          <div className="flex justify-between gap-3" data-member-subtotal="together">
            <dt className="text-muted-foreground">{t({ message: "Brought by all of you together", context: "crowdpool builder: a household's shared parts subtotal" })}</dt>
            <MemberSubtotal st={byHolder[WHOLE_OFFER]} cur={cur} />
          </div>
        )}
      </dl>
      {/* A screen reader hears the new total as it changes (research REC-13). */}
      <div aria-live="polite" className="mt-3 grid gap-1">
        {hideFigures ? (
          <p className={NOTE} data-total="hidden">
            {takesPlace && categoryChosen(draft.place)
              ? check.gapMinor > 0
                ? t({ message: "A role you chose is valued by the village, so this page shows no total. Your offer does not reach the minimum yet: add years, raise your commitment, or add another part.", context: "crowdpool builder: below the minimum with a hidden role band" })
                : t({ message: "A role you chose is valued by the village, so this page shows no total. Your offer reaches the minimum.", context: "crowdpool builder: at or above the minimum with a hidden role band" })
              : t({ message: "A role you chose is valued by the village, so this page shows no total.", context: "crowdpool builder: a hidden role band, no place" })}
          </p>
        ) : (
          <p className="flex items-baseline justify-between gap-3 font-semibold text-foreground" data-total={check.valueMinor}>
            <span>{t({ message: "Total", context: "crowdpool builder: the offer's total" })}</span>
            <span className="font-display text-2xl text-notice">{moneyMinor(check.valueMinor, cur)}</span>
          </p>
        )}
        {!hideFigures && takesPlace && categoryChosen(draft.place) && check.gapMinor > 0 && (
          <p className={NOTE} data-gap={check.gapMinor}>
            {s.mode === "lots"
              ? t({ message: `Still needed to reach your lot's minimum: ${moneyMinor(check.gapMinor, cur)}`, context: "crowdpool builder: the gap in money, clarify Q17" })
              : t({ message: `Still needed to reach a place's minimum: ${moneyMinor(check.gapMinor, cur)}`, context: "crowdpool builder: the gap in money, by places" })}
          </p>
        )}
        {/* Said once, and only for an offer that can be sent: a cash-only offer above the minimum gets the door below instead. */}
        {!hideFigures && takesPlace && check.ok && check.valueMinor > check.needValueMinor && (
          <p className={NOTE} data-over-minimum="">
            {s.mode === "lots"
              ? t({ message: "Your offer is above your lot's minimum. All of it is recorded, each part counts when you deliver it, and it still takes one lot.", context: "crowdpool builder: over the minimum, said once, research REC-20" })
              : t({ message: "Your offer is above a place's minimum. All of it is recorded, each part counts when you deliver it, and it still takes one place.", context: "crowdpool builder: over the minimum, said once, by places" })}
          </p>
        )}
      </div>
      {/* The village's token already held counts toward the minimum and nowhere else (R25). */}
      {takesPlace && (
        <p className={`${HINT} mt-2`} data-held={check.heldMinor}>
          {check.heldMinor > 0
            ? t({ message: `${tokens} you already hold count ${moneyMinor(check.heldMinor, cur)} toward your minimum.`, context: "crowdpool builder: held tokens toward the minimum, R25" })
            : offerValue(draft, s, read.table).heldUnpriced
              ? t({ message: `${tokens} you already hold will count toward your minimum once the village sets what one token is worth.`, context: "crowdpool builder: held tokens with no rate set yet, R13 and R25" })
              : t({ message: `${tokens} you already hold count toward your minimum: the village adds them when your offer is saved.`, context: "crowdpool builder: held tokens before the server's snapshot, R25" })}
        </p>
      )}
      {waitingOnStewards > 0 && (
        <p className={`${HINT} mt-2`} data-unpriced="">
          {t({ message: `${plural(waitingOnStewards, { one: "# part has", other: "# parts have" })} no value yet. A steward agrees it with you, and it is left out of the total until then.`, context: "crowdpool builder: parts nobody can price yet" })}
        </p>
      )}
      {statedAwaiting > 0 && (
        <p className={`${HINT} mt-2`} data-awaiting-valuation={statedAwaiting}>
          {t({ message: `${plural(statedAwaiting, { one: "# part is awaiting a steward's valuation. Your offer can be sent with the value you gave it, and the steward's value is the one that counts toward your place.", other: "# parts are awaiting a steward's valuation. Your offer can be sent with the values you gave them, and the stewards' values are the ones that count toward your place." })}`, context: "crowdpool builder: stated values awaiting a steward's valuation, K19" })}
        </p>
      )}

      {takesPlace && !categoryChosen(draft.place) && (
        <p className={`${NOTE} mt-4`} data-choose-category="">{t({ message: "Choose a lot category to begin.", context: "crowdpool builder: no category yet" })}</p>
      )}

      {check.investorDoor && (
        <div className={`${QUIET} mt-4 grid gap-3`} data-cash-only-door="">
          <p className={NOTE} data-door-code={doorCode(check)}>{i18n._(refusalWords(doorCode(check), refusalFacts(check, read, null)).says)}</p>
          <DoorPair>
            <button type="button" className={DOOR_FILLED} onClick={onAddRole} data-cash-only-add-role="">
              {t({ message: "Add a role", context: "crowdpool builder: the cash-only door, research section 13" })}
            </button>
            <InvestorDoor url={read.campaign.disclaimer.investorUrl} />
          </DoorPair>
        </div>
      )}

      {refusals.length > 0 && (
        <ul className="mt-4 grid gap-2" data-refusals="">
          {refusals.map((r) => {
            const part = r.partId ? draft.parts.find((p) => p.id === r.partId) : undefined;
            const w = refusalWords(r.code, refusalFacts(check, read, part && part.kind === "role" ? part.commitmentMin : null));
            return (
              <li key={`${r.code}:${r.partId ?? ""}`} className={QUIET} data-refusal={r.code}>
                <p className="text-foreground">{i18n._(w.says)}</p>
                <p className={HINT}>{i18n._(w.next)}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ── 5. Check and send (research REC-24, REC-40; R15, R29 item 8) ─────────────

function SendSection({ props, check }: { props: BuilderProps; check: OfferCheck }) {
  const { t, i18n } = useLingui();
  const { read, draft, onChange, onSend, sending, serverRefusals, serverRoute, serverField, roles } = props;
  const s = read.settings;
  const lockId = useId();
  const roleTitles = useMemo(() => Object.fromEntries(roles.map((r) => [r.roleId, r.name])), [roles]);
  const hiddenRoleIds = useMemo(() => roles.filter((r) => r.bandHidden).map((r) => r.roleId), [roles]);
  const first = check.refusals.find((r) => !(r.code === "UNKNOWN_CATEGORY" && !categoryChosen(draft.place)));
  const lockedBy = !categoryChosen(draft.place)
    ? t({ message: "Choose a lot category to begin.", context: "crowdpool builder: no category yet" })
    : first
      ? i18n._(refusalWords(first.code, refusalFacts(check, read, null)).says)
      : null;
  const close = villageDay(read.campaign.closesOn);
  return (
    <section className={CARD} aria-labelledby="cp-send-h" data-builder-send="">
      <h2 id="cp-send-h" className={H2}>{t({ message: "5. Check and send", context: "crowdpool builder: step heading" })}</h2>
      <div className="mt-4">
        <OfferSummary draft={draft} settings={s} table={read.table} roleTitles={roleTitles} hiddenRoleIds={hiddenRoleIds} check={check} asOf={read.campaign.today} />
      </div>
      <ul className={`${NOTE} mt-4 grid gap-1`}>
        <li>
          {read.campaign.answerWithinDays !== null
            ? t({ message: `What happens next: the stewards answer within ${plural(read.campaign.answerWithinDays, { one: "# day", other: "# days" })}, and you get an email with a private link to follow your offer.`, context: "crowdpool builder: what happens after Send, research REC-24" })
            : t({ message: "What happens next: the stewards answer your offer, and you get an email with a private link to follow it.", context: "crowdpool builder: what happens after Send, no answer time" })}
        </li>
        {close && <li>{t({ message: `Offers close on ${close}, ${zonePlace(read.campaign.timezone)} time.`, context: "crowdpool campaign: the close date with the village's zone" })}</li>}
      </ul>
      <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3" data-show-name="">
        <input type="checkbox" className={`${TICK} mt-0.5`} checked={draft.showName} onChange={(e) => onChange({ ...draft, showName: e.target.checked })} />
        <span className={NOTE}>{t({ message: "Show my name on the public list of co-founders once I confirm. Amounts are never shown beside a name.", context: "crowdpool builder: the name tick, R15, starts unticked" })}</span>
      </label>
      {draft.showName && <NameField id={`${lockId}-name`} className="mt-2" value={draft.displayName} onChange={(v) => onChange({ ...draft, displayName: v })} />}

      {/* The co-founder line again, above Send and outside anything folded (R29 item 8, research REC-24). */}
      <div className="mt-6 grid gap-3" data-at-send="">
        <CofounderLine text={null} investorUrl={read.campaign.disclaimer.investorUrl} atSend />
        <DoorPair>
          <button type="button" className={DOOR_FILLED} disabled={!check.ok || sending} aria-describedby={lockedBy ? lockId : undefined} onClick={onSend} data-send="">
            {sending ? t({ message: "Sending", context: "crowdpool builder: Send while sending" }) : t({ message: "Send my offer", context: "crowdpool builder: Send" })}
          </button>
          <InvestorDoor url={read.campaign.disclaimer.investorUrl} />
        </DoorPair>
        {lockedBy && !check.ok && (
          <p id={lockId} className={HINT} data-send-locked="">
            {t({ message: `Send opens once this is done: ${lockedBy}`, context: "crowdpool builder: why Send is locked, research REC-22" })}
          </p>
        )}
        {serverRoute !== null && serverRoute !== "OFFER_REFUSED" && (
          <p className={`${QUIET} text-foreground`} role="alert" data-server-route={serverRoute}>
            {routeWordsFor(i18n, serverRoute, serverField)}
          </p>
        )}
        {serverRefusals.length > 0 && (
          <ul className="grid gap-2" role="alert" data-server-refusals="">
            {serverRefusals.map((code) => {
              const w = refusalWords(code, refusalFacts(check, read, null));
              return (
                <li key={code} className={QUIET}>
                  <p className="text-foreground">{i18n._(w.says)}</p>
                  <p className={HINT}>{i18n._(w.next)}</p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function SaveLine({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const { t } = useLingui();
  if (state === "idle") return null;
  return (
    <p className={HINT} role="status" data-save-state={state}>
      {state === "saving" && t({ message: "Saving", context: "crowdpool builder: autosave" })}
      {state === "saved" && t({ message: "Saved. You can close this page and finish later.", context: "crowdpool builder: autosave, research REC-19" })}
      {state === "failed" && (
        <>
          {t({ message: "Not saved.", context: "crowdpool builder: autosave failed" })}{" "}
          <button type="button" className={LINK} onClick={onRetry}>
            {t({ message: "Try again", context: "crowdpool builder: retry the save" })}
          </button>
        </>
      )}
    </p>
  );
}

export default function Builder(props: BuilderProps) {
  const { read, roles, draft, onChange, saveState, onRetrySave } = props;
  // A role whose band this reader may not read is valued by the server alone (bandHidden): then the server's check on
  // the saved offer decides, and the page shows no figure a hidden band could be read off.
  const hiddenBand = draft.parts.some((p) => p.kind === "role" && roles.some((r) => r.roleId === p.roleId && r.bandHidden));
  // Seasons not yet over, in the village's zone: a role can start in one of them.
  const seasonsAhead = (props.seasons ?? []).filter((se) => !props.today || se.endsOn >= props.today);
  // v1.2.2: the check knows the village's today (the read's own, ENGINE 49f5b6f9), so a payment date already past is
  // refused (PART_TOO_LONG); without it an instalment plan is refused outright while the close date is not set.
  const asOf = read.campaign.today ?? props.today ?? villageToday(read.campaign.timezone);
  const localCheck = useMemo(() => checkOffer(asContractOffer(draft), read.settings, read.table, asOf), [draft, read.settings, read.table, asOf]);
  const check = hiddenBand && props.serverCheck ? props.serverCheck : localCheck;
  const addRole = () => {
    if (roles.length > 0) onChange(addPart(draft, newRolePart(roles[0], MAKER_REF, read.settings)));
    (document.querySelector("[data-builder-roles]") as HTMLElement | null)?.scrollIntoView?.({ block: "start" });
  };
  return (
    <div className="grid gap-6" data-builder="">
      <SaveLine state={saveState} onRetry={onRetrySave} />
      <PlaceSection read={read} draft={draft} onChange={onChange} check={check} />
      <WhoSection draft={draft} onChange={onChange} onCheckHolders={props.onCheckHolders} />
      <RoleSection read={read} roles={roles} draft={draft} onChange={onChange} seasons={seasonsAhead} />
      <PartsSection read={read} draft={draft} onChange={onChange} />
      <TotalPanel read={read} draft={draft} check={check} onAddRole={addRole} hideFigures={hiddenBand} />
      <SendSection props={props} check={check} />
    </div>
  );
}
