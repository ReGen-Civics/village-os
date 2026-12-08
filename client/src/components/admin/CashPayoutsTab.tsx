/**
 * CASH TO PAY OUT, THE TREASURER'S DESK IN ADMIN (0285, 2026-10-30).
 *
 * Rye, 2026-10-30: "in admin for the finance roles we have a whole list of
 * cash that's yet to be paid out, so when a bank transfer is sent to pay out
 * that role we redeem their cash credits."
 *
 * The platform never pays fiat. Each line is the village's record of cash it
 * owes one member for one piece of work. The treasurer pays off-platform, then
 * records the bank transfer here: some or all of one member's lines, the date
 * it went out and its reference. Those lines become paid together, the member
 * is told, and the record is checkable later. Amounts are read off the lines
 * and can never be edited here.
 *
 * WHO SEES IT is the server's one gate (`cash.pay` in shared/capabilities.ts):
 * every read and write here asks `guardCapability`, and this panel renders the
 * refusal it gets back. Nothing in this file decides permission.
 *
 * A REFUSAL IS A SENTENCE, NEVER A CODE (E7, 2026-10-31). /cash-payouts showed
 * a member the raw "auth_required". Now a 401 is a session that is missing or
 * ran out, and asks for a sign-in that comes back here. A 403 is the key, and
 * shows the server's sentence naming who pays cash out, with a way to write
 * to them. Neither ever prints `error`, which is the machine's word.
 *
 * Light-only, like the rest of this folder.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { HandCoins } from "lucide-react";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { formatMoney } from "@shared/money";
import {
  CASH_REFERENCE_MAX,
  CASH_WORK_WORDS,
  cashTotalsByCurrency,
  type CashQueueEntry,
} from "@shared/cashOwed";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg, plural } from "@lingui/core/macro";
import { i18n } from "@lingui/core";
import { CASH_ADMIN, type CashDeskLook } from "@/components/treasury/deskLooks";

/** The moon-review Invoices view (decision 16), its own chunk. It draws a refusal's sentence when the module is off. */
const InvoicesDesk = lazy(() => import("@/components/myMoon/InvoicesDesk"));
/** The moon review's village settings (decision 22), its own chunk: the desk's first page carries none of it. */
const MoonReviewSettingsPanel = lazy(() => import("./moonReview/MoonReviewSettingsPanel"));
/** Pay by member (Rye, 15 Nov 2026): its own lazy chunk, shared by the Admin tab and the /cash-payouts page, so no member page carries it. */
const PayBoard = lazy(() => import("@/components/myMoon/PayBoard"));

type View = "unpaid" | "paid";
type ClaimFilter = "all" | "claimed" | "unclaimed";

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

const today = () => new Date().toISOString().slice(0, 10);

const totalsText = (rows: ReadonlyArray<{ amountMinor: number; currency: string }>) =>
  cashTotalsByCurrency(rows).map((t) => formatMoney(t.minor, t.currency)).join(" + ") || formatMoney(0, "USD");

interface Group {
  userId: string;
  name: string;
  rows: CashQueueEntry[];
}

