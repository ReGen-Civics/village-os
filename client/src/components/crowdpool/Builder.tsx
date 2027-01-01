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
import { useCallback, useMemo, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { checkOffer, type OfferCheck, type RefusalCode } from "@shared/crowdpool";
import { HINT, LINK, QUIET } from "@/components/journey/look";
import type { CampaignRead, CrowdpoolRole, OfferDraft, RouteCode } from "./api";
import { villageToday } from "./format";
import { MAKER_REF, addPart, asContractOffer, newRolePart } from "./offerDraft";
import { PlaceSection, WhoSection } from "./BuilderPlace";
import { PartsSection, RoleSection, UnreadableAmounts } from "./BuilderParts";
import { SendSection, TotalPanel, refusalFacts } from "./BuilderSend";
import { refusalWords, routeCodeWords } from "./words";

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
  /** The offer is already sent: its button saves the changes, and nothing is saved before it is pressed. */
  sent?: boolean;
  /** A sent offer's changes not saved yet. */
  unsaved?: boolean;
  /** Why the last save did not go through, in words, when the server gave a reason. */
  saveError?: string | null;
  /** The rule of the offer the server refused the last save with, worded by the same table as Send's. */
  saveRefusal?: RefusalCode | null;
  /** Told at once when a money field's text stops or starts reading as a number: a draft is not saved while one does not. */
  onUnreadable?: (any: boolean) => void;
  /** Codes the server refused the send with, worded by the same table. */
  serverRefusals: RefusalCode[];
  /** ENGINE's own answer when it is not a refusal of the offer's rules (a closed campaign, a slow-down, ...). */
  serverRoute: RouteCode | null;
  /** The field ENGINE named with that answer, when it changes the words (K16's `holders`). */
  serverField?: string | null;
  /** The last Send, or save of a sent offer, got no answer or one without a reason. */
  sendFailed?: boolean;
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
function SaveLine({ state, error, onRetry, sent, unsaved, unreadable }: { state: SaveState; error: string | null; onRetry: () => void; sent: boolean; unsaved: boolean; unreadable: boolean }) {
  const { t } = useLingui();
  if (sent) {
    return (
      <p className={HINT} role="status" data-unsaved={unsaved ? "yes" : "no"}>
        {unsaved && t({ message: "Your changes are not saved yet. The button at the end saves them.", context: "crowdpool builder: changes to an offer already sent" })}
      </p>
    );
  }
  // The line said "Saved" beside a figure it could not read, while the figure saved before it was wiped (live QA, 23 Dec 2026).
  if (unreadable) {
    return (
      <p className={HINT} role="status" data-save-state="held">
        {t({ message: "Not saved yet. One amount is not a number: write it like 18000, and saving goes on.", context: "crowdpool builder: autosave waits while a money field does not read as a number" })}
      </p>
    );
  }
  if (state === "idle") return null;
  return (
    <p className={HINT} role="status" data-save-state={state}>
      {state === "saving" && t({ message: "Saving", context: "crowdpool builder: autosave" })}
      {state === "saved" && t({ message: "Saved. You can close this page and finish later.", context: "crowdpool builder: autosave, research REC-19" })}
      {state === "failed" && (
        <>
          {t({ message: "Not saved.", context: "crowdpool builder: autosave failed" })}{" "}
          {error && <span data-save-reason="">{error} </span>}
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
  const { i18n } = useLingui();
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
  // Walk 3 W14: the money fields whose text does not read as a number; Send waits while any does.
  const [unreadable, setUnreadable] = useState<ReadonlySet<string>>(() => new Set());
  const marked = useRef<ReadonlySet<string>>(unreadable);
  const tell = useRef(props.onUnreadable);
  tell.current = props.onUnreadable;
  // The page hears before the field's own change reaches it, so that change is never saved. The callback keeps one
  // identity: a new one would run every money field's clean-up, which takes its mark off.
  const markUnreadable = useCallback((id: string, bad: boolean) => {
    if (marked.current.has(id) === bad) return;
    const next = new Set(marked.current);
    if (bad) next.add(id);
    else next.delete(id);
    marked.current = next;
    setUnreadable(next);
    tell.current?.(next.size > 0);
  }, []);
  const saveReason = props.saveRefusal ? i18n._(refusalWords(props.saveRefusal, refusalFacts(check, read, null)).says) : props.saveError ?? null;
  const addRole = () => {
    if (roles.length > 0) onChange(addPart(draft, newRolePart(null, MAKER_REF, read.settings)));
    (document.querySelector("[data-builder-roles]") as HTMLElement | null)?.scrollIntoView?.({ block: "start" });
  };
  return (
    <UnreadableAmounts.Provider value={markUnreadable}>
    <div className="grid gap-6" data-builder="">
      <SaveLine state={saveState} error={saveReason} onRetry={onRetrySave} sent={props.sent === true} unsaved={props.unsaved === true} unreadable={unreadable.size > 0} />
      {/* A campaign that is not taking offers says so before anything is built; Send, below, stays shut on it. */}
      {props.sent !== true && !read.campaign.takesOffers && (
        <p className={`${QUIET} text-foreground`} role="status" data-builder-not-taking="">
          {routeCodeWords(i18n, "NOT_TAKING_OFFERS")}
        </p>
      )}
      <PlaceSection read={read} draft={draft} onChange={onChange} check={check} />
      <WhoSection draft={draft} onChange={onChange} onCheckHolders={props.onCheckHolders} />
      <RoleSection read={read} roles={roles} draft={draft} onChange={onChange} seasons={seasonsAhead} />
      <PartsSection read={read} draft={draft} onChange={onChange} />
      <TotalPanel read={read} draft={draft} check={check} onAddRole={addRole} hideFigures={hiddenBand} />
      <SendSection props={props} check={check} unreadableAmounts={unreadable.size > 0} />
    </div>
    </UnreadableAmounts.Provider>
  );
}
