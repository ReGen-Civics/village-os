/**
 * THE CROWDPOOL ROOM'S SETUP: starting a campaign, its launch checklist, its settings and targets (ROOM-2).
 *
 * THE LAUNCH CHECKLIST. Settings whole (`settingsProblems`, every blank named with a door to its field), lots confirmed
 * (R23), approvals in place (R33: who, when and a note, append only; "offers cannot open until it is done"), the
 * co-founder agreement written (Q20), then opening for offers (`offersOpen`, the contract's). ENGINE enforces each;
 * the room shows it and its door.
 *
 * SETTINGS. The steward edits a copy of the campaign and sends ENGINE's flat body whole (`readCampaignBody`): every
 * setting, the token rate, the four public-tally switches (R29 item 7), the lot assignment rule (R27), the village's
 * co-founder line (R16) and acknowledgement words (R32). Blank fails closed.
 *
 * MONEY SWITCHES. The legal switch for cash (`crowdpool.cash_tokens_on`, R35) and the cash Voice percent (R36) are the
 * village's dials: the Greenhouse is their one home. The room reads them, says plainly what the switch's state means,
 * and turns the switch on only with the approvals note (who, when, a note), showing how many held records will issue.
 */
import { useEffect, useMemo, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { KitAct } from "@/components/kit/KitAct";
import { KitTextBox } from "@/components/kit/textBox";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, FIELD, HINT, LABEL, LINK_DOOR, TICK } from "@/components/journey/look";
import { minorDigits } from "@shared/seatSettings";
import { CAMPAIGN_MODES, CASH_VOICE_PCT_DEFAULT, LOT_ASSIGNMENTS, TALLY_TIERS, type TokenRate, type CampaignMode, type CampaignSettings, type LotAssignment, type PartWorkedRule, type PublicBasis, type TallyTier } from "@shared/crowdpool/model";
import { settingsProblems, testMarkChange } from "@shared/crowdpool/checks";
import { effectiveTargets, partValueCapMinor } from "@shared/crowdpool/value";
import { rateFraction } from "@shared/crowdpool/tokens";
import {
  CASH_TOKENS_DIAL,
  CASH_VOICE_DIAL,
  dayIn,
  dialDoor,
  isTestCampaign,
  moveCampaign,
  recordApprovals,
  removeTestCampaign,
  saveCampaign,
  startCampaign,
  writeAgreement,
  type BoardRead,
  type CampaignBody,
} from "./CrowdpoolApi";
import { PROBLEM_FIELD, PROBLEM_PART, whenText } from "./CrowdpoolWords";
import { openAddress } from "./openAddress";
import { RolesCard } from "./CrowdpoolRoles";
import type { PartProps } from "./CrowdpoolRoom";
import { Labelled } from "./CrowdpoolLabelled";

export type Said = { text: string; alert?: boolean } | null;

export function SaidLine({ said }: { said: Said }) {
  if (!said) return null;
  return (
    <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"} data-crowdpool-said="">
      {said.text}
    </p>
  );
}

// ── Starting a campaign ─────────────────────────────────────────────────────

export function StartCampaign({ token, onStarted }: { token: string; onStarted: () => void }) {
  const { t } = useLingui();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [mode, setMode] = useState<CampaignMode>("lots");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const modeWords: Record<CampaignMode, string> = {
    lots: t({ message: "By lots", context: "the Store, Crowdpool: how a new campaign runs" }),
    seats: t({ message: "By places in the village", context: "the Store, Crowdpool: how a new campaign runs" }),
  };
  const slugOk = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/.test(slug);
  const start = async () => {
    setBusy(true);
    setSaid(null);
    const r = await startCampaign(token, { title: title.trim(), slug, mode });
    setBusy(false);
    if (r.ok) onStarted();
    else
      setSaid({
        text: r.code === "SLUG_TAKEN" ? t({ message: "Another campaign has that address.", context: "the Store, Crowdpool: a press refused" }) : t({ message: "The campaign was not started. Nothing changed.", context: "the Store, Crowdpool: starting a campaign failed" }),
        alert: true,
      });
  };
  return (
    <section className={`${CARD} space-y-4`} aria-labelledby="cp-start-h" data-crowdpool-start="">
      <h3 id="cp-start-h" className="font-display text-xl text-card-foreground">{t({ message: "No campaign yet", context: "the Store, Crowdpool: the room with no campaign" })}</h3>
      <p className="text-sm text-foreground">
        {t({ message: "Start the village's crowdpool here. It starts as a draft and takes no offers until its settings are whole, its approvals are recorded and it is opened.", context: "the Store, Crowdpool: starting a campaign" })}
      </p>
      <Labelled label={t({ message: "Its name", context: "the Store, Crowdpool: a campaign's title" })}>
        <MicInput className={FIELD} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
      </Labelled>
      <Labelled label={t({ message: "Its address on the site", context: "the Store, Crowdpool: a campaign's slug" })}>
        {/* textbox-ok: a slug, lowercase letters, digits and hyphens; voice has nothing to say here */}
        <input className={FIELD} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} autoComplete="off" spellCheck={false} maxLength={80} />
        <span className={HINT}>{t({ message: `The campaign page opens at /crowdpool/${slug || "..."}. Lowercase letters, digits and hyphens.`, context: "the Store, Crowdpool: under the slug" })}</span>
      </Labelled>
      <fieldset className="space-y-2">
        <legend className={LABEL}>{t({ message: "How it runs", context: "the Store, Crowdpool: a setting" })}</legend>
        {CAMPAIGN_MODES.map((m) => (
          <label key={m} className="flex items-center gap-3 text-sm text-foreground">
            <input type="radio" className={TICK} name="cp-start-mode" checked={mode === m} onChange={() => setMode(m)} />
            {modeWords[m]}
          </label>
        ))}
      </fieldset>
      <KitAct
        kind="everyday"
        does={t({ message: "Starts a draft campaign. It takes no offers and shows nothing in public until it is opened.", context: "the Store, Crowdpool: what starting a campaign does" })}
        told={t({ message: "Nobody is told.", context: "the Store, Crowdpool: who is told" })}
        line={t({ message: "Starts it as a draft. Nobody is told.", context: "the Store, Crowdpool: starting a campaign, one line" })}
      >
        <button type="button" className={BTN_PRIMARY} disabled={busy || !title.trim() || !slugOk} onClick={() => void start()} data-crowdpool-start-press="">
          {t({ message: "Start the campaign", context: "the Store, Crowdpool: a button" })}
        </button>
      </KitAct>
      <SaidLine said={said} />
    </section>
  );
}

// ── Reading and writing figures ─────────────────────────────────────────────

