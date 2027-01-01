/**
 * The builder's running total and its Send step (lane MEMBER, split out of Builder.tsx with no change in behaviour):
 * every figure is a contract output (research REC-13, REC-17, REC-20 to REC-22; K19), every unmet rule a sentence with
 * a next step, the co-founder line again at Send (research REC-24, REC-40; R15, R29 item 8).
 */
import { useId, useMemo } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { needsValuation, subtotalsByHolder, WHOLE_OFFER, type HolderSubtotal, offerValue, type OfferCheck, type OfferPart } from "@shared/crowdpool";
import { CARD, H2, HINT, LINK, NOTE, QUIET, TICK } from "@/components/journey/look";
import type { CampaignRead, OfferDraft } from "./api";
import { CofounderLine, DOOR_FILLED, DoorPair, InvestorDoor } from "./Cofounder";
import { useShareNames } from "@/components/ContributionWord";
import { tokensNoun } from "@shared/contributionToken";
import { moneyMinor, moneyNeeded, villageDay, zonePlace } from "./format";
import OfferSummary, { NameField } from "./OfferSummary";
import { MAKER_REF, cashIsZero, categoryChosen, figureMissing, roleByFigure, roleUnchosen, wordsTooLong } from "./offerDraft";
import { partKindWord, refusalWords, routeCodeWords, routeWordsFor, type RefusalFacts } from "./words";
import type { BuilderProps } from "./Builder";

/** R55: whether the offer has roles and each stands at its person's own figure. */
export function everyRoleByFigure(draft: OfferDraft, read: CampaignRead, hiddenRoleIds: readonly string[] = []): boolean {
  const roles = draft.parts.filter((p) => p.kind === "role");
  return roles.length > 0 && roles.every((p) => roleByFigure(p, read.settings, hiddenRoleIds));
}

