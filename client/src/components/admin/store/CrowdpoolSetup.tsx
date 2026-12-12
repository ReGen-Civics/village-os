/**
 * THE CROWDPOOL ROOM'S SETUP: starting a campaign, its settings and targets (ROOM-2), and its lots (ROOM-3's table,
 * R23's masterplan, Q19's CSV import with a dry run).
 *
 * SETTINGS. The steward edits a copy of the campaign's `CampaignSettings` and value table; `settingsProblems` (the
 * contract's) names every blank in words, live as they type and again on the saved campaign, each with a door that
 * opens its field. A blank campaign takes no offers (the contract fails closed).
 *
 * LOTS. The masterplan is the map's own: `MasterplanCard` (components/map/MapSlate.tsx), the one upload behind the
 * map's route and power (`map.edit`), used here unchanged, so the village keeps one plan and the founder's agent reads
 * the same file. The lots come from it through a CSV, sent to ENGINE's import as a dry run first and kept only by a
 * person's press. The founder's own agent may write that CSV from the masterplan, as it drafts the map; a person
 * still reads the dry run and keeps it.
 */
import { useEffect, useMemo, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { KitAct } from "@/components/kit/KitAct";
import { KitTextBox } from "@/components/kit/textBox";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, FIELD, HINT, LABEL, TICK } from "@/components/journey/look";
import { MasterplanCard } from "@/components/map/MapSlate";
import { minorDigits } from "@shared/seatSettings";
import { CAMPAIGN_MODES, type CampaignMode, type CampaignSettings, type PublicBasis, type ValueTable } from "@shared/crowdpool/model";
import { settingsProblems } from "@shared/crowdpool/checks";
import { effectiveTargets } from "@shared/crowdpool/value";
import { ModuleOff } from "./ModuleOffNote";
import { CROWDPOOL_ROUTES, getJson, importLots, isMasterplan, saveCampaign, startCampaign, type Got, type LotImport, type MasterplanSeen } from "./CrowdpoolApi";
import { PROBLEM_FIELD, PROBLEM_PART, whenText } from "./CrowdpoolWords";
import type { PartProps } from "./CrowdpoolRoom";

type Said = { text: string; alert?: boolean } | null;

function SaidLine({ said, id }: { said: Said; id?: string }) {
  if (!said) return null;
  return (
    <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"} data-crowdpool-said={id ?? ""}>
      {said.text}
    </p>
  );
}

// ── Starting a campaign ─────────────────────────────────────────────────────

export function StartCampaign({ token, onStarted }: { token: string; onStarted: () => void }) {
  const { t } = useLingui();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const slugOk = /^[a-z0-9][a-z0-9-]{1,78}$/.test(slug);
  const start = async () => {
    setBusy(true);
    setSaid(null);
    const r = await startCampaign(token, { title: title.trim(), slug });
    setBusy(false);
    if (r.ok) onStarted();
    else setSaid({ text: r.message || t({ message: "The campaign was not started. Nothing changed.", context: "the Store, Crowdpool: starting a campaign failed" }), alert: true });
  };
  return (
    <section className={`${CARD} space-y-4`} aria-labelledby="cp-start-h" data-crowdpool-start="">
      <h3 id="cp-start-h" className="font-display text-xl text-card-foreground">{t({ message: "No campaign yet", context: "the Store, Crowdpool: the room with no campaign" })}</h3>
      <p className="text-sm text-foreground">
        {t({ message: "Start the village's crowdpool here. It starts blank and takes no offers until its settings are whole: the currency, how it runs, the minimums and the targets.", context: "the Store, Crowdpool: starting a campaign" })}
      </p>
      <label className="block space-y-1">
        <span className={LABEL}>{t({ message: "Its name", context: "the Store, Crowdpool: a campaign's title" })}</span>
        <MicInput className={FIELD} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </label>
      <label className="block space-y-1">
        <span className={LABEL}>{t({ message: "Its address on the site", context: "the Store, Crowdpool: a campaign's slug" })}</span>
        {/* textbox-ok: a slug, lowercase letters, digits and hyphens; voice has nothing to say here */}
        <input className={FIELD} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} autoComplete="off" spellCheck={false} maxLength={80} />
        <span className={HINT}>{t({ message: `The campaign page opens at /crowdpool/${slug || "..."}. Lowercase letters, digits and hyphens.`, context: "the Store, Crowdpool: under the slug" })}</span>
      </label>
      <KitAct
        kind="everyday"
        does={t({ message: "Starts a blank campaign. It takes no offers and shows nothing in public until its settings are whole and it is opened.", context: "the Store, Crowdpool: what starting a campaign does" })}
        told={t({ message: "Nobody is told.", context: "the Store, Crowdpool: who is told" })}
        line={t({ message: "Starts it blank. Nobody is told.", context: "the Store, Crowdpool: starting a campaign, one line" })}
      >
        <button type="button" className={BTN_PRIMARY} disabled={busy || !title.trim() || !slugOk} onClick={() => void start()} data-crowdpool-start-press="">
          {t({ message: "Start the campaign", context: "the Store, Crowdpool: a button" })}
        </button>
      </KitAct>
      <SaidLine said={said} />
    </section>
  );
}