/** A whole-unit figure as typed, to minor units; blank is null; anything unreadable is NaN, which the contract refuses. PURE. */
export function toMinor(text: string, currency: string): number | null {
  // A comma or a space only where it parts thousands: "1,25" is not 125 (live QA, 23 Dec 2026; minorFromTyped reads the same).
  const typed = text.trim();
  const s = /^\d{1,3}(?:[,\s]\d{3})+(?:\.\d+)?$/.test(typed) ? typed.replace(/[,\s]/g, "") : typed;
  if (s === "") return null;
  if (!/^\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Math.round(Number(s) * 10 ** minorDigits(currency || undefined));
}
export const fromMinor = (minor: number | null, currency: string): string => (minor === null ? "" : String(minor / 10 ** minorDigits(currency || undefined)));
const toInt = (text: string): number | null => (text.trim() === "" ? null : /^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);
const toNum = (text: string): number | null => (text.trim() === "" ? null : /^\d+(\.\d+)?$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);

export interface Draft {
  title: string;
  summary: string;
  mode: CampaignMode;
  currency: string;
  valuePerSeat: string;
  seats: string;
  minCash: string;
  maxYears: string;
  minRoleYears: string;
  valueTarget: string;
  cashTarget: string;
  valueFloor: string;
  cashFloor: string;
  confirmDays: string;
  answerDays: string;
  publicBasis: PublicBasis;
  publicFloor: string;
  publicTallies: Record<TallyTier, boolean>;
  lotAssignment: LotAssignment;
  criteria: string;
  behindDays: string;
  commentDays: string;
  closesOn: string;
  extendedTo: string;
  tokensPerUnit: string;
  disclaimer: string;
  ackText: string;
  /** K46: the test mark. */
  test: boolean;
  /** K63: what an unfinished role period counts for when somebody leaves. */
  partWorked: PartWorkedRule;
}

export function draftOf(board: BoardRead): Draft {
  const s = board.settings;
  const c = s.currency;
  const n = (v: number | null) => (v === null ? "" : String(v));
  return {
    title: board.campaign.title,
    summary: board.campaign.summary ?? "",
    mode: s.mode,
    currency: c,
    valuePerSeat: s.valuePerSeatMinor ? fromMinor(s.valuePerSeatMinor, c) : "",
    seats: s.targets.seats ? String(s.targets.seats) : "",
    minCash: fromMinor(s.minCashPerPlaceMinor, c),
    maxYears: n(s.maxYears),
    minRoleYears: n(s.minRoleYears),
    valueTarget: fromMinor(s.targets.valueMinor, c),
    cashTarget: fromMinor(s.targets.cashMinor, c),
    valueFloor: fromMinor(s.acceptFloors.valueMinor, c),
    cashFloor: fromMinor(s.acceptFloors.cashMinor, c),
    confirmDays: n(s.confirmWindowDays),
    answerDays: n(board.campaign.answerWithinDays),
    publicBasis: s.publicBasis,
    publicFloor: n(s.publicFloor),
    publicTallies: { ...s.publicTallies },
    lotAssignment: s.lotAssignment,
    criteria: s.assignmentCriteria ?? "",
    behindDays: n(s.behindAfterDays),
    commentDays: n(s.commentWindowDays),
    closesOn: s.closesOn ?? "",
    extendedTo: s.extendedTo ?? "",
    tokensPerUnit: rateText(board.table.tokensPerUnit),
    disclaimer: board.campaign.disclaimer ?? "",
    ackText: board.campaign.ackText ?? "",
    test: isTestCampaign(s),
    partWorked: s.partWorked ?? "kept",
  };
}

/** The draft as the contract's settings, keeping the lots, categories and approvals as they are. PURE. */
export function settingsOf(d: Draft, base: CampaignSettings): CampaignSettings {
  const c = d.currency.trim().toUpperCase();
  return {
    ...base,
    mode: d.mode,
    currency: c,
    valuePerSeatMinor: toMinor(d.valuePerSeat, c) ?? 0,
    minCashPerPlaceMinor: toMinor(d.minCash, c) ?? 0,
    maxYears: toNum(d.maxYears) ?? Number.NaN,
    minRoleYears: toNum(d.minRoleYears) ?? 1,
    targets: { valueMinor: toMinor(d.valueTarget, c), cashMinor: toMinor(d.cashTarget, c) ?? 0, seats: toInt(d.seats) ?? 0 },
    acceptFloors: { valueMinor: toMinor(d.valueFloor, c), cashMinor: toMinor(d.cashFloor, c) },
    confirmWindowDays: toInt(d.confirmDays),
    publicBasis: d.publicBasis,
    publicFloor: toInt(d.publicFloor) ?? 3,
    publicTallies: { ...d.publicTallies },
    lotAssignment: d.lotAssignment,
    assignmentCriteria: d.criteria.trim() || null,
    behindAfterDays: toInt(d.behindDays),
    commentWindowDays: toInt(d.commentDays),
    closesOn: d.closesOn.trim() || null,
    extendedTo: d.extendedTo.trim() || null,
  };
}

/**
 * The token rate as typed (v1.2.4): a decimal ("16.06") stays a number, read as the decimal typed; a fraction ("2/3",
 * or "2 per 3") stays `{ numerator, denominator }`, so 2/3 is never 0.666... and never lands one short at whole points.
 * Blank is no rate. Anything the contract's `rateFraction` cannot read exactly is refused. PURE.
 */
export function readRate(text: string): { ok: true; rate: TokenRate | null } | { ok: false } {
  const s = text.trim().toLowerCase().replace(/\s+per\s+/, "/").replace(/\s+/g, "");
  if (s === "") return { ok: true, rate: null };
  const f = /^(\d+)\/(\d+)$/.exec(s);
  if (f) {
    const fraction = { numerator: Number(f[1]), denominator: Number(f[2]) };
    return rateFraction(fraction) ? { ok: true, rate: fraction } : { ok: false };
  }
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return rateFraction(n) ? { ok: true, rate: n } : { ok: false };
  }
  return { ok: false };
}

/** A stored rate as the field shows it: "16.06", or "2/3". PURE. */
export const rateText = (r: TokenRate | null): string => (r === null ? "" : typeof r === "number" ? String(r) : `${r.numerator}/${r.denominator}`);

/** ENGINE's flat campaign body, from the draft (`readCampaignBody`). PURE. */
export function bodyOf(d: Draft, board: BoardRead): CampaignBody {
  const s = settingsOf(d, board.settings);
  const rate = readRate(d.tokensPerUnit);
  return {
    slug: board.campaign.slug,
    title: d.title.trim(),
    summary: d.summary.trim() || null,
    mode: s.mode,
    currency: s.currency,
    valuePerSeatMinor: s.valuePerSeatMinor,
    minCashPerPlaceMinor: s.minCashPerPlaceMinor,
    maxYears: s.maxYears,
    minRoleYears: s.minRoleYears,
    targets: s.targets,
    acceptFloors: s.acceptFloors,
    confirmWindowDays: s.confirmWindowDays,
    answerWithinDays: toInt(d.answerDays),
    publicFloor: s.publicFloor,
    behindAfterDays: s.behindAfterDays,
    commentWindowDays: s.commentWindowDays,
    closesOn: s.closesOn,
    extendedTo: s.extendedTo,
    tokensPerUnit: rate.ok ? rate.rate : null,
    publicBasis: s.publicBasis,
    publicTallies: s.publicTallies,
    lotAssignment: s.lotAssignment,
    assignmentCriteria: s.assignmentCriteria,
    disclaimer: d.disclaimer.trim() || null,
    ackText: d.ackText.trim() || null,
    investorUrl: board.campaign.investorUrl,
    test: d.test,
    partWorked: d.partWorked,
  };
}

// ── Settings (ROOM-2) ───────────────────────────────────────────────────────