function groupByMember(rows: CashQueueEntry[]): Group[] {
  const map = new Map<string, Group>();
  for (const r of rows) {
    const g = map.get(r.userId) ?? { userId: r.userId, name: r.memberName, rows: [] };
    g.rows.push(r);
    map.set(r.userId, g);
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

const SIGN_IN_WORDS = msg({ message: "Sign in to read the cash the village owes.", context: "cash desk, shown when signed out" });
/** What did not happen, once the sign-in ran out mid-page. */
const sessionEndedWords = (what: "transfer" | "export") => what === "transfer"
  ? i18n._(msg({ message: "Your sign-in has run out, so the transfer was not recorded.", context: "cash desk, error after the sign-in ran out while recording a transfer" }))
  : i18n._(msg({ message: "Your sign-in has run out, so the export did not download.", context: "cash desk, error after the sign-in ran out while exporting" }));
const NO_KEY_WORDS = msg({ message: "Paying cash out needs the treasurer's key, and this account does not hold it.", context: "cash desk, shown when the account lacks the treasurer's key" });

/** Back to this very page after signing in, inside the admin panel or out of it. */
const signInHref = () => `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;

/** A 403 from the key: its sentence when it carries one, never its code. */
const keyWords = (body: { message?: unknown } | null | undefined) => {
  const text = typeof body?.message === "string" ? body.message.trim() : "";
  return text || i18n._(NO_KEY_WORDS);
};

type Refused = { kind: "signed-out" } | { kind: "no-key"; text: string } | { kind: "failed"; text: string };

/**
 * The End of Moon review's settings on their own, for Governance's Treasury, which draws them folded at the end of its
 * End of Moon pay section. Exported from here so the panel keeps this file as its one importer and its chunk.
 */
export function MoonReviewSettings(props: { password: string; look?: CashDeskLook; bare?: boolean }) {
  return (
    <Suspense fallback={null}>
      <MoonReviewSettingsPanel {...props} />
    </Suspense>
  );
}

export default function CashPayoutsTab({ password, asPage = false, withPayBoard = true, withHeading = true, withSettings = true, look = CASH_ADMIN }: {
  password: string;
  /** Admin's light look by default; Governance's Treasury passes the sheet's (components/treasury/deskLooks.ts). */
  look?: CashDeskLook;
  /**
   * Draw the End of Moon review's settings at the foot of the desk. Governance's Treasury draws them at the end of its
   * End of Moon pay section, folded, and passes false.
   */
  withSettings?: boolean;
  /**
   * Draw the desk's own title and sentence. Governance's Treasury puts the desk under a section heading of its own
   * that says the same, so it passes false and keeps one heading.
   */
  withHeading?: boolean;
  /**
   * Draw "Pay by member" (PayBoard) inside the desk. The Treasury page draws it
   * once in its own End of Moon section, for approve-alone holders as well, and
   * passes false so a cash.pay holder does not see it twice.
   */
  withPayBoard?: boolean;
  /** On its own page the title is the page's h1; inside the admin panel, which owns the h1, it is an h2. */
  asPage?: boolean;
}) {
  const { t } = useLingui();
  const Heading = asPage ? "h1" : "h2";
  // A member's name sits one level under the desk's heading: an h4 under Governance's Treasury's h2 and its h3s.
  const Name = withHeading ? "h3" : "h4";
  const [data, setData] = useState<{ unpaid: CashQueueEntry[]; paid: CashQueueEntry[] } | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [view, setView] = useState<View>("unpaid");
  const [claimFilter, setClaimFilter] = useState<ClaimFilter>("all");
  const [currency, setCurrency] = useState("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [payingFor, setPayingFor] = useState<string | null>(null);
  const [transferDate, setTransferDate] = useState(today());
  const [reference, setReference] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  /** The list closes and the refusal takes its place. */
  const shut = (why: Refused) => {
    setData(null);
    setRefused(why);
  };

  const load = useCallback(async () => {
    if (!password) {
      shut({ kind: "signed-out" });
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/cash-owed/queue?history=1`, { headers: authHeaders(password) });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) return shut({ kind: "signed-out" });
      if (res.status === 403) return shut({ kind: "no-key", text: keyWords(body) });
      if (!res.ok) {
        shut({ kind: "failed", text: refusal(body, t({ message: "Only a holder of the treasurer's key can read the cash the village owes.", context: "cash desk, shown when the list was refused" })) });
        return;
      }
      setRefused(null);
      setData({ unpaid: body.unpaid ?? [], paid: body.paid ?? [] });
    } catch {
      setRefused({ kind: "failed", text: t({ message: "The list did not load. Try again in a moment.", context: "cash desk, shown when the list did not load" }) });
    }
  }, [password]);
  useEffect(() => { void load(); }, [load]);

  const rows = view === "unpaid" ? data?.unpaid ?? [] : data?.paid ?? [];
  const currencies = useMemo(
    () => Array.from(new Set([...(data?.unpaid ?? []), ...(data?.paid ?? [])].map((r) => r.currency))).sort(),
    [data],
  );
  const shown = rows.filter((r) =>
    (currency === "all" || r.currency === currency)
    && (view === "paid" || claimFilter === "all" || (claimFilter === "claimed" ? r.state === "claimed" : r.state === "owed")),
  );
  const groups = groupByMember(shown);

  const startTransfer = (g: Group) => {
    setPayingFor(g.userId);
    setPicked(new Set(g.rows.map((r) => r.id)));
    setTransferDate(today());
    setReference("");
    setConfirming(false);
    setError("");
    setSessionEnded(false);
    setNotice("");
  };
  /**
   * A write the session or the key refused. A session that ran out keeps the
   * form as it was typed and asks for a sign-in; a key taken away while the
   * page was open closes the list, because nothing on it can be done now.
   */
  const refusedWrite = (status: number, body: unknown, what: "transfer" | "export"): boolean => {
    if (status === 401) {
      setError(sessionEndedWords(what));
      setSessionEnded(true);
      return true;
    }
    if (status === 403) {
      shut({ kind: "no-key", text: keyWords(body as { message?: unknown }) });
      return true;
    }
    return false;
  };
  const cancelTransfer = () => {
    setPayingFor(null);
    setPicked(new Set());
    setConfirming(false);
  };
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
    setConfirming(false);
  };

  const submit = async (g: Group) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setSessionEnded(false);
    try {
      const res = await fetch(`${API_BASE}/cash-owed/transfers`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: g.userId, ids: Array.from(picked), transferDate, reference }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setConfirming(false);
        if (refusedWrite(res.status, body, "transfer")) return;
        setError(refusal(body, t({ message: "The transfer was not recorded.", context: "cash desk, error when recording a transfer was refused" })));
        if (res.status === 409) await load();
        return;
      }
      const who = g.name;
      setNotice(t({ message: plural(body.paid, { one: `Recorded. # line is paid, and ${who} has been told.`, other: `Recorded. # lines are paid, and ${who} has been told.` }), context: "cash desk, notice after a transfer was recorded" }));
      cancelTransfer();
      await load();
    } catch {
      setError(t({ message: "The transfer was not recorded. Try again in a moment.", context: "cash desk, error when recording a transfer failed to reach the server" }));
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    setError("");
    setSessionEnded(false);
    try {
      const res = await fetch(`${API_BASE}/cash-owed/export.csv`, { headers: authHeaders(password) });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (refusedWrite(res.status, body, "export")) return;
        setError(refusal(body, t({ message: "The export did not download.", context: "cash desk, error when the export was refused" })));
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `cash-owed-${today()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(t({ message: "The export did not download.", context: "cash desk, error when the export failed to reach the server" }));
    }
  };

  if (refused) {
    const link = look.link;
    return (
      <div className={look.refusedBox}>
        {withHeading && <Heading className="text-xl font-semibold text-foreground"><Trans context="CashPayoutsTab, Heading">Cash to pay out</Trans></Heading>}
        {refused.kind === "signed-out" ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground">{i18n._(SIGN_IN_WORDS)}</p>
            <a href={signInHref()} className={`${link} text-sm`}><Trans context="CashPayoutsTab, a">Sign in</Trans></a>
          </>
        ) : (
          <>
            <p role="alert" className="mt-2 text-sm text-muted-foreground">{refused.text}</p>
            {refused.kind === "no-key" && <a href="/messages?new=1" className={`${link} text-sm`}><Trans context="CashPayoutsTab, a">Write a message</Trans></a>}
          </>
        )}
      </div>
    );
  }
  if (!data) return <p className="text-sm text-muted-foreground"><Trans context="CashPayoutsTab, p">Loading the cash the village owes.</Trans></p>;

  const pickedRows = (g: Group) => g.rows.filter((r) => picked.has(r.id));

  return (
    <div className="space-y-6">
      <div className={`flex flex-wrap items-start gap-3 ${withHeading ? "justify-between" : "justify-end"}`}>
        {withHeading && <div>
          <Heading className="flex items-center gap-2 text-xl font-semibold text-foreground">
            <Trans context="CashPayoutsTab, Heading"><HandCoins className="h-5 w-5" aria-hidden="true" />
            Cash to pay out
          </Trans></Heading>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            <Trans context="CashPayoutsTab, p">What the village owes each member in cash, for their roles, quests and accepted proposals. The village pays
            by bank transfer itself. Record each transfer here and its lines become paid.
          </Trans></p>
        </div>}
        <button
          type="button"
          onClick={exportCsv}
          className={look.exportBtn}
        >
          <Trans context="CashPayoutsTab, button">Export CSV
        </Trans></button>
      </div>

      <Suspense fallback={null}>
        <InvoicesDesk password={password} />
      </Suspense>

      {withPayBoard && (
        <Suspense fallback={null}>
          <PayBoard password={password} />
        </Suspense>
      )}

      <section aria-label={t({ message: "Totals", context: "CashPayoutsTab, aria-label" })} className={look.totals}>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {view === "unpaid" ? t({ message: "Still to pay", context: "cash desk, totals heading on the to-pay tab" }) : t({ message: "Paid", context: "cash desk, totals heading on the paid tab" })}
        </p>
        <ul className="mt-1 flex flex-wrap gap-x-6 gap-y-1">
          {cashTotalsByCurrency(shown).map((t) => (
            <li key={t.currency} data-testid={`total-${t.currency}`} className="text-lg font-semibold text-foreground">
              {formatMoney(t.minor, t.currency)}
            </li>
          ))}
          {shown.length === 0 && <li className="text-lg font-semibold text-foreground"><Trans context="CashPayoutsTab, li">Nothing</Trans></li>}
        </ul>
      </section>

      <div className="flex flex-wrap items-end gap-3">
        <div role="tablist" aria-label={t({ message: "Which lines", context: "CashPayoutsTab, aria-label" })} className={look.tabs}>
          {(["unpaid", "paid"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => { setView(v); cancelTransfer(); }}
              className={`${look.tab} ${view === v ? look.tabOn : look.tabOff}`}
            >
              {v === "unpaid" ? t({ message: `To pay (${data.unpaid.length})`, context: "cash desk, tab label with how many lines wait" }) : t({ message: "Paid", context: "cash desk, tab label for the paid lines" })}
            </button>
          ))}
        </div>
        {view === "unpaid" && (
          <label className="text-xs font-medium text-muted-foreground">
            <Trans context="cash desk, label of the claimed filter">Claimed</Trans>
            <select
              value={claimFilter}
              onChange={(e) => setClaimFilter(e.target.value as ClaimFilter)}
              className={look.field}
            >
              <option value="all">{t({ message: "All lines", context: "cash desk, claimed filter option" })}</option>
              <option value="claimed">{t({ message: "Claimed by the member", context: "cash desk, claimed filter option" })}</option>
              <option value="unclaimed">{t({ message: "Not claimed yet", context: "cash desk, claimed filter option" })}</option>
            </select>
          </label>
        )}
        <label className="text-xs font-medium text-muted-foreground">
          <Trans context="cash desk, label of the currency filter">Currency</Trans>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className={look.field}
          >
            <option value="all">{t({ message: "Every currency", context: "cash desk, currency filter option" })}</option>
            {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>

      {notice && <p className="text-sm text-foreground">{notice}</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          {sessionEnded && <> <a href={signInHref()} className="font-medium underline"><Trans context="CashPayoutsTab, a">Sign in again</Trans></a></>}
        </p>
      )}

      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {view === "unpaid" ? t({ message: "Nothing here is waiting to be paid.", context: "cash desk, empty to-pay list" }) : t({ message: "No payments recorded yet.", context: "cash desk, empty paid list" })}
        </p>
      ) : (
        <ul className="space-y-4">
          {groups.map((g) => {
            const paying = payingFor === g.userId;
            const chosen = pickedRows(g);
            const chosenTotals = totalsText(chosen);
            const payee = g.name;
            return (
              <li key={g.userId} className={look.group}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Name className="font-semibold text-foreground">{g.name}</Name>
                  <p className="text-sm font-semibold text-foreground">
                    {view === "unpaid" ? t({ message: "Owed ", context: "cash desk, before a member's total on the to-pay tab" }) : t({ message: "Paid ", context: "cash desk, before a member's total on the paid tab" })}{totalsText(g.rows)}
                  </p>
                </div>
                <ul className="mt-3 divide-y divide-border">
                  {g.rows.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-start gap-3 py-2 text-sm">
                      {paying && (
                        <input
                          type="checkbox"
                          aria-label={t({ message: `Include ${r.workTitle}`, context: "cash desk, aria-label of a line's checkbox" })}
                          checked={picked.has(r.id)}
                          onChange={() => toggle(r.id)}
                          className={look.tick}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-foreground">
                          {CASH_WORK_WORDS[r.workKind]}: {r.workTitle}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <Trans context="CashPayoutsTab, p">Owed {day(r.owedAt)}</Trans>
                          {view === "unpaid"
                            ? r.state === "claimed" ? <Trans context="cash desk, a line's dates, after Owed">. Claimed {day(r.claimedAt)}</Trans> : <Trans context="cash desk, a line's dates, after Owed">. Not claimed yet</Trans>
                            : r.paidByName ? <Trans context="cash desk, a line's dates, after Owed, with who recorded it">. Recorded paid {day(r.paidAt)} by {r.paidByName}</Trans> : <Trans context="cash desk, a line's dates, after Owed">. Recorded paid {day(r.paidAt)}</Trans>}
                        </p>
                        {view === "paid" && r.paidNote && <p className="text-xs text-muted-foreground">{r.paidNote}</p>}
                      </div>
                      <p className="font-medium text-foreground">{formatMoney(r.amountMinor, r.currency)}</p>
                    </li>
                  ))}
                </ul>

                {view === "unpaid" && !paying && (
                  <button
                    type="button"
                    onClick={() => startTransfer(g)}
                    className={`mt-3 ${look.rowAct}`}
                  >
                    <Trans context="CashPayoutsTab, button">Record a bank transfer
                  </Trans></button>
                )}

                {paying && (
                  <div className={`mt-3 ${look.payingBox}`}>
                    <div className="flex flex-wrap gap-3 text-xs">
                      <button type="button" onClick={() => setPicked(new Set(g.rows.map((r) => r.id)))} className={look.textBtn}>
                        <Trans context="CashPayoutsTab, button">Pick every line
                      </Trans></button>
                      <button type="button" onClick={() => setPicked(new Set())} className={look.textBtn}>
                        <Trans context="CashPayoutsTab, button">Clear
                      </Trans></button>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <label className="text-xs font-medium text-muted-foreground">
                        <Trans context="cash desk, label of the transfer date box">Day the transfer went out</Trans>
                        <input
                          type="date"
                          value={transferDate}
                          max={today()}
                          onChange={(e) => { setTransferDate(e.target.value); setConfirming(false); }}
                          className={look.field}
                        />
                      </label>
                      <label className="min-w-[14rem] flex-1 text-xs font-medium text-muted-foreground">
                        <Trans context="cash desk, label of the bank reference box">Bank reference or note</Trans>
                        <input
                          value={reference}
                          maxLength={CASH_REFERENCE_MAX}
                          onChange={(e) => { setReference(e.target.value); setConfirming(false); }}
                          placeholder={t({ message: "The reference on the bank transfer", context: "CashPayoutsTab, placeholder" })}
                          className={`${look.field} w-full`}
                        />
                      </label>
                    </div>
                    {confirming ? (
                      <div className="space-y-2">
                        <p className="text-sm text-foreground">
                          {t({ message: plural(chosen.length, {
                            one: `Record # line, ${chosenTotals}, paid to ${payee} by bank transfer on ${transferDate}? This cannot be undone.`,
                            other: `Record # lines, ${chosenTotals}, paid to ${payee} by bank transfer on ${transferDate}? This cannot be undone.`,
                          }), context: "cash desk, confirm recording a transfer" })}</p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => submit(g)}
                            className={look.primary}
                          >
                            <Trans context="CashPayoutsTab, button">Yes, record it
                          </Trans></button>
                          <button type="button" onClick={() => setConfirming(false)} className={look.secondary}>
                            <Trans context="CashPayoutsTab, button">Back
                          </Trans></button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={chosen.length === 0 || !reference.trim() || !transferDate}
                          onClick={() => setConfirming(true)}
                          className={look.primary}
                        >
                          <Trans context="CashPayoutsTab, button">Review the transfer
                        </Trans></button>
                        <button type="button" onClick={cancelTransfer} className={look.secondary}>
                          <Trans context="CashPayoutsTab, button">Cancel
                        </Trans></button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {withSettings && (
        <Suspense fallback={null}>
          <MoonReviewSettingsPanel password={password} />
        </Suspense>
      )}
    </div>
  );
}