export function refusalFacts(check: OfferCheck, read: CampaignRead, roleMin: number | null, rolesByFigure = false): RefusalFacts {
  const cur = read.settings.currency;
  return {
    mode: read.settings.mode,
    gap: moneyNeeded(check.gapMinor, cur),
    minimum: moneyNeeded(check.needValueMinor, cur),
    minCash: moneyNeeded(read.settings.minCashPerPlaceMinor, cur),
    cashGap: moneyNeeded(check.cashGapMinor, cur),
    maxYears: read.settings.maxYears,
    minRoleYears: read.settings.minRoleYears,
    roleMin,
    rolesByFigure,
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

export function TotalPanel({ read, draft, check, onAddRole, hideFigures }: { read: CampaignRead; draft: OfferDraft; check: OfferCheck; onAddRole: () => void; hideFigures: boolean }) {
  const { t, i18n } = useLingui();
  const tokens = tokensNoun(useShareNames().equity);
  const s = read.settings;
  const cur = s.currency;
  const takesPlace = draft.place.kind !== "none";
  // K19 (v1.2.3): the parts still awaiting a steward's valuation are the contract's own list (`needsValuation`). Those
  // with no figure at all are left out of the total; those at the person's stated figure count for Send only.
  // Walk 4 W30: a role part with no role chosen yet has nothing for a steward to value; it asks for the choice instead.
  const unchosenIds = new Set(draft.parts.filter(roleUnchosen).map((p) => p.id));
  const awaitingIds = needsValuation(draft, s, read.table).filter((id) => !unchosenIds.has(id));
  const noFigure = new Set(check.unpriced.map((u) => u.partId));
  // R55: a part whose figure the person has still to put asks them for it, and waits on no steward yet. With a hidden
  // band the page shows no figure at all, so nothing here is asked (`hideFigures`; the role block asks where it can).
  const askedIds = new Set(hideFigures ? [] : draft.parts.filter((p) => figureMissing(p, s, [])).map((p) => p.id));
  const waitingOnStewards = awaitingIds.filter((id) => noFigure.has(id) && !askedIds.has(id)).length;
  const statedAwaiting = awaitingIds.filter((id) => !noFigure.has(id) && !askedIds.has(id)).length;
  /** What one kind of part comes to, on a line of its own; none for a kind the offer holds none of. */
  const subtotal = (kind: string, name: string, parts: OfferPart[]) =>
    parts.length > 0 && (
      <div className="flex justify-between gap-3" data-subtotal={kind}>
        <dt className="text-muted-foreground">{name}</dt>
        <dd className="text-foreground">{moneyMinor(offerValue({ parts }, s, read.table).valueMinor, cur)}</dd>
      </div>
    );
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
          <span className="font-display text-xl text-notice">{moneyNeeded(check.needValueMinor, cur)}</span>
        </p>
      )}
      <dl className="mt-3 grid gap-1 text-sm">
        {!hideFigures && subtotal("role", t({ message: "Roles", context: "crowdpool builder: subtotal" }), roles)}
        {subtotal("cash", t({ message: "Cash", context: "crowdpool builder: subtotal" }), cash)}
        {subtotal("things", t({ message: "Things, land and know-how", context: "crowdpool builder: subtotal" }), things)}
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
              ? t({ message: `Still needed to reach your lot's minimum: ${moneyNeeded(check.gapMinor, cur)}`, context: "crowdpool builder: the gap in money, clarify Q17" })
              : t({ message: `Still needed to reach a place's minimum: ${moneyNeeded(check.gapMinor, cur)}`, context: "crowdpool builder: the gap in money, by places" })}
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
      {unchosenIds.size > 0 && (
        <p className={`${HINT} mt-2`} data-role-unchosen-note="">
          {t({ message: "Choose a role to see what it counts toward your place.", context: "crowdpool builder: a role part with no role chosen yet, walk W30" })}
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
            const w = refusalWords(r.code, refusalFacts(check, read, part && part.kind === "role" ? part.commitmentMin : null, everyRoleByFigure(draft, read)));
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

export function SendSection({ props, check, unreadableAmounts = false }: { props: BuilderProps; check: OfferCheck; unreadableAmounts?: boolean }) {
  const { t, i18n } = useLingui();
  const { read, draft, onChange, onSend, sending, serverRefusals, serverRoute, serverField, roles } = props;
  // An offer already sent is saved here, not sent again (live QA, 23 Dec 2026: Send answered "not open for this offer").
  const sent = props.sent === true;
  const s = read.settings;
  const lockId = useId();
  const roleTitles = useMemo(() => Object.fromEntries(roles.map((r) => [r.roleId, r.name])), [roles]);
  const hiddenRoleIds = useMemo(() => roles.filter((r) => r.bandHidden).map((r) => r.roleId), [roles]);
  const first = check.refusals.find((r) => !(r.code === "UNKNOWN_CATEGORY" && !categoryChosen(draft.place)));
  // Walk 3 W12 and W14: two holds the contract cannot see, a role not chosen yet and an amount that is not a number.
  // K44 a: and cash of 0, which the contract takes today and counts as 0 (ENGINE refuses it too, by a code to come).
  const unchosenRole = draft.parts.some(roleUnchosen);
  const zeroCash = draft.parts.some(cashIsZero);
  // R55: and a part the person has put no figure on yet, a role its card does not price or a thing (K18: valued down, never up).
  const noFigure = draft.parts.find((p) => figureMissing(p, s, hiddenRoleIds)) ?? null;
  const tooLong = draft.parts.find(wordsTooLong) ?? null;
  const held = unreadableAmounts || unchosenRole || zeroCash || noFigure !== null || tooLong !== null;
  // A campaign that is not taking offers refuses a first send, so Send says so and stays shut. An offer already sent
  // keeps its own save.
  const shut = !sent && !read.campaign.takesOffers;
  const lockedBy = !categoryChosen(draft.place)
    ? t({ message: "Choose a lot category to begin.", context: "crowdpool builder: no category yet" })
    : unreadableAmounts
      ? t({ message: "Write each amount as a number, like 18000.", context: "crowdpool builder: Send waits for a money field that does not read as a number, walk W14" })
      : zeroCash
        ? t({ message: "Write an amount above 0, or remove cash.", context: "crowdpool builder: Send waits while cash is 0, K44 a" })
        : unchosenRole
        ? t({ message: "Choose which role you will take.", context: "crowdpool builder: Send waits for a role to be chosen, walk W12" })
        : noFigure !== null
        ? noFigure.kind === "role"
          ? t({ message: "Write what you think your role is worth.", context: "crowdpool builder: Send waits for a figure on a role with no listed pay, R55" })
          : t({ message: `Write what you think this is worth: ${partKindWord(i18n, noFigure.kind)}.`, context: "crowdpool builder: Send waits for a figure on a thing or a skill, by its kind" })
        : tooLong !== null
        ? t({ message: `Shorten what you wrote about this: ${partKindWord(i18n, tooLong.kind)}.`, context: "crowdpool builder: Send waits while the words about a part are over their limit, by its kind" })
        : first
          ? i18n._(refusalWords(first.code, refusalFacts(check, read, null)).says)
          : null;
  const close = villageDay(read.campaign.closesOn);
  return (
    <section className={CARD} aria-labelledby="cp-send-h" data-builder-send="">
      <h2 id="cp-send-h" className={H2}>
        {sent ? t({ message: "5. Check and save", context: "crowdpool builder: step heading, an offer already sent" }) : t({ message: "5. Check and send", context: "crowdpool builder: step heading" })}
      </h2>
      <div className="mt-4">
        <OfferSummary draft={draft} settings={s} table={read.table} roleTitles={roleTitles} hiddenRoleIds={hiddenRoleIds} check={check} asOf={read.campaign.today} />
      </div>
      <ul className={`${NOTE} mt-4 grid gap-1`}>
        <li>
          {sent
            ? t({ message: "Your offer stays sent. Once you save, the stewards see it with your changes.", context: "crowdpool builder: what saving a change to a sent offer does" })
            : read.campaign.answerWithinDays !== null
            ? t({ message: `What happens next: the stewards answer within ${plural(read.campaign.answerWithinDays, { one: "# day", other: "# days" })}, and you get an email with a private link to follow your offer.`, context: "crowdpool builder: what happens after Send, research REC-24" })
            : t({ message: "What happens next: the stewards answer your offer, and you get an email with a private link to follow it.", context: "crowdpool builder: what happens after Send, no answer time" })}
        </li>
        {close && <li>{t({ message: `Offers close on ${close}, ${zonePlace(read.campaign.timezone)} time.`, context: "crowdpool campaign: the close date with the village's zone" })}</li>}
      </ul>
      {/* On a sent offer the name is its own act on the offer's page, which saves at once. */}
      {!sent && (
      <>
      <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3" data-show-name="">
        <input type="checkbox" className={`${TICK} mt-0.5`} checked={draft.showName} onChange={(e) => onChange({ ...draft, showName: e.target.checked })} aria-labelledby={`${lockId}-show`} />
        <span id={`${lockId}-show`} className={NOTE}>{t({ message: "Show my name on the public list of co-founders once I confirm. Amounts are never shown beside a name.", context: "crowdpool builder: the name tick, R15, starts unticked" })}</span>
      </label>
      {draft.showName && <NameField id={`${lockId}-name`} className="mt-2" value={draft.displayName} onChange={(v) => onChange({ ...draft, displayName: v })} />}
      </>
      )}

      {/* The co-founder line again, above Send and outside anything folded (R29 item 8, research REC-24). */}
      <div className="mt-6 grid gap-3" data-at-send="">
        <CofounderLine text={null} investorUrl={read.campaign.disclaimer.investorUrl} atSend />
        {/* The agreement a confirmation accepts, to read before the offer goes: on the campaign's page, in a new tab, so
            the builder stays as it is. The address names the fold there (AgreementFold's AGREEMENT_ANCHOR). */}
        <a href={`/crowdpool/${encodeURIComponent(read.campaign.slug)}#cp-agreement`} target="_blank" rel="noopener" className={`${LINK} inline-flex min-h-11 items-center justify-self-start`} data-agreement-link="">
          {t({ message: "Read the co-founder agreement (opens the campaign's page in a new tab)", context: "crowdpool builder: beside Send, a link to the agreement a confirmation accepts" })}
        </a>
        {shut && (
          <p id={`${lockId}-shut`} className={`${QUIET} text-foreground`} data-send-shut="">
            {routeCodeWords(i18n, "NOT_TAKING_OFFERS")}
          </p>
        )}
        <DoorPair>
          <button
            type="button"
            className={DOOR_FILLED}
            disabled={shut || !check.ok || sending || held || (sent && props.unsaved !== true)}
            aria-describedby={shut ? `${lockId}-shut` : lockedBy ? lockId : undefined}
            onClick={onSend}
            data-send={sent ? "changes" : ""}
          >
            {sent
              ? sending
                ? t({ message: "Saving", context: "crowdpool builder: autosave" })
                : props.unsaved === true
                  ? t({ message: "Save my changes", context: "crowdpool builder: save the changes to an offer already sent" })
                  : t({ message: "No changes to save", context: "crowdpool builder: an offer already sent, nothing changed yet" })
              : sending
                ? t({ message: "Sending", context: "crowdpool builder: Send while sending" })
                : t({ message: "Send my offer", context: "crowdpool builder: Send" })}
          </button>
          <InvestorDoor url={read.campaign.disclaimer.investorUrl} />
        </DoorPair>
        {lockedBy && (!check.ok || held) && (
          <p id={lockId} className={HINT} data-send-locked="">
            {sent
              ? t({ message: `Your changes can be saved once this is done: ${lockedBy}`, context: "crowdpool builder: why a change to a sent offer cannot be saved yet" })
              : t({ message: `Send opens once this is done: ${lockedBy}`, context: "crowdpool builder: why Send is locked, research REC-22" })}
          </p>
        )}
        {serverRoute !== null && serverRoute !== "OFFER_REFUSED" && (
          <p className={`${QUIET} text-foreground`} role="alert" data-server-route={serverRoute}>
            {routeWordsFor(i18n, serverRoute, serverField)}
          </p>
        )}
        {props.sendFailed === true && (
          <p className={`${QUIET} text-foreground`} role="alert" data-send-failed="">
            {t({ message: "That did not go through. Try again in a moment.", context: "crowdpool status: an act failed" })}
          </p>
        )}
        {serverRefusals.length > 0 && (
          <ul className="grid gap-2" role="alert" data-server-refusals="">
            {serverRefusals.map((code) => {
              const w = refusalWords(code, refusalFacts(check, read, null, everyRoleByFigure(draft, read, hiddenRoleIds)));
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
