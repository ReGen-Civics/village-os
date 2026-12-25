/**
 * The builder's first two steps (lane MEMBER, split out of Builder.tsx with no change in behaviour): the place
 * (category, ranked lots, the first-come rule before the picker; research REC-07, REC-15, REC-16; R27) and who is
 * offering (R1, R9; K16's named people and their confirmations).
 */
import { useId, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { PREFERRED_LOTS_MAX, SEAT_KINDS, lotMinimumMinor, publishableDescription, type OfferCheck } from "@shared/crowdpool";
import MicInput from "@/components/form/MicInput";
import { BTN_NOTICE, BTN_SECONDARY, CARD, EYEBROW, FIELD, H2, HINT, LABEL, NOTE, QUIET, TICK, TILE } from "@/components/journey/look";
import { sendableEmail, type CampaignRead, type OfferDraft } from "./api";
import { moneyNeeded } from "./format";
import { MAKER_REF, addHolder, setHolderEmail, canRankMore, chooseCategory, choosePlaceKind, moveLot, rankLot, removeHolder, renameHolder, setSeatKind, unrankLot } from "./offerDraft";
import { categoryAsksMore, lotOwnMinimumMinor, lotRuleWords, rankWord, seatKindWord } from "./words";

// ── 1. The place (research REC-07, REC-15, REC-16; R27) ──────────────────────

export function PlaceSection({ read, draft, onChange, check }: { read: CampaignRead; draft: OfferDraft; onChange: (d: OfferDraft) => void; check: OfferCheck }) {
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
            // K34: the village's own line under the category, as plain text; one the contract refuses shows nothing.
            const aboutCategory = publishableDescription(c.description);
            return (
              <label key={c.id} className={`flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border px-4 py-2 sm:flex-nowrap has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${on ? "border-notice bg-muted" : "border-border"}`} data-category-option={c.id}>
                {/* On a phone the price takes its own line: beside them, it left the words a column of 70 to 116 px (live QA, 23 Dec 2026). */}
                <span className="inline-flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-0">
                  {/* Named by its own words, the category and its minimum (walk W4): no reader falls back to "on". */}
                  <input
                    type="radio"
                    name={`${ids}-category`}
                    value={c.id}
                    className={TICK}
                    checked={on}
                    onChange={() => onChange(chooseCategory(draft, c.id))}
                    aria-labelledby={`${ids}-cat-${c.id} ${ids}-min-${c.id}`}
                    aria-describedby={aboutCategory !== null ? `${ids}-about-${c.id}` : undefined}
                  />
                  <span className="min-w-0">
                    <span id={`${ids}-cat-${c.id}`} className="block font-medium text-foreground">{c.label}</span>
                    {aboutCategory !== null && (
                      <span id={`${ids}-about-${c.id}`} className={`block ${HINT}`} data-category-description="">
                        {aboutCategory}
                      </span>
                    )}
                  </span>
                </span>
                {/* Walk 2, W9: "from" when a lot in the category is priced on its own above the category's minimum. */}
                <span id={`${ids}-min-${c.id}`} className="shrink-0 basis-full whitespace-nowrap pl-9 font-display text-lg text-notice sm:basis-auto sm:pl-0 sm:text-right" data-category-minimum="" data-category-from={categoryAsksMore(c, s) ? "" : undefined}>
                  {categoryAsksMore(c, s)
                    ? t({ message: `from ${moneyNeeded(c.minimumMinor, cur)}`, context: "crowdpool builder: a category's minimum when a lot in it asks more, walk W9" })
                    : t({ message: `minimum ${moneyNeeded(c.minimumMinor, cur)}`, context: "crowdpool builder: a category's minimum" })}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}

      {s.mode === "seats" && !partner && (
        <p className={`${NOTE} mt-3`} data-builder-seat="">
          {t({ message: `Your offer takes one place in the village, which asks ${moneyNeeded(s.valuePerSeatMinor, cur)} of value.`, context: "crowdpool builder: the place, by places" })}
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
                // Walk 2, W10: the lot's own price beside its name, and the figure the check measured it against.
                const own = lot !== undefined ? lotOwnMinimumMinor(lot, s.categories) : null;
                const asks = lot !== undefined ? lotMinimumMinor(lot, s.categories) : null;
                return (
                  <li key={id} className={`${TILE} flex flex-wrap items-center justify-between gap-2`} data-ranked-lot={id}>
                    <span>
                      <span className="block text-xs font-semibold uppercase tracking-widest text-notice">{rankWord(i18n, i + 1)}</span>
                      <span className="font-medium text-foreground">{lot?.label ?? id}</span>
                      {own !== null && (
                        <span className={`${HINT} block`} data-lot-own-minimum="">
                          {t({ message: `priced on its own at ${moneyNeeded(own, cur)}`, context: "crowdpool builder: a lot priced apart from its category, as the room says it, walk W10" })}
                        </span>
                      )}
                      {outOfReach && asks !== null && (
                        <span className={`${HINT} block`} data-lot-out-of-reach="">
                          {own !== null
                            ? t({ message: `Your offer does not reach this lot's own minimum of ${moneyNeeded(asks, cur)} yet.`, context: "crowdpool builder: a ranked lot priced on its own above the offer, walk W10" })
                            : t({ message: `Your offer does not reach this lot's minimum of ${moneyNeeded(asks, cur)} yet.`, context: "crowdpool builder: a ranked lot at its category's minimum, above the offer, walk W10" })}
                        </span>
                      )}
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
                const own = lotOwnMinimumMinor(l, s.categories);
                // Walk 3 W15: the button's visible words, and its name with the lot after them.
                const addAs = t({ message: `Add as ${rankWord(i18n, place.preferredLotIds.length + 1).toLowerCase()}`, context: "crowdpool builder: rank a lot next" });
                return (
                  <li key={l.id} className={`${QUIET} flex flex-wrap items-center justify-between gap-2`} data-pick-lot={l.id}>
                    <span className="font-medium text-foreground">
                      {l.label}
                      {taken && <span className={`${HINT} ml-2`}>{t({ message: "Taken", context: "crowdpool builder: a lot another offer holds" })}</span>}
                      {own !== null && (
                        <span className={`${HINT} block font-normal`} data-lot-own-minimum="">
                          {t({ message: `priced on its own at ${moneyNeeded(own, cur)}`, context: "crowdpool builder: a lot priced apart from its category, as the room says it, walk W10" })}
                        </span>
                      )}
                    </span>
                    <button type="button" className={BTN_NOTICE} disabled={taken || !canRankMore(place)} onClick={() => onChange(rankLot(draft, l.id))} aria-label={`${addAs}: ${l.label}`}>
                      <Plus className="size-4" aria-hidden="true" />
                      {addAs}
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      )}

      <label className="mt-6 flex min-h-11 cursor-pointer items-center gap-3" data-partner-toggle="">
        <input type="checkbox" className={TICK} checked={partner} onChange={(e) => onChange(choosePlaceKind(draft, s, e.target.checked ? "none" : "place"))} aria-labelledby={`${ids}-partner`} />
        <span id={`${ids}-partner`} className={NOTE}>
          {s.mode === "lots"
            ? t({ message: "I'm a partner bringing things, and I won't take a lot.", context: "crowdpool builder: a partner taking no place, clarify Q15" })
            : t({ message: "I'm a partner bringing things, and I won't take a place.", context: "crowdpool builder: a partner taking no place, by places" })}
        </span>
      </label>
    </section>
  );
}

// ── 2. Who is offering (R1, R9) ──────────────────────────────────────────────

export function WhoSection({ draft, onChange, onCheckHolders }: { draft: OfferDraft; onChange: (d: OfferDraft) => void; onCheckHolders?: () => Promise<void> }) {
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
              <input type="radio" name={`${ids}-kind`} value={k} className={`${TICK} mt-0.5`} checked={on} onChange={() => onChange(setSeatKind(draft, k))} aria-labelledby={`${ids}-kind-${k}`} aria-describedby={`${ids}-kind-${k}-line`} />
              <span>
                <span id={`${ids}-kind-${k}`} className="block font-medium text-foreground">{w.title}</span>
                <span id={`${ids}-kind-${k}-line`} className={HINT}>{w.line}</span>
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