// ── Settings (ROOM-2) ───────────────────────────────────────────────────────

/** A whole-unit figure as typed, to minor units; blank is null; anything unreadable is NaN, which the contract refuses. PURE. */
export function toMinor(text: string, currency: string): number | null {
  const s = text.trim().replace(/[,\s]/g, "");
  if (s === "") return null;
  if (!/^\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Math.round(Number(s) * 10 ** minorDigits(currency || undefined));
}
export const fromMinor = (minor: number | null, currency: string): string => (minor === null ? "" : String(minor / 10 ** minorDigits(currency || undefined)));
const toInt = (text: string): number | null => (text.trim() === "" ? null : /^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);
const toNum = (text: string): number | null => (text.trim() === "" ? null : /^\d+(\.\d+)?$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);

interface Draft {
  title: string;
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
  publicBasis: PublicBasis;
  publicFloor: string;
  behindDays: string;
  tieBreak: boolean;
  commentDays: string;
  closesOn: string;
  extendedTo: string;
  tokensPerUnit: string;
  disclaimer: string;
}

function draftOf(title: string, s: CampaignSettings, table: ValueTable, disclaimer: string | null): Draft {
  const c = s.currency;
  const n = (v: number | null) => (v === null ? "" : String(v));
  return {
    title,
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
    publicBasis: s.publicBasis,
    publicFloor: n(s.publicFloor),
    behindDays: n(s.behindAfterDays),
    tieBreak: s.completionTieBreak,
    commentDays: n(s.commentWindowDays),
    closesOn: s.closesOn ?? "",
    extendedTo: s.extendedTo ?? "",
    tokensPerUnit: n(table.tokensPerUnit),
    disclaimer: disclaimer ?? "",
  };
}

/** The draft as the contract's settings, keeping the lots and categories as they are (they change in Lots). PURE. */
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
    behindAfterDays: toInt(d.behindDays),
    completionTieBreak: d.tieBreak,
    commentWindowDays: toInt(d.commentDays),
    closesOn: d.closesOn.trim() || null,
    extendedTo: d.extendedTo.trim() || null,
  };
}