export function SettingsPart(props: PartProps) {
  const { token, board, fig, w, reload, go } = props;
  const { t } = useLingui();
  const cashRefusal = board.campaign.cashRefusal;
  const [d, setD] = useState<Draft>(() => draftOf(board));
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  useEffect(() => setD(draftOf(board)), [board]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((was) => ({ ...was, [k]: v }));
  const next = useMemo(() => settingsOf(d, board.settings), [d, board.settings]);
  const liveProblems = useMemo(() => settingsProblems(next), [next]);
  const derived = effectiveTargets({ ...next, targets: { ...next.targets, valueMinor: null } });
  // K20 (d), K21: the cap on one part is ten times the largest live place minimum unless the village raised it through
  // its own setting. The room reads it and never writes it.
  const capFormula = partValueCapMinor({ ...next, partValueCapWhole: null });
  const capNow = partValueCapMinor(next);
  const capRaised = capNow > capFormula;
  const rateRead = readRate(d.tokensPerUnit);
  const exact = rateRead.ok ? rateFraction(rateRead.rate) : null;
  const rateExact = exact === null ? null : exact.den === BigInt(1) ? exact.num.toString() : `${exact.num.toString()}/${exact.den.toString()}`;
  const save = async () => {
    setBusy(true);
    setSaid(null);
    const r = await saveCampaign(token, board.campaign.id, bodyOf(d, board));
    setBusy(false);
    if (r.ok) {
      setSaid({ text: t({ message: "Saved. The room reads the campaign again.", context: "the Store, Crowdpool: settings saved" }) });
      reload();
    } else {
      const field = typeof r.extra.field === "string" ? r.extra.field : null;
      setSaid({ text: r.code === "BAD_BODY" && field ? t({ message: `The server could not read the field ${field}. Nothing was saved.`, context: "the Store, Crowdpool: settings refused, by field" }) : w.pressRefused(r.code, r.message), alert: true });
    }
  };
  const money = (k: "valuePerSeat" | "minCash" | "valueTarget" | "cashTarget" | "valueFloor" | "cashFloor", id: string, label: string, hint?: string) => (
    <Labelled label={label}>
      <input id={id} className={FIELD} inputMode="decimal" value={d[k]} onChange={(e) => set(k, e.target.value)} data-crowdpool-setting={k} />
      {hint ? <span className={HINT}>{hint}</span> : null}
    </Labelled>
  );
  const whole = (k: "seats" | "confirmDays" | "answerDays" | "publicFloor" | "behindDays" | "commentDays" | "maxYears" | "minRoleYears", id: string, label: string, hint?: string) => (
    <Labelled label={label}>
      <input id={id} className={FIELD} inputMode="decimal" value={d[k]} onChange={(e) => set(k, e.target.value)} data-crowdpool-setting={k} />
      {hint ? <span className={HINT}>{hint}</span> : null}
    </Labelled>
  );
  const basisWords: Record<PublicBasis, string> = {
    shortlisted: t({ message: "The shortlist", context: "the Store, Crowdpool: the public basis" }),
    confirmed: t({ message: "Confirmed offers", context: "the Store, Crowdpool: the public basis" }),
  };
  return (
    <section className="space-y-6" aria-labelledby="cp-settings-h" data-crowdpool-settings="">
      <h3 id="cp-settings-h" tabIndex={-1} className="font-display text-xl text-card-foreground">{t({ message: "Settings and targets", context: "the Store, Crowdpool: a section" })}</h3>

      <LaunchChecklist {...props} />

      <div className={`${CARD} space-y-3`} data-crowdpool-problems={fig.problems.length}>
        {fig.problems.length === 0 ? (
          <p className="text-sm text-foreground">{t({ message: "Every setting is whole. The campaign can take offers.", context: "the Store, Crowdpool: no blank settings" })}</p>
        ) : (
          <>
            <p className="text-sm font-semibold text-foreground">{t({ message: "The campaign takes no offers until these are set:", context: "the Store, Crowdpool: blank settings, the heading" })}</p>
            <ul className="space-y-2">
              {fig.problems.map((p) => (
                <li key={p} className="flex flex-wrap items-center justify-between gap-3" data-crowdpool-problem={p}>
                  <span className="text-sm text-foreground">{w.problem[p].line}</span>
                  <button type="button" className={BTN_SECONDARY} onClick={() => go(PROBLEM_PART[p], PROBLEM_FIELD[p])} data-crowdpool-problem-door={p}>
                    {w.problem[p].door}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <RolesCard token={props.token} w={props.w} />
      <MoneySwitches {...props} />

      <div className={`${CARD} space-y-4`}>
        <Labelled label={t({ message: "The campaign's name", context: "the Store, Crowdpool: a setting" })}>
          <MicInput className={FIELD} value={d.title} onChange={(e) => set("title", e.target.value)} maxLength={200} />
        </Labelled>
        <Labelled label={t({ message: "What it is for, in a few lines", context: "the Store, Crowdpool: a setting" })}>
          <KitTextBox className={FIELD} value={d.summary} onChange={(e) => set("summary", e.target.value)} maxLength={4000} />
        </Labelled>
        <fieldset id="cp-field-mode" tabIndex={-1} className="space-y-2">
          <legend className={LABEL}>{t({ message: "How it runs", context: "the Store, Crowdpool: a setting" })}</legend>
          {CAMPAIGN_MODES.map((m) => (
            <label key={m} className="flex items-center gap-3 text-sm text-foreground">
              <input type="radio" className={TICK} name="cp-mode" checked={d.mode === m} onChange={() => set("mode", m)} />
              {w.mode[m]}
            </label>
          ))}
        </fieldset>
        <Labelled label={t({ message: "Currency", context: "the Store, Crowdpool: a setting" })}>
          {/* K56 point 1: settled when the campaign opens; only a draft campaign changes it. */}
          <input id="cp-field-currency" className={FIELD} value={d.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} maxLength={3} autoComplete="off" readOnly={board.campaign.status !== "draft"} aria-readonly={board.campaign.status !== "draft"} data-crowdpool-currency-settled={board.campaign.status !== "draft" ? "" : undefined} />
          <span className={HINT}>
            {board.campaign.status === "draft"
              ? t({ message: "Three letters, as banks write it. Every figure is in this currency. It is settled when the campaign opens.", context: "the Store, Crowdpool: under the currency, a draft campaign (K56)" })
              : t({ message: "Settled when the campaign opened: every figure is in this currency. A campaign in another currency is a new campaign.", context: "the Store, Crowdpool: under the currency, settled (K56)" })}
          </span>
          {/* K60 G3: said while the campaign is set up, since the currency is settled when it opens. No bar to opening. */}
          {cashRefusal ? (
            <span className={HINT} data-crowdpool-cash-refused="">
              {t({ message: `Money in takes no cash in this currency yet: ${cashRefusal}`, context: "the Store, Crowdpool: under the currency, money in's own reason (K60)" })}
            </span>
          ) : null}
        </Labelled>
        {d.mode === "seats" ? (
          <>
            {money("valuePerSeat", "cp-field-value-per-seat", t({ message: "The value each place brings", context: "the Store, Crowdpool: a setting" }))}
            {whole("seats", "cp-field-seats", t({ message: "How many places in the village", context: "the Store, Crowdpool: a setting" }))}
          </>
        ) : (
          <>
            <p className={HINT}>{t({ message: "By lots, each lot's minimum comes from its category or its own price, set in Lots.", context: "the Store, Crowdpool: where lot minimums are set" })}</p>
            <fieldset className="space-y-2" data-crowdpool-setting="lotAssignment">
              <legend className={LABEL}>{t({ message: "How lots are given out", context: "the Store, Crowdpool: a setting" })}</legend>
              {LOT_ASSIGNMENTS.map((a) => (
                <label key={a} className="flex items-center gap-3 text-sm text-foreground">
                  <input type="radio" className={TICK} name="cp-assignment" checked={d.lotAssignment === a} onChange={() => set("lotAssignment", a)} data-crowdpool-assignment={a} />
                  {w.assignment[a]}
                </label>
              ))}
            </fieldset>
            {d.lotAssignment === "steward" ? (
              <Labelled label={t({ message: "The stewards' criteria, published to everyone offering", context: "the Store, Crowdpool: a setting" })}>
                <KitTextBox className={FIELD} value={d.criteria} onChange={(e) => set("criteria", e.target.value)} maxLength={2000} />
              </Labelled>
            ) : null}
          </>
        )}
        {money("minCash", "cp-field-min-cash", t({ message: "Minimum cash per place", context: "the Store, Crowdpool: a setting" }), t({ message: "Zero lets people come without cash. The member page still shows the average cash needed per place.", context: "the Store, Crowdpool: under minimum cash" }))}
        <div className="space-y-1" id="cp-field-part-cap" data-crowdpool-part-cap={capNow} data-crowdpool-cap-formula={capFormula}>
          <span className={LABEL}>{t({ message: "The most one part may count for", context: "the Store, Crowdpool: a setting (K20)" })}</span>
          <p className="text-sm text-foreground">
            {capRaised
              ? t({ message: `${w.money(capNow)}, as the village raised it. The formula would give ${w.money(capFormula)}.`, context: "the Store, Crowdpool: the part cap a village raised (K20, K21)" })
              : t({ message: `${w.money(capNow)}: ten times the largest place minimum.`, context: "the Store, Crowdpool: the part cap by its formula (K20, K21)" })}
          </p>
          <span className={`${HINT} block`}>
            {t({ message: "The village raises it through its own setting, never below the formula; a steward's save here never changes it.", context: "the Store, Crowdpool: who raises the part cap (K21)" })}
          </span>
        </div>
        {whole("maxYears", "cp-field-max-years", t({ message: "The most years any part may take to deliver", context: "the Store, Crowdpool: a setting" }))}
        {whole("minRoleYears", "cp-field-min-role-years", t({ message: "The fewest years a role is offered for", context: "the Store, Crowdpool: a setting" }))}
        {/* K63 point 2: settled when the campaign opens, as the currency is; a lot always counts the part worked. */}
        <fieldset className="space-y-2" data-crowdpool-setting="partWorked">
          <legend className={LABEL}>{t({ message: "When a co-founder leaves partway through a role period", context: "the Store, Crowdpool: a setting (K63)" })}</legend>
          {(["kept", "lost"] as const).map((r) => (
            <label key={r} className="flex items-center gap-3 text-sm text-foreground">
              <input type="radio" className={TICK} name="cp-part-worked" checked={d.partWorked === r} disabled={board.campaign.status !== "draft"} onChange={() => set("partWorked", r)} data-crowdpool-part-worked={r} />
              {r === "kept"
                ? t({ message: "The days they worked in it count", context: "the Store, Crowdpool: an unfinished role period is kept (K63)" })
                : t({ message: "That unfinished period counts for nothing", context: "the Store, Crowdpool: an unfinished role period is lost (K63)" })}
            </label>
          ))}
          <span className={`${HINT} block`}>
            {board.campaign.status === "draft"
              ? t({ message: "Everyone reads it before they confirm. On a lot the days worked always count. It is settled when the campaign opens.", context: "the Store, Crowdpool: under what an unfinished role period counts for, a draft campaign (K63)" })
              : t({ message: "Settled when the campaign opened. On a lot the days worked always count.", context: "the Store, Crowdpool: under what an unfinished role period counts for, settled (K63)" })}
          </span>
        </fieldset>
      </div>

      <div className={`${CARD} space-y-4`}>
        <h4 className="font-semibold text-foreground">{t({ message: "Targets and the floors for accept all", context: "the Store, Crowdpool: a group of settings" })}</h4>
        {money("valueTarget", "cp-field-value-target", t({ message: "Value target", context: "the Store, Crowdpool: a setting" }), t({ message: `Left blank, it is worked out from the places: ${w.money(derived.valueMinor)} now.`, context: "the Store, Crowdpool: under the value target" }))}
        {money("cashTarget", "cp-field-cash-target", t({ message: "Cash target", context: "the Store, Crowdpool: a setting" }))}
        {money("valueFloor", "cp-field-value-floor", t({ message: "Value floor for accept all", context: "the Store, Crowdpool: a setting" }), t({ message: "Left blank, the floor is the target. It may be set lower.", context: "the Store, Crowdpool: under a floor" }))}
        {money("cashFloor", "cp-field-cash-floor", t({ message: "Cash floor for accept all", context: "the Store, Crowdpool: a setting" }), t({ message: "Left blank, the floor is the target. It may be set lower.", context: "the Store, Crowdpool: under a floor" }))}
      </div>

      <div className={`${CARD} space-y-4`}>
        <h4 className="font-semibold text-foreground">{t({ message: "Answers, dates and what the public sees", context: "the Store, Crowdpool: a group of settings" })}</h4>
        {whole("answerDays", "cp-field-answer-days", t({ message: "Days the stewards promise to answer an offer in", context: "the Store, Crowdpool: a setting" }), t({ message: "Said on the campaign page. Blank: no promise.", context: "the Store, Crowdpool: under the answer promise" }))}
        {whole("confirmDays", "cp-field-confirm-days", t({ message: "Days to confirm after accept all", context: "the Store, Crowdpool: a setting" }), t({ message: "After this many days an unconfirmed place goes to the waitlist, in order. Blank: no window.", context: "the Store, Crowdpool: under the confirm window" }))}
        {whole("behindDays", "cp-field-behind-days", t({ message: "Days past due before a part reads as behind", context: "the Store, Crowdpool: a setting" }), t({ message: "Behind starts a talk: one task for a steward and one kind note. Nothing else changes.", context: "the Store, Crowdpool: under the behind point" }))}
        {whole("commentDays", "cp-field-comment-days", t({ message: "Days members may comment on the shortlist before accept all", context: "the Store, Crowdpool: a setting" }), t({ message: "Blank: no comment window.", context: "the Store, Crowdpool: under the comment window" }))}
        <div id="cp-field-close-date" tabIndex={-1} className="grid gap-4 sm:grid-cols-2">
          <Labelled label={t({ message: "Offers close on", context: "the Store, Crowdpool: a setting" })}>
            <input type="date" className={FIELD} value={d.closesOn} onChange={(e) => set("closesOn", e.target.value)} />
          </Labelled>
          <Labelled label={t({ message: "One announced extension", context: "the Store, Crowdpool: a setting" })}>
            <input type="date" className={FIELD} value={d.extendedTo} onChange={(e) => set("extendedTo", e.target.value)} />
          </Labelled>
        </div>
        <fieldset className="space-y-2" data-crowdpool-setting="publicTallies">
          <legend className={LABEL}>{t({ message: "Which tallies anyone may see", context: "the Store, Crowdpool: a setting" })}</legend>
          {TALLY_TIERS.map((k) => (
            <label key={k} className="flex items-center gap-3 text-sm text-foreground">
              <input type="checkbox" className={TICK} checked={d.publicTallies[k]} onChange={(e) => set("publicTallies", { ...d.publicTallies, [k]: e.target.checked })} data-crowdpool-public-tally={k} />
              {w.tier[k].name}
            </label>
          ))}
          <span className={HINT}>{t({ message: "Offered and confirmed show in public unless the village keeps them in admin; shortlisted and delivered stay in admin unless the village shows them.", context: "the Store, Crowdpool: under the public tallies" })}</span>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className={LABEL}>{t({ message: "Public lines count from", context: "the Store, Crowdpool: a setting" })}</legend>
          {(["shortlisted", "confirmed"] as const).map((b) => (
            <label key={b} className="flex items-center gap-3 text-sm text-foreground">
              <input type="radio" className={TICK} name="cp-basis" checked={d.publicBasis === b} onChange={() => set("publicBasis", b)} />
              {basisWords[b]}
            </label>
          ))}
        </fieldset>
        {whole("publicFloor", "cp-field-public-floor", t({ message: "Fewest offers before a tally shows its totals in public", context: "the Store, Crowdpool: a setting" }), t({ message: "Below it the public sees the count alone, so nobody's figures can be read off a total.", context: "the Store, Crowdpool: under the public floor" }))}
        <Labelled label={t({ message: "Village equity per unit of value delivered", context: "the Store, Crowdpool: a setting" })}>
          {/* textbox-ok: a token rate, digits with a point, a slash or the word per (16.06, 2/3, 2 per 3); a figure, never words */}
          <input id="cp-field-rate" className={FIELD} autoComplete="off" spellCheck={false} value={d.tokensPerUnit} onChange={(e) => set("tokensPerUnit", e.target.value)} data-crowdpool-setting="tokensPerUnit" />
          {rateRead.ok && rateExact ? (
            <span className={`${HINT} block`} data-crowdpool-rate-read={rateExact}>
              {next.currency
                ? t({ message: `Read exactly as ${rateExact} village equity per ${next.currency}.`, context: "the Store, Crowdpool: the token rate as the contract reads it (v1.2.4)" })
                : t({ message: `Read exactly as ${rateExact} village equity per whole unit of the currency.`, context: "the Store, Crowdpool: the token rate as the contract reads it, no currency yet (v1.2.4)" })}
            </span>
          ) : null}
          {!rateRead.ok ? (
            <span className="block text-sm text-destructive" role="alert" data-crowdpool-rate-unreadable="">
              {t({ message: "Write a decimal such as 16.06, or a fraction such as 2/3 or 2 per 3.", context: "the Store, Crowdpool: a token rate the room cannot read (v1.2.4)" })}
            </span>
          ) : null}
          <span className={`${HINT} block`}>{t({ message: "Blank until the village sets it, and nothing issues until then. Village equity comes only on delivery. A fraction is kept exactly, so 2/3 never lands one short.", context: "the Store, Crowdpool: under the token rate" })}</span>
        </Labelled>
        <Labelled label={t({ message: "The co-founder line on every crowdpool page", context: "the Store, Crowdpool: a setting" })}>
          <KitTextBox className={FIELD} value={d.disclaimer} onChange={(e) => set("disclaimer", e.target.value)} maxLength={600} />
          <span className={HINT}>{t({ message: "Blank uses the platform's words: crowdpooling is for people joining as co-founders, and anyone investing uses the investor route.", context: "the Store, Crowdpool: under the disclaimer" })}</span>
        </Labelled>
        <Labelled label={t({ message: "The words each person acknowledges before the crowdpool page opens", context: "the Store, Crowdpool: a setting (R32)" })}>
          <KitTextBox className={FIELD} value={d.ackText} onChange={(e) => set("ackText", e.target.value)} maxLength={2000} />
          <span className={HINT}>{t({ message: "Blank uses the platform's words. Changing them asks everyone to acknowledge the new version.", context: "the Store, Crowdpool: under the acknowledgement words" })}</span>
        </Labelled>
      </div>

      <div className="space-y-2">
        {liveProblems.length ? (
          <p className={HINT} data-crowdpool-live-problems={liveProblems.length}>
            {t({ message: plural(liveProblems.length, { one: "As typed, # setting is still blank or unreadable. Saving keeps it so; the campaign stays closed to offers until it is set.", other: "As typed, # settings are still blank or unreadable. Saving keeps them so; the campaign stays closed to offers until they are set." }), context: "the Store, Crowdpool: blank settings while typing" })}
          </p>
        ) : null}
        {/* Each blank by name, with a door to its own field, so the count above is never a search. */}
        {liveProblems.length ? (
          <ul className="space-y-2" data-crowdpool-live-problem-list="">
            {liveProblems.map((p) => (
              <li key={p} className="flex flex-wrap items-center justify-between gap-3" data-crowdpool-live-problem={p}>
                <span className="text-sm text-foreground">{w.problem[p].line}</span>
                {/* A door only to a field on this form: one that opened Lots would throw away what is typed here. */}
                {PROBLEM_PART[p] === "settings" ? (
                  <button type="button" className={BTN_SECONDARY} onClick={() => go("settings", PROBLEM_FIELD[p])}>
                    {w.problem[p].door}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <KitAct
          kind="everyday"
          does={t({ message: "Saves the campaign's settings. A lot's minimum or category changed after acceptance asks the person to confirm again.", context: "the Store, Crowdpool: what saving settings does" })}
          told={t({ message: "Nobody is told by this save.", context: "the Store, Crowdpool: who is told" })}
          line={t({ message: "Saves the settings. Nobody is told.", context: "the Store, Crowdpool: saving settings, one line" })}
        >
          <button type="button" className={BTN_PRIMARY} disabled={busy || !rateRead.ok} onClick={() => void save()} data-crowdpool-save-settings="">
            {t({ message: "Save the settings", context: "the Store, Crowdpool: a button" })}
          </button>
        </KitAct>
        <SaidLine said={said} />
      </div>

      <TestMark d={d} set={set} offersHeld={board.offers.length} shared={board.campaign.shared === true} />
      {/* K46 (e): offered to whoever holds `operator.recover` (ENGINE's route asks it); unknown keys hide nothing. */}
      {board.you.admin !== false && isTestCampaign(board.settings) ? <RemoveTestCampaign {...props} /> : null}

      <AgreementBox {...props} />
    </section>
  );
}

// ── The launch checklist (R23, R33, Q20) ────────────────────────────────────

function LaunchChecklist({ token, board, fig, w, reload, go }: PartProps) {
  const { t } = useLingui();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const zone = board.campaign.timeZone;
  const approvals = board.settings.approvals;
  const approvalsWho = !approvals ? "" : approvals.recordedBy === board.you.id ? t({ message: "you", context: "the Store, Crowdpool: who recorded a note, the reader" }) : t({ message: "another steward", context: "the Store, Crowdpool: who recorded a note, someone else" });
  const drafts = fig.lots.filter((l) => l.draft).length;
  const confirmedLots = fig.lots.filter((l) => !l.draft).length;
  const lotsOk = board.settings.mode !== "lots" || (confirmedLots > 0 && drafts === 0);
  const agreement = board.campaign.agreement;
  const record = async () => {
    setBusy(true);
    setSaid(null);
    const r = await recordApprovals(token, board.campaign.id, note.trim());
    setBusy(false);
    if (r.ok) {
      setNote("");
      reload();
    } else setSaid({ text: r.status === 404 && !r.code ? t({ message: "This village's server does not record approvals yet. Nothing changed.", context: "the Store, Crowdpool: the approvals route not built yet" }) : w.pressRefused(r.code, r.message), alert: true });
  };
  const status = board.campaign.status;
  // A campaign that has accepted takes no new offer until a steward opens it again; the same checks hold the press.
  const shut = status === "draft" || status === "closed" || status === "accepting";
  const openable = shut && fig.problems.length === 0 && fig.open.ok && lotsOk;
  const move = async (to: "open" | "closed") => {
    setBusy(true);
    setSaid(null);
    const r = await moveCampaign(token, board.campaign.id, to);
    setBusy(false);
    if (r.ok) reload();
    else setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
  };
  const firstProblem = fig.problems[0];
  const step = (ok: boolean, key: string, words: string, door?: { label: string; onOpen: () => void }) => (
    <li className="flex flex-wrap items-center justify-between gap-3" data-crowdpool-launch-step={key} data-done={ok ? "yes" : "no"}>
      <span className="text-sm text-foreground">
        <span className={CHIP_SOFT}>{ok ? t({ message: "Done", context: "the Store, Crowdpool: a launch step done" }) : t({ message: "Not yet", context: "the Store, Crowdpool: a launch step to do" })}</span> {words}
      </span>
      {!ok && door ? (
        <button type="button" className={BTN_SECONDARY} onClick={door.onOpen}>
          {door.label}
        </button>
      ) : null}
    </li>
  );
  return (
    <div className={`${CARD} space-y-4`} data-crowdpool-launch="">
      <h4 className="font-semibold text-foreground">{t({ message: "Before offers open", context: "the Store, Crowdpool: the launch checklist" })}</h4>
      <ol className="space-y-2">
        {step(fig.problems.length === 0, "settings", t({ message: "Every setting is whole.", context: "the Store, Crowdpool: a launch step" }), firstProblem ? { label: w.problem[firstProblem].door, onOpen: () => go(PROBLEM_PART[firstProblem], PROBLEM_FIELD[firstProblem]) } : undefined)}
        {board.settings.mode === "lots"
          ? step(
              lotsOk,
              "lots",
              drafts > 0
                ? t({ message: plural(drafts, { one: "The lots are confirmed. # drafted lot waits for a steward.", other: "The lots are confirmed. # drafted lots wait for a steward." }), context: "the Store, Crowdpool: a launch step with drafts waiting" })
                : t({ message: "The lots are confirmed.", context: "the Store, Crowdpool: a launch step" }),
              { label: t({ message: "Open the lots", context: "the Store, Crowdpool: the door to the lots" }), onOpen: () => go("lots") },
            )
          : null}
        {step(
          !!approvals,
          "approvals",
          approvals ? t({ message: `Approvals are in place: recorded by ${approvalsWho} on ${whenText(approvals.recordedAt, zone, w.locale)}. "${approvals.note}"`, context: "the Store, Crowdpool: the approvals record (R33)" }) : t({ message: "The village's approvals are recorded as in place.", context: "the Store, Crowdpool: a launch step (R33)" }),
        )}
        {step(
          !!agreement,
          "agreement",
          agreement ? t({ message: `The co-founder agreement is written: version ${agreement.version}, ${agreement.title}.`, context: "the Store, Crowdpool: the agreement in force (Q20)" }) : t({ message: "The co-founder agreement people confirm against is written.", context: "the Store, Crowdpool: a launch step (Q20)" }),
          { label: t({ message: "Write it below", context: "the Store, Crowdpool: the door to the agreement" }), onOpen: () => document.getElementById("cp-agreement")?.scrollIntoView({ block: "start" }) },
        )}
      </ol>

      {!approvals ? (
        <div className="space-y-2" id="cp-field-approvals" tabIndex={-1} data-crowdpool-approvals="">
          <p className="text-sm text-foreground">{t({ message: "Each village runs counsel before a crowdpooling campaign. Record here that its approvals are in place: your name, now, and a note saying what was approved and by whom.", context: "the Store, Crowdpool: the approvals step (R33)" })}</p>
          <Labelled label={t({ message: "The note", context: "the Store, Crowdpool: the approvals note" })}>
            <KitTextBox className={FIELD} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} data-crowdpool-approvals-note="" />
          </Labelled>
          <KitAct
            kind="cannot-undo"
            does={t({ message: "Records, in the campaign's log, that the village's approvals are in place: your name, now and this note. Offers can open after it. A later record takes its place; the log keeps every one.", context: "the Store, Crowdpool: what recording approvals does" })}
            told={[t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })]}
          >
            <button type="button" className={BTN_PRIMARY} disabled={busy || note.trim() === ""} onClick={() => void record()} data-crowdpool-approvals-press="">
              {t({ message: "Record that approvals are in place", context: "the Store, Crowdpool: a button" })}
            </button>
          </KitAct>
        </div>
      ) : null}
      {board.campaign.approvalsLog && board.campaign.approvalsLog.length > 1 ? (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-foreground">{t({ message: "Earlier approvals records", context: "the Store, Crowdpool: the approvals log" })}</summary>
          <ul className="space-y-1">
            {board.campaign.approvalsLog.slice(1).map((a) => (
              <li key={a.recordedAt} className={HINT}>
                {a.recordedBy === board.you.id
                  ? t({ message: `Recorded by you, ${whenText(a.recordedAt, zone, w.locale)}: ${a.note}`, context: "the Store, Crowdpool: an earlier approvals record" })
                  : t({ message: `Recorded by another steward, ${whenText(a.recordedAt, zone, w.locale)}: ${a.note}`, context: "the Store, Crowdpool: an earlier approvals record" })}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="space-y-2 border-t border-border pt-3" data-crowdpool-campaign-status={status}>
        <p className="text-sm text-foreground">
          {status === "draft"
            ? t({ message: "The campaign is a draft: it takes no offers and shows nothing in public.", context: "the Store, Crowdpool: a draft campaign" })
            : status === "closed"
              ? t({ message: "The campaign is closed to new offers.", context: "the Store, Crowdpool: a closed campaign" })
              : status === "accepting"
                ? t({ message: "Offers were accepted and wait for each person to confirm. The campaign takes no new offers until you open it again.", context: "the Store, Crowdpool: a campaign that has accepted, which takes no new offer" })
                : t({ message: "The campaign takes offers.", context: "the Store, Crowdpool: an open campaign" })}
        </p>
        {shut && !fig.open.ok ? (
          <p className={HINT} data-crowdpool-open-refused={fig.open.code}>
            {w.open[fig.open.code]}
          </p>
        ) : null}
        {shut ? (
          // The letter to the people who asked to hear goes once, when a draft first opens. Opening again sends nothing,
          // so its card says so.
          <KitAct
            kind={status === "draft" ? "sends" : "lets-in"}
            does={
              status === "accepting"
                ? t({ message: "Takes offers again. The campaign's page takes new offers, and the offers already accepted keep their course.", context: "the Store, Crowdpool: what taking offers again does, after accept all" })
                : status === "closed"
                  ? t({ message: "Opens the campaign for offers again. Its page takes offers from then on.", context: "the Store, Crowdpool: what opening a closed campaign does" })
                  : t({ message: "Opens the campaign for offers. Its page takes offers, and people who asked to hear are told.", context: "the Store, Crowdpool: what opening does" })
            }
            told={
              status === "draft"
                ? [t({ message: "Everyone who asked to hear when offers open, by email.", context: "the Store, Crowdpool: who opening tells" })]
                : [t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })]
            }
          >
            <button type="button" className={BTN_PRIMARY} disabled={busy || !openable} onClick={() => void move("open")} data-crowdpool-open-press="">
              {status === "accepting" ? t({ message: "Take offers again", context: "the Store, Crowdpool: a button, after accept all" }) : t({ message: "Open for offers", context: "the Store, Crowdpool: a button" })}
            </button>
          </KitAct>
        ) : null}
        {status === "draft" || status === "closed" ? null : (
          <KitAct
            kind="everyday"
            does={t({ message: "Closes the campaign to new offers. Offers already in keep their course.", context: "the Store, Crowdpool: what closing does" })}
            told={t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })}
            line={t({ message: "Closes it to new offers. Nobody is told.", context: "the Store, Crowdpool: closing, one line" })}
          >
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void move("closed")} data-crowdpool-close-press="">
              {t({ message: "Close to new offers", context: "the Store, Crowdpool: a button" })}
            </button>
          </KitAct>
        )}
      </div>
      <SaidLine said={said} />
    </div>
  );
}

// ── The money switches (R35, R36) ───────────────────────────────────────────

function MoneySwitches({ token, board, w, reload }: PartProps) {
  const { t } = useLingui();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const [noted, setNoted] = useState(false);
  const on = board.dials.cashTokensOn;
  const held = board.dials.heldRecords ?? (board.deliveries ? board.deliveries.filter((x) => x.held).length : null);
  const voice = board.dials.cashVoicePct ?? board.table.cashVoicePct ?? CASH_VOICE_PCT_DEFAULT;
  // ECON's held count, read only (K13); each count phrase is its own plural, outside the sentence.
  const units = (n: number) => t({ message: plural(n, { one: "# unit", other: "# units" }), context: "the Store, Crowdpool: a count of units" });
  const records = (n: number) => t({ message: plural(n, { one: "# record", other: "# records" }), context: "the Store, Crowdpool: a count of records" });
  const heldUnitsAll = board.dials.heldUnits !== null ? units(board.dials.heldUnits) : null;
  const heldHere = board.dials.campaignHeld ? { records: records(board.dials.campaignHeld.records), units: units(board.dials.campaignHeld.units) } : null;
  const zone = board.campaign.timeZone;
  const latest = board.campaign.approvalsLog?.[0] ?? board.settings.approvals ?? null;
  // K13: no crowdpool route writes the switch. The note goes into the approvals log, then the dial's own page in the
  // Greenhouse turns it on. The door opens once a note is on record from you today, so a reload keeps it open.
  const latestWho = !latest ? "" : latest.recordedBy === board.you.id ? t({ message: "you", context: "the Store, Crowdpool: who recorded a note, the reader" }) : t({ message: "another steward", context: "the Store, Crowdpool: who recorded a note, someone else" });
  const notedToday = noted || (!!latest && latest.recordedBy === board.you.id && dayIn(zone, new Date(latest.recordedAt)) === board.today);
  const recordNote = async () => {
    setBusy(true);
    setSaid(null);
    const r = await recordApprovals(token, board.campaign.id, note.trim());
    setBusy(false);
    if (r.ok) {
      setNote("");
      setNoted(true);
      setSaid({ text: t({ message: "The note is on record. The switch itself is turned on in the Greenhouse.", context: "the Store, Crowdpool: the switch's note recorded (K13)" }) });
      reload();
    } else setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
  };
  const door = (key: string) => (e: { preventDefault: () => void }) => {
    e.preventDefault();
    openAddress(dialDoor(key));
  };
  return (
    <div className={`${CARD} space-y-4`} id="cp-field-cash-switch" tabIndex={-1} data-crowdpool-money-switches="">
      <h4 className="font-semibold text-foreground">{t({ message: "Cash and Voice", context: "the Store, Crowdpool: the money switches" })}</h4>
      <div className="space-y-2" data-crowdpool-cash-switch={on === null ? "unknown" : on ? "on" : "off"}>
        <p className="text-sm text-foreground">
          {on === null
            ? t({ message: "The village's switch for cash tokens could not be read.", context: "the Store, Crowdpool: the legal switch unknown (R35)" })
            : on
              ? t({ message: "On: cash earns village equity and Voice on the day it arrives.", context: "the Store, Crowdpool: the legal switch on (R35)" })
              : t({ message: "Off: cash is recorded and signed off, and its village equity and Voice wait until this is on.", context: "the Store, Crowdpool: the legal switch off (R35)" })}
        </p>
        {latest ? (
          <p className={HINT} data-crowdpool-cash-switch-latest="">
            {t({ message: `The latest approvals note: "${latest.note}", recorded by ${latestWho} on ${whenText(latest.recordedAt, zone, w.locale)}.`, context: "the Store, Crowdpool: the approvals note beside the switch (K13)" })}
          </p>
        ) : null}
        {on === false ? (
          <>
            {held !== null ? (
              <>
              <p className="text-sm text-foreground" data-crowdpool-held-records={held} data-crowdpool-held-units={board.dials.heldUnits ?? ""}>
                {t({ message: plural(held, { one: "Turning it on issues # held record, dated to the day its cash arrived.", other: "Turning it on issues # held records, each dated to the day its cash arrived." }), context: "the Store, Crowdpool: what turning the switch on issues" })}
              </p>
              {board.dials.heldUnits !== null || board.dials.campaignHeld !== null ? (
                <p className={HINT} data-crowdpool-held-campaign={board.dials.campaignHeld ? board.dials.campaignHeld.records : ""}>
                  {heldUnitsAll !== null ? t({ message: `They hold ${heldUnitsAll} in all.`, context: "the Store, Crowdpool: held units in the village (ECON, K13)" }) : ""}
                  {heldHere ? ` ${t({ message: `This campaign: ${heldHere.records}, ${heldHere.units}.`, context: "the Store, Crowdpool: held records and units in this campaign (ECON, K13)" })}` : ""}
                </p>
              ) : null}
              </>
            ) : (
              <p className={HINT}>{t({ message: "How many held records it would issue is not served yet.", context: "the Store, Crowdpool: held count not served" })}</p>
            )}
            <Labelled label={t({ message: "The approvals note for turning it on", context: "the Store, Crowdpool: the switch's note" })}>
              <KitTextBox className={FIELD} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} data-crowdpool-cash-switch-note="" />
            </Labelled>
            <KitAct
              kind="cannot-undo"
              does={t({ message: "Records this note in the campaign's approvals log: your name, now and the note. The switch itself is then turned on in the Greenhouse, by whoever holds that dial.", context: "the Store, Crowdpool: what recording the switch's note does (K13)" })}
              told={[t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })]}
            >
              <button type="button" className={BTN_SECONDARY} disabled={busy || note.trim() === ""} onClick={() => void recordNote()} data-crowdpool-cash-switch-press="">
                {t({ message: "Record the note", context: "the Store, Crowdpool: a button" })}
              </button>
            </KitAct>
            {notedToday ? (
              <a href={dialDoor(CASH_TOKENS_DIAL)} className={BTN_PRIMARY} onClick={door(CASH_TOKENS_DIAL)} data-crowdpool-cash-switch-door="on">
                {t({ message: "Turn it on in the Greenhouse", context: "the Store, Crowdpool: the door to turn the legal switch on (K13)" })}
              </a>
            ) : (
              <p className={HINT} data-crowdpool-cash-switch-door="waits">{t({ message: "Record the note first; then the Greenhouse opens the switch.", context: "the Store, Crowdpool: the switch's door waits for the note (K13)" })}</p>
            )}
          </>
        ) : (
          <a href={dialDoor(CASH_TOKENS_DIAL)} className={LINK_DOOR} onClick={door(CASH_TOKENS_DIAL)} data-crowdpool-cash-switch-door="open">
            {t({ message: "Open the switch in the Greenhouse", context: "the Store, Crowdpool: the door to the legal switch's dial" })}
          </a>
        )}
      </div>
      <div className="space-y-1 border-t border-border pt-3" data-crowdpool-cash-voice={voice}>
        <p className="text-sm text-foreground">{t({ message: `Cash earns Voice at ${voice}% of the work-Voice scale, when its units issue.`, context: "the Store, Crowdpool: the cash Voice percent (R36)" })}</p>
        <a href={dialDoor(CASH_VOICE_DIAL)} className={LINK_DOOR} onClick={door(CASH_VOICE_DIAL)}>
          {t({ message: "Change it in the Greenhouse", context: "the Store, Crowdpool: the door to the cash Voice dial" })}
        </a>
      </div>
      <SaidLine said={said} />
    </div>
  );
}

// ── The co-founder agreement (Q20) ──────────────────────────────────────────

function AgreementBox({ token, board, w, reload }: PartProps) {
  const { t } = useLingui();
  const current = board.campaign.agreement;
  const [title, setTitle] = useState(current?.title ?? "");
  const [body, setBody] = useState(current?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const zone = board.campaign.timeZone;
  const write = async () => {
    setBusy(true);
    setSaid(null);
    const r = await writeAgreement(token, board.campaign.id, title.trim(), body.trim());
    setBusy(false);
    if (r.ok) reload();
    else setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
  };
  return (
    <div className={`${CARD} space-y-3`} id="cp-agreement" data-crowdpool-agreement={current ? current.version : "none"}>
      <h4 className="font-semibold text-foreground">{t({ message: "The co-founder agreement", context: "the Store, Crowdpool: a group" })}</h4>
      <p className="text-sm text-foreground">
        {current
          ? t({ message: `Version ${current.version}, written ${whenText(current.createdAt, zone, w.locale)}. Everyone who confirms accepts the version in force that day; a new version leaves earlier confirmations as they were.`, context: "the Store, Crowdpool: the agreement in force" })
          : t({ message: "No agreement is written yet. People confirm their place by accepting it.", context: "the Store, Crowdpool: no agreement yet" })}
      </p>
      <Labelled label={t({ message: "Its title", context: "the Store, Crowdpool: the agreement's title" })}>
        <MicInput className={FIELD} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
      </Labelled>
      <Labelled label={t({ message: "Its words", context: "the Store, Crowdpool: the agreement's words" })}>
        <KitTextBox className={FIELD} value={body} onChange={(e) => setBody(e.target.value)} maxLength={60000} />
      </Labelled>
      <KitAct
        kind="cannot-undo"
        does={t({ message: "Keeps these words as a new version of the agreement. Each version is kept for good; people confirming from now on accept this one.", context: "the Store, Crowdpool: what writing the agreement does" })}
        told={[t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })]}
      >
        <button type="button" className={BTN_SECONDARY} disabled={busy || !title.trim() || !body.trim()} onClick={() => void write()} data-crowdpool-agreement-press="">
          {current ? t({ message: "Keep as a new version", context: "the Store, Crowdpool: a button" }) : t({ message: "Keep the agreement", context: "the Store, Crowdpool: a button" })}
        </button>
      </KitAct>
      <SaidLine said={said} />
    </div>
  );
}

/**
 * K46: "This is a test campaign". It can be set only while the campaign holds no offer, and then it stays as it is: a
 * test never turns into a real campaign, and a real one is a fresh campaign. Saved with the settings (ENGINE refuses it
 * again with `TEST_MARK_LOCKED`).
 */
function TestMark({ d, set, offersHeld, shared }: { d: Draft; set: <K extends keyof Draft>(k: K, v: Draft[K]) => void; offersHeld: number; shared: boolean }) {
  const { t } = useLingui();
  // The contract's own rule (`testMarkChange`, v1.2.14): the mark moves only while the campaign holds no offer. The room
  // counts the offers it reads (sent ones); ENGINE counts drafts too and refuses with TEST_MARK_LOCKED, worded below.
  const locked = !testMarkChange({ test: d.test }, { test: !d.test }, offersHeld).ok;
  // ENGINE 7f052314: a shared campaign cannot be marked (`TEST_NOT_SHARED`), as a test one is never shared.
  const sharedLock = shared && !d.test;
  return (
    <label className="flex items-start gap-3" data-crowdpool-test-mark={d.test ? "yes" : "no"}>
      <input type="checkbox" className="mt-1" checked={d.test} disabled={locked || sharedLock} onChange={(e) => set("test", e.target.checked)} data-crowdpool-setting="test" />
      <span className="space-y-1">
        <span className={`${LABEL} block`}>{t({ message: "This is a test campaign", context: "the Store, Crowdpool: a setting (K46)" })}</span>
        <span className={`${HINT} block`} data-crowdpool-test-mark-hint="">
          {sharedLock && !locked
            ? t({ message: "It is shared on the hub, so it cannot become a test campaign.", context: "the Store, Crowdpool: the test mark on a shared campaign (K46)" })
            : locked
            ? d.test
              ? t({ message: "It holds offers, so it stays a test campaign.", context: "the Store, Crowdpool: the test mark, locked on (K46)" })
              : t({ message: "It holds offers, so it cannot become a test campaign. A test is a fresh campaign.", context: "the Store, Crowdpool: the test mark, locked off (K46)" })
            : t({ message: "A test campaign never moves value and never reaches the hub, and an admin can remove it whole when the test is done. It can be set only before the campaign holds an offer; then it stays as it is.", context: "the Store, Crowdpool: under the test mark (K46)" })}
        </span>
      </span>
    </label>
  );
}

/**
 * K46 (e): an admin removes a test campaign and everything in it, its slug typed to confirm, on ENGINE's route. ENGINE
 * refuses if anything from it ever reached a ledger (`TEST_REACHED_LEDGER`), and the room says so in words.
 */
function RemoveTestCampaign({ token, board, w, onRemoved }: PartProps) {
  const { t } = useLingui();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const slug = board.campaign.slug;
  const press = async () => {
    setBusy(true);
    setSaid(null);
    const r = await removeTestCampaign(token, board.campaign.id, typed.trim());
    setBusy(false);
    if (r.ok) onRemoved?.();
    else if (r.status === 403) setSaid({ text: t({ message: "Only an admin removes a test campaign.", context: "the Store, Crowdpool: removing a test campaign refused for want of admin (K46)" }), alert: true });
    else {
      // ENGINE bc31a99b: a ledger refusal says what stood, by the part of each `what` item before ":".
      const stood = r.code === "TEST_REACHED_LEDGER" ? w.removalStood(r.extra.what) : null;
      const refused = w.pressRefused(r.code, r.message);
      setSaid({ text: stood === null ? refused : `${refused} ${stood}`, alert: true });
    }
  };
  return (
    <section className={`${CARD} space-y-3`} aria-labelledby="cp-remove-test-h" data-crowdpool-remove-test="">
      <h4 id="cp-remove-test-h" className="font-semibold text-foreground">{t({ message: "Remove this test campaign and everything in it", context: "the Store, Crowdpool: a heading (K46)" })}</h4>
      <p className="text-sm text-foreground">
        {t({ message: "What goes: every offer, delivery, money-in record, letter waiting, job and lot of this campaign. It cannot be undone, and it is refused if anything from it ever reached a ledger.", context: "the Store, Crowdpool: what removing a test campaign takes (K46)" })}
      </p>
      <label className="block max-w-md space-y-1">
        <span className={LABEL}>{t({ message: `Type ${slug} to confirm`, context: "the Store, Crowdpool: the removal's confirmation (K46)" })}</span>
        <input /* textbox-ok: the campaign's slug, typed exactly to confirm a removal; voice would not spell it */ className={FIELD} autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} data-crowdpool-remove-test-confirm="" />
      </label>
      <KitAct
        kind="cannot-undo"
        does={t({ message: "Removes this test campaign and everything in it. It cannot be undone.", context: "the Store, Crowdpool: what removing a test campaign does (K46)" })}
        told={[t({ message: "The room tells nobody.", context: "the Store, Crowdpool: who removing a test campaign tells (K46)" })]}
      >
        <button type="button" className={BTN_SECONDARY} disabled={busy || typed.trim() !== slug} onClick={() => void press()} data-crowdpool-remove-test-press="">
          {t({ message: "Remove this test campaign and everything in it", context: "the Store, Crowdpool: a button (K46)" })}
        </button>
      </KitAct>
      <SaidLine said={said} />
    </section>
  );
}