export function SettingsPart({ token, board, fig, w, reload, go }: PartProps) {
  const { t } = useLingui();
  const [d, setD] = useState<Draft>(() => draftOf(board.campaign.title, board.settings, board.table, board.campaign.disclaimer));
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  useEffect(() => setD(draftOf(board.campaign.title, board.settings, board.table, board.campaign.disclaimer)), [board]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((was) => ({ ...was, [k]: v }));
  const next = useMemo(() => settingsOf(d, board.settings), [d, board.settings]);
  const liveProblems = useMemo(() => settingsProblems(next), [next]);
  const derived = effectiveTargets({ ...next, targets: { ...next.targets, valueMinor: null } });
  const rate = toNum(d.tokensPerUnit);
  const save = async () => {
    setBusy(true);
    setSaid(null);
    const table: ValueTable = { ...board.table, tokensPerUnit: rate !== null && Number.isFinite(rate) && rate > 0 ? rate : null };
    const r = await saveCampaign(token, board.campaign.id, { settings: next, table, title: d.title.trim(), disclaimer: d.disclaimer.trim() || null });
    setBusy(false);
    if (r.ok) {
      setSaid({ text: t({ message: "Saved. The room reads the campaign again.", context: "the Store, Crowdpool: settings saved" }) });
      reload();
    } else setSaid({ text: r.message || t({ message: "The settings were not saved. Nothing changed.", context: "the Store, Crowdpool: settings not saved" }), alert: true });
  };
  const money = (k: "valuePerSeat" | "minCash" | "valueTarget" | "cashTarget" | "valueFloor" | "cashFloor", id: string, label: string, hint?: string) => (
    <label className="block space-y-1">
      <span className={LABEL}>{label}</span>
      <input id={id} className={FIELD} inputMode="decimal" value={d[k]} onChange={(e) => set(k, e.target.value)} data-crowdpool-setting={k} />
      {hint ? <span className={HINT}>{hint}</span> : null}
    </label>
  );
  const whole = (k: "seats" | "confirmDays" | "publicFloor" | "behindDays" | "commentDays" | "maxYears" | "minRoleYears" | "tokensPerUnit", id: string, label: string, hint?: string) => (
    <label className="block space-y-1">
      <span className={LABEL}>{label}</span>
      <input id={id} className={FIELD} inputMode="decimal" value={d[k]} onChange={(e) => set(k, e.target.value)} data-crowdpool-setting={k} />
      {hint ? <span className={HINT}>{hint}</span> : null}
    </label>
  );
  return (
    <section className="space-y-6" aria-labelledby="cp-settings-h" data-crowdpool-settings="">
      <h3 id="cp-settings-h" className="font-display text-xl text-card-foreground">{t({ message: "Settings and targets", context: "the Store, Crowdpool: a section" })}</h3>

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

      <div className={`${CARD} space-y-4`}>
        <label className="block space-y-1">
          <span className={LABEL}>{t({ message: "The campaign's name", context: "the Store, Crowdpool: a setting" })}</span>
          <MicInput className={FIELD} value={d.title} onChange={(e) => set("title", e.target.value)} maxLength={120} />
        </label>
        <fieldset id="cp-field-mode" tabIndex={-1} className="space-y-2">
          <legend className={LABEL}>{t({ message: "How it runs", context: "the Store, Crowdpool: a setting" })}</legend>
          {CAMPAIGN_MODES.map((m) => (
            <label key={m} className="flex items-center gap-3 text-sm text-foreground">
              <input type="radio" className={TICK} name="cp-mode" checked={d.mode === m} onChange={() => set("mode", m)} />
              {w.mode[m]}
            </label>
          ))}
        </fieldset>
        <label className="block space-y-1">
          <span className={LABEL}>{t({ message: "Currency", context: "the Store, Crowdpool: a setting" })}</span>
          <input id="cp-field-currency" className={FIELD} value={d.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} maxLength={3} autoComplete="off" />
          <span className={HINT}>{t({ message: "Three letters, as banks write it. Every figure is in this currency.", context: "the Store, Crowdpool: under the currency" })}</span>
        </label>
        {d.mode === "seats" ? (
          <>
            {money("valuePerSeat", "cp-field-value-per-seat", t({ message: "The value each seat brings", context: "the Store, Crowdpool: a setting" }) /* voice-ok: R10, a seat is a place in the village, never a role */)}
            {whole("seats", "cp-field-seats", t({ message: "How many seats", context: "the Store, Crowdpool: a setting" }) /* voice-ok: R10, a seat is a place in the village, never a role */)}
          </>
        ) : (
          <p className={HINT}>{t({ message: "By lots, each lot's minimum comes from its category or its own price, set in Lots.", context: "the Store, Crowdpool: where lot minimums are set" })}</p>
        )}
        {money("minCash", "cp-field-min-cash", t({ message: "Minimum cash per place", context: "the Store, Crowdpool: a setting" }), t({ message: "Zero lets people come without cash. The member page still shows the average cash needed per place.", context: "the Store, Crowdpool: under minimum cash" }))}
        {whole("maxYears", "cp-field-max-years", t({ message: "The most years any part may take to deliver", context: "the Store, Crowdpool: a setting" }))}
        {whole("minRoleYears", "cp-field-min-role-years", t({ message: "The fewest years a role is offered for", context: "the Store, Crowdpool: a setting" }))}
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
        {whole("confirmDays", "cp-field-confirm-days", t({ message: "Days to confirm after accept all", context: "the Store, Crowdpool: a setting" }), t({ message: "After this many days an unconfirmed place goes to the waitlist, in order. Blank: no window.", context: "the Store, Crowdpool: under the confirm window" }))}
        {whole("behindDays", "cp-field-behind-days", t({ message: "Days past due before a part reads as behind", context: "the Store, Crowdpool: a setting" }), t({ message: "Behind starts a talk: one task for a steward and one kind note. Nothing else changes.", context: "the Store, Crowdpool: under the behind point" }))}
        {whole("commentDays", "cp-field-comment-days", t({ message: "Days members may comment on the shortlist before accept all", context: "the Store, Crowdpool: a setting" }), t({ message: "Blank: no comment window.", context: "the Store, Crowdpool: under the comment window" }))}
        <div id="cp-field-close-date" tabIndex={-1} className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className={LABEL}>{t({ message: "Offers close on", context: "the Store, Crowdpool: a setting" })}</span>
            <input type="date" className={FIELD} value={d.closesOn} onChange={(e) => set("closesOn", e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className={LABEL}>{t({ message: "One announced extension", context: "the Store, Crowdpool: a setting" })}</span>
            <input type="date" className={FIELD} value={d.extendedTo} onChange={(e) => set("extendedTo", e.target.value)} />
          </label>
        </div>
        <fieldset className="space-y-2">
          <legend className={LABEL}>{t({ message: "Public lines count from", context: "the Store, Crowdpool: a setting" })}</legend>
          {(["shortlisted", "confirmed"] as const).map((b) => (
            <label key={b} className="flex items-center gap-3 text-sm text-foreground">
              <input type="radio" className={TICK} name="cp-basis" checked={d.publicBasis === b} onChange={() => set("publicBasis", b)} />
              {b === "shortlisted" ? t({ message: "The shortlist", context: "the Store, Crowdpool: the public basis" }) : t({ message: "Confirmed offers", context: "the Store, Crowdpool: the public basis" })}
            </label>
          ))}
        </fieldset>
        {whole("publicFloor", "cp-field-public-floor", t({ message: "Fewest offers before a tally shows its totals in public", context: "the Store, Crowdpool: a setting" }), t({ message: "Below it the public sees the count alone, so nobody's figures can be read off a total.", context: "the Store, Crowdpool: under the public floor" }))}
        <label className="flex items-center gap-3 text-sm text-foreground">
          <input type="checkbox" className={TICK} checked={d.tieBreak} onChange={(e) => set("tieBreak", e.target.checked)} />
          {t({ message: "When two offers rank one lot alike, the one complete first comes first", context: "the Store, Crowdpool: a setting" })}
        </label>
        {whole("tokensPerUnit", "cp-field-rate", t({ message: "Tokens per unit of value delivered", context: "the Store, Crowdpool: a setting" }), t({ message: "Blank until the village sets it, and nothing issues until then. Tokens come only on delivery.", context: "the Store, Crowdpool: under the token rate" }))}
        <label className="block space-y-1">
          <span className={LABEL}>{t({ message: "The co-founder line on every crowdpool page", context: "the Store, Crowdpool: a setting" })}</span>
          <KitTextBox className={FIELD} value={d.disclaimer} onChange={(e) => set("disclaimer", e.target.value)} maxLength={600} />
          <span className={HINT}>{t({ message: "Blank uses the platform's words: crowdpooling is for people joining as co-founders, and anyone investing uses the investor route.", context: "the Store, Crowdpool: under the disclaimer" })}</span>
        </label>
      </div>

      <div className="space-y-2">
        {liveProblems.length ? (
          <p className={HINT} data-crowdpool-live-problems={liveProblems.length}>
            {t({ message: plural(liveProblems.length, { one: "As typed, # setting is still blank or unreadable. Saving keeps it so; the campaign stays closed to offers until it is set.", other: "As typed, # settings are still blank or unreadable. Saving keeps them so; the campaign stays closed to offers until they are set." }), context: "the Store, Crowdpool: blank settings while typing" })}
          </p>
        ) : null}
        <KitAct
          kind="everyday"
          does={t({ message: "Saves the campaign's settings. A lot's minimum or category changed after acceptance asks the person to confirm again.", context: "the Store, Crowdpool: what saving settings does" })}
          told={t({ message: "Nobody is told by this save.", context: "the Store, Crowdpool: who is told" })}
          line={t({ message: "Saves the settings. Nobody is told.", context: "the Store, Crowdpool: saving settings, one line" })}
        >
          <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void save()} data-crowdpool-save-settings="">
            {t({ message: "Save the settings", context: "the Store, Crowdpool: a button" })}
          </button>
        </KitAct>
        <SaidLine said={said} />
      </div>
    </section>
  );
}

// ── Lots (ROOM-3, R23, Q19) ─────────────────────────────────────────────────

export function LotsPart({ token, board, fig, w, reload }: PartProps) {
  const { t } = useLingui();
  const s = board.settings;
  const [plan, setPlan] = useState<Got<{ masterplan: MasterplanSeen | null }>>({ phase: "loading" });
  useEffect(() => {
    let live = true;
    void getJson(CROWDPOOL_ROUTES.masterplan, token, isMasterplan).then((g) => live && setPlan(g));
    return () => {
      live = false;
    };
  }, [token]);
  const held = (h: "confirmed" | "shortlisted" | "open") =>
    h === "confirmed" ? t({ message: "Confirmed", context: "the Store, Crowdpool: a lot held by a confirmed offer" }) : h === "shortlisted" ? t({ message: "Shortlisted", context: "the Store, Crowdpool: a lot held on the shortlist" }) : t({ message: "Open", context: "the Store, Crowdpool: a lot nobody holds" });
  return (
    <section className="space-y-6" aria-labelledby="cp-lots-h" data-crowdpool-lots="">
      <h3 id="cp-lots-h" className="font-display text-xl text-card-foreground">{t({ message: "Lots", context: "the Store, Crowdpool: a section" })}</h3>

      <div className={`${CARD} space-y-3`} data-crowdpool-masterplan={plan.phase === "ready" ? (plan.body.masterplan ? "kept" : "none") : plan.phase}>
        <h4 className="font-semibold text-foreground">{t({ message: "The masterplan", context: "the Store, Crowdpool: a group" })}</h4>
        {plan.phase === "loading" ? (
          <p className={HINT} role="status">{t({ message: "Reading the masterplan.", context: "the Store, Crowdpool: while the masterplan loads" })}</p>
        ) : plan.phase === "off" ? (
          <>
            <p className="text-sm text-foreground">{t({ message: "The masterplan is kept by the map, and the map is off.", context: "the Store, Crowdpool: the map module is off" })}</p>
            <ModuleOff module={plan.module || "map"} />
          </>
        ) : plan.phase === "refused" ? (
          <p className={HINT}>{t({ message: "The masterplan opens to whoever may draft the map. Ask them to upload it, or to give you that power.", context: "the Store, Crowdpool: the masterplan read was refused" })}</p>
        ) : plan.phase === "failed" ? (
          <p className="text-sm text-destructive">{t({ message: "The masterplan could not be read just now.", context: "the Store, Crowdpool: the masterplan read failed" })}</p>
        ) : (
          <>
            {plan.body.masterplan ? (
              <p className="text-sm text-foreground" data-crowdpool-masterplan-kept="">
                {t({ message: `Kept: ${plan.body.masterplan.originalName || plan.body.masterplan.filename}, uploaded ${whenText(plan.body.masterplan.uploadedAt, board.campaign.timeZone, w.locale)}. The lot table below is fed from it.`, context: "the Store, Crowdpool: the masterplan kept" })}
              </p>
            ) : (
              <p className="text-sm text-foreground" data-crowdpool-masterplan-none="">
                {t({ message: "No masterplan is uploaded yet. Upload it here: the map keeps the same file, and the lots are read from it.", context: "the Store, Crowdpool: no masterplan yet" })}
              </p>
            )}
            <MasterplanCard />
          </>
        )}
      </div>

      {s.mode !== "lots" ? (
        <p className="text-sm text-foreground" data-crowdpool-lots-none="">{t({ message: "This campaign runs by seats, so it has no lots. Change how it runs in Settings.", context: "the Store, Crowdpool: lots in a seats campaign" })}</p> // voice-ok: R10, a campaign runs by lots or by seats; a seat is a place in the village, never a role
      ) : (
        <div id="cp-field-categories" tabIndex={-1} className="space-y-4" data-crowdpool-lot-table="">
          <div id="cp-field-lots" tabIndex={-1} />
          {s.categories.length === 0 ? (
            <p className="text-sm text-foreground">{t({ message: "No lot categories yet. Import the lots below.", context: "the Store, Crowdpool: an empty lot table" })}</p>
          ) : (
            s.categories.map((c) => {
              const lots = fig.lots.filter((l) => l.lot.categoryId === c.id);
              return (
                <div key={c.id} className={`${CARD} space-y-3`} data-crowdpool-category={c.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="font-semibold text-foreground">{c.label}</h4>
                    <span className={HINT}>{t({ message: plural(lots.length, { one: `Minimum ${w.money(c.minimumMinor)} · # lot`, other: `Minimum ${w.money(c.minimumMinor)} · # lots` }), context: "the Store, Crowdpool: a lot category's line" })}</span>
                  </div>
                  <ul className="space-y-2">
                    {lots.map((l) => (
                      <li key={l.lot.id} className="store-figure flex flex-wrap items-center justify-between gap-3" data-crowdpool-lot={l.lot.id} data-held={l.held}>
                        <span className="text-sm text-foreground">
                          {l.lot.label}
                          {l.lot.minimumMinor !== null ? ` · ${t({ message: `priced on its own at ${w.money(l.lot.minimumMinor)}`, context: "the Store, Crowdpool: a lot with its own minimum" })}` : ""}
                          {l.lot.placeRef ? ` · ${t({ message: "on the map", context: "the Store, Crowdpool: a lot linked to a place" })}` : ""}
                        </span>
                        <span className="flex flex-wrap items-center gap-2">
                          {l.queue.length ? <span className={HINT}>{t({ message: `Wanted by ${l.queue.length}`, context: "the Store, Crowdpool: offers ranking a lot" })}</span> : null}
                          <span className={CHIP_SOFT}>{held(l.held)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
          <LotImportBox token={token} campaignId={board.campaign.id} w={w} reload={reload} />
        </div>
      )}
    </section>
  );
}

function LotImportBox({ token, campaignId, w, reload }: { token: string; campaignId: string; w: PartProps["w"]; reload: () => void }) {
  const { t } = useLingui();
  const [csv, setCsv] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [dry, setDry] = useState<LotImport | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const read = async (file: File) => {
    setSaid(null);
    setDry(null);
    setName(file.name);
    const text = await file.text();
    setCsv(text);
    setBusy(true);
    const r = await importLots(token, campaignId, text, true);
    setBusy(false);
    if (r.ok) setDry(r.body);
    else setSaid({ text: r.message || t({ message: "The file could not be read as lots. Nothing changed.", context: "the Store, Crowdpool: the dry run failed" }), alert: true });
  };
  const keep = async () => {
    if (csv === null) return;
    setBusy(true);
    const r = await importLots(token, campaignId, csv, false);
    setBusy(false);
    if (r.ok) {
      setSaid({ text: t({ message: `Kept: ${r.body.lots.length} lots in ${r.body.categories.length} categories.`, context: "the Store, Crowdpool: the lots were kept" }) });
      setDry(null);
      setCsv(null);
      reload();
    } else setSaid({ text: r.message || t({ message: "The lots were not kept. Nothing changed.", context: "the Store, Crowdpool: keeping the lots failed" }), alert: true });
  };
  return (
    <div className={`${CARD} space-y-3`} data-crowdpool-import="">
      <h4 className="font-semibold text-foreground">{t({ message: "Import the lots", context: "the Store, Crowdpool: a group" })}</h4>
      <p className="text-sm text-foreground">
        {t({ message: "A CSV file with one row per lot: the lot's name, its category, its category's minimum, its own minimum (blank for the category's), and its place on the map (blank for none). The founder's own agent can write this file from the masterplan. The room reads it first and keeps nothing until you press Keep.", context: "the Store, Crowdpool: how the lot import works" })}
      </p>
      <label className={`${BTN_SECONDARY} cursor-pointer`}>
        {t({ message: "Choose a CSV file", context: "the Store, Crowdpool: a button" })}
        <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ""; }} data-crowdpool-import-file="" />
      </label>
      {busy ? <p className={HINT} role="status">{t({ message: "Reading the file.", context: "the Store, Crowdpool: while the import runs" })}</p> : null}
      {dry ? (
        <div className="space-y-2" data-crowdpool-dry-run="">
          <p className="text-sm text-foreground">{t({ message: `${name}: ${dry.lots.length} lots in ${dry.categories.length} categories.`, context: "the Store, Crowdpool: a dry run's count" })}</p>
          <ul className="space-y-1">
            {dry.categories.map((c) => (
              <li key={c.id} className={HINT}>{t({ message: `${c.label}: minimum ${w.money(c.minimumMinor)}, ${dry.lots.filter((l) => l.categoryId === c.id).length} lots`, context: "the Store, Crowdpool: a dry run's category" })}</li>
            ))}
          </ul>
          {dry.problems.length ? (
            <ul className="space-y-1" data-crowdpool-dry-problems={dry.problems.length}>
              {dry.problems.map((p) => (
                <li key={p.line} className="text-sm text-destructive">{t({ message: `Line ${p.line}: ${p.words}`, context: "the Store, Crowdpool: a row the import could not read" })}</li>
              ))}
            </ul>
          ) : null}
          <KitAct
            kind="everyday"
            does={t({ message: "Keeps these lots and categories as the campaign's. A lot already held keeps its offer.", context: "the Store, Crowdpool: what keeping the lots does" })}
            told={t({ message: "Nobody is told.", context: "the Store, Crowdpool: who is told" })}
            line={t({ message: "Keeps the lots. Nobody is told.", context: "the Store, Crowdpool: keeping the lots, one line" })}
          >
            <button type="button" className={BTN_PRIMARY} disabled={busy || dry.problems.length > 0} onClick={() => void keep()} data-crowdpool-import-keep="">
              {t({ message: "Keep these lots", context: "the Store, Crowdpool: a button" })}
            </button>
          </KitAct>
          {dry.problems.length > 0 ? <p className={HINT}>{t({ message: "Fix the lines above in the file and choose it again.", context: "the Store, Crowdpool: a dry run with problems" })}</p> : null}
        </div>
      ) : null}
      <SaidLine said={said} />
    </div>
  );
}
