/**
 * PEOPLE, in the Comms section of Admin (the comms build spec 5.3 and 6).
 *
 * Everybody the village writes to: search the address book, open a person,
 * and see what they agreed to receive and on what grounds, whether email to
 * them is stopped and why, every email they were sent with what became of it,
 * and the journeys they are on, each with a Stop button. A person here can
 * stop all email to an address and lift a stop; lifting a stop that came from
 * a spam complaint asks for the reason, and the reason is kept in the
 * village's admin record. The whole address book downloads as a CSV.
 *
 * Reads `/api/admin/comms/people*` (server/routes/commsPeople.ts), which ask
 * the one capability gate for `comms.manage`.
 *
 * Light-only, like every admin surface: fixed grays on fixed white.
 */
import { useCallback, useEffect, useState } from "react";
import type { MessageStatus, PermissionBasis, PermissionKind, SkipReason, SuppressionReason } from "@shared/comms/kinds";
import { KIND_WORDS } from "@shared/comms/preferences";
import { API_BASE, authHeaders, refusal } from "../adminApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { KitFace } from "@/components/kit/KitPieces";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/journey/look";

interface PersonRow {
  id: string;
  email: string;
  name: string | null;
  userId: string | null;
  firstSource: string;
  createdAt: number;
  messages: number;
  lastMessageAt: number | null;
  suppression: string | null;
}

interface Answer {
  kind: PermissionKind;
  state: "yes" | "no";
  derived: boolean;
  basis: PermissionBasis | null;
  source: string | null;
  pausedUntil: string | null;
}

interface Email {
  id: string;
  kind: string;
  origin: string;
  subject: string;
  status: string;
  skipReason: string | null;
  lastError: string | null;
  createdAt: number;
  sentAt: number | null;
  deliveredAt: number | null;
}

interface Journey {
  id: string;
  journeyKey: string;
  subjectRef: string;
  state: string;
  stopReason: string | null;
  enrolledAt: number;
}

interface PersonDetail {
  person: { id: string; email: string; name: string | null; userId: string | null; firstSource: string; timezone: string | null; createdAt: number };
  member: { id: string; name: string } | null;
  answers: Answer[];
  suppression: { reason: string; detail: string | null; createdBy: string | null; createdAt: number } | null;
  emails: Email[];
  journeys: Journey[];
}

const PAGE = 50;

const STATUS_WORDS: Record<MessageStatus, MessageDescriptor> = {
  queued: msg({ message: "Waiting to send", context: "people, what became of an email: waiting to go" }),
  sending: msg({ message: "Sending", context: "people, what became of an email: going out now" }),
  sent: msg({ message: "Sent", context: "people, what became of an email: it went" }),
  delivered: msg({ message: "Delivered", context: "people, what became of an email: it arrived" }),
  bounced: msg({ message: "Bounced", context: "people, what became of an email: it came back" }),
  complained: msg({ message: "Marked as spam", context: "people, what became of an email: the reader marked it as spam" }),
  failed: msg({ message: "Failed", context: "people, what became of an email: it failed" }),
  skipped: msg({ message: "Not sent", context: "people, what became of an email: it was left out" }),
  expired: msg({ message: "Too late, not sent", context: "people, what became of an email: its time passed" }),
  rehearsed: msg({ message: "Went to the rehearsal inbox", context: "people, what became of an email: it went to the rehearsal inbox" }),
  cancelled: msg({ message: "Cancelled", context: "people, what became of an email: it was cancelled" }),
};

const SKIP_WORDS: Record<SkipReason, MessageDescriptor> = {
  no_permission: msg({ message: "no yes on record", context: "people, why an email was not sent: no yes on record" }),
  suppressed: msg({ message: "address stopped", context: "people, why an email was not sent: the address is stopped" }),
  over_cap: msg({ message: "over the daily limit", context: "people, why an email was not sent: over the daily limit" }),
  paused: msg({ message: "the village paused email", context: "people, why an email was not sent: email is paused" }),
  module_off: msg({ message: "comms is off", context: "people, why an email was not sent: comms is off" }),
  not_configured: msg({ message: "sending is not set up", context: "people, why an email was not sent: sending is not set up" }),
  bad_address: msg({ message: "the address cannot receive email", context: "people, why an email was not sent: the address cannot receive email" }),
  expired: msg({ message: "too late to send", context: "people, why an email was not sent: its time passed" }),
  duplicate: msg({ message: "already sent once", context: "people, why an email was not sent: already sent once" }),
};

const SUPPRESSION_WORDS: Record<SuppressionReason, MessageDescriptor> = {
  bounced: msg({ message: "Bounced", context: "people, why email to an address is stopped: bounced" }),
  complained: msg({ message: "Marked our email as spam", context: "people, why email to an address is stopped: the reader marked it as spam" }),
  unsubscribed_all: msg({ message: "Asked to stop everything", context: "people, why email to an address is stopped: the reader asked to stop everything" }),
  manual: msg({ message: "Stopped by a person here", context: "people, why email to an address is stopped: a person here stopped it" }),
  erased: msg({ message: "Erased", context: "people, why email to an address is stopped: the person was erased" }),
};

const BASIS_WORDS: Record<PermissionBasis, MessageDescriptor> = {
  asked: msg({ message: "they said so", context: "people, on what grounds a yes stands: they said so" }),
  implied: msg({ message: "follows from something they did", context: "people, on what grounds a yes stands: it follows from something they did" }),
  account: msg({ message: "from their account", context: "people, on what grounds a yes stands: from their account" }),
  imported: msg({ message: "brought in with a list", context: "people, on what grounds a yes stands: brought in with a list" }),
};

const words = <T extends string>(table: Record<T, MessageDescriptor>, key: string | null | undefined, fallback = ""): string =>
  key && key in table ? i18n._(table[key as T]) : key ?? fallback;

const day = (epochSeconds: number | null | undefined): string =>
  epochSeconds ? new Date(epochSeconds * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

const when = (epochSeconds: number | null | undefined): string =>
  epochSeconds
    ? new Date(epochSeconds * 1000).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "";

export default function CommsPeople({ password }: { password: string }) {
  const { t } = useLingui();
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<PersonRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [listError, setListError] = useState("");
  // `?person=<contactId>` opens one person, the link the day 21 hand-off carries (5.11).
  const [openId, setOpenId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("person")?.match(/^[A-Za-z0-9_-]{1,64}$/)?.[0] ?? null);
  const [detail, setDetail] = useState<PersonDetail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [restoreReason, setRestoreReason] = useState("");
  const [stopNote, setStopNote] = useState("");

  const loadList = useCallback(async () => {
    setListError("");
    try {
      const params = new URLSearchParams({ q: search, offset: String(offset), limit: String(PAGE) });
      const res = await fetch(`${API_BASE}/admin/comms/people?${params}`, { headers: authHeaders(password) });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(refusal(d, t({ message: "The address book could not be read.", context: "people, when the address book cannot be read" })));
      setRows(d.people ?? []);
      setTotal(Number(d.total ?? 0));
    } catch (e: any) {
      setRows(null);
      setListError(e?.message || t({ message: "The address book could not be read.", context: "people, when the address book cannot be read" }));
    }
  }, [password, search, offset, t]);

  const loadPerson = useCallback(
    async (id: string) => {
      setDetailError("");
      try {
        const res = await fetch(`${API_BASE}/admin/comms/people/${encodeURIComponent(id)}`, { headers: authHeaders(password) });
        const d = await res.json().catch(() => null);
        if (!res.ok) throw new Error(refusal(d, t({ message: "That person could not be read.", context: "people, when one person cannot be read" })));
        setDetail(d);
      } catch (e: any) {
        setDetail(null);
        setDetailError(e?.message || t({ message: "That person could not be read.", context: "people, when one person cannot be read" }));
      }
    },
    [password, t],
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (openId) void loadPerson(openId);
  }, [openId, loadPerson]);

  /**
   * One write, then both views read again, so the screen shows what the
   * village holds. Each caller names its whole route, so
   * scripts/check-admin-reach.mjs can see the door to every write.
   */
  const act = async (url: string, body: Record<string, unknown>, done: string) => {
    if (!openId) return;
    setBusy(true);
    setNote("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(refusal(d, t({ message: "That did not save.", context: "people, when a change to one person did not save" })));
      setNote(done);
      setRestoreReason("");
      setStopNote("");
    } catch (e: any) {
      const what = e?.message || t({ message: "That did not save.", context: "people, when a change to one person did not save" });
      setNote(t({ message: `${what} Nothing changed.`, context: "people, note after a change to one person failed" }));
    } finally {
      setBusy(false);
      await Promise.all([loadPerson(openId), loadList()]);
    }
  };

  const downloadCsv = async () => {
    setListError("");
    try {
      const res = await fetch(`${API_BASE}/admin/comms/people-export`, { headers: authHeaders(password) });
      if (!res.ok) throw new Error(refusal(await res.json().catch(() => null), t({ message: "The CSV could not be built.", context: "people, when the address book download fails" })));
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "people.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setListError(e?.message || t({ message: "The CSV could not be built.", context: "people, when the address book download fails" }));
    }
  };

  /** The line under a person's address: who they are, how they were met, their time zone. */
  const personLine = (d: PersonDetail): string => {
    const firstSource = d.person.firstSource;
    const since = day(d.person.createdAt);
    const zone = d.person.timezone;
    const memberName = d.member?.name;
    return [
      d.person.name ? `${d.person.name}.` : "",
      memberName ? t({ message: `Member: ${memberName}.`, context: "people, one person: the member account they have" }) : t({ message: "No account.", context: "people, one person: they have no member account" }),
      t({ message: `First met through ${firstSource} on ${since}.`, context: "people, one person: how and when they were first met" }),
      zone ? t({ message: `Their time zone is ${zone}.`, context: "people, one person: their time zone" }) : "",
    ]
      .filter(Boolean)
      .join(" ");
  };
  /** Why email to an address is stopped, since when, and the note kept with it. */
  const stoppedLine = (h: NonNullable<PersonDetail["suppression"]>): string => {
    const why = words(SUPPRESSION_WORDS, h.reason);
    const since = day(h.createdAt);
    const stopped = t({ message: `Stopped: ${why}, since ${since}.`, context: "people, an address with email stopped: why and since when" });
    return h.detail ? `${stopped} ${t({ message: `Note: ${h.detail}`, context: "people, an address with email stopped: the note kept with it" })}` : stopped;
  };
  /** One journey a person is on: its subject, since when, and whether it still runs. */
  const journeyLine = (j: Journey): string => {
    const subject = j.subjectRef;
    const since = day(j.enrolledAt);
    const why = j.stopReason ?? j.state;
    const tail = j.state === "active" ? t({ message: "on it", context: "people, one journey: the person is still on it" }) : t({ message: `stopped (${why})`, context: "people, one journey: it stopped, and why" });
    return t({ message: `${subject}, since ${since}, ${tail}`, context: "people, one journey a person is on: subject, since when, and where it stands" });
  };
  const held = detail?.suppression ?? null;
  const complained = held?.reason === "complained";
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-gray-900"><Trans context="CommsPeople, h2">People</Trans></h2>
        <p className="text-sm text-gray-500 mt-1">
          <Trans context="CommsPeople, p">Everybody the village writes to, what each person agreed to receive, and every email they were sent.
        </Trans></p>
      </div>

      {/* On a phone the field takes the whole width and the two presses sit under it. */}
      <form
        className="flex flex-col gap-2 sm:flex-row sm:flex-wrap"
        onSubmit={(e) => {
          e.preventDefault();
          setOffset(0);
          setSearch(q.trim());
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t({ message: "Search by address or name", context: "CommsPeople, aria-label" })}
          placeholder={t({ message: "Search by address or name", context: "CommsPeople, placeholder" })}
          className="min-h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 sm:w-auto sm:min-w-48 sm:flex-1"
        />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={BTN_PRIMARY}>
            <Trans context="CommsPeople, button">Search
          </Trans></button>
          <button type="button" onClick={() => void downloadCsv()} className={BTN_SECONDARY}>
            <Trans context="CommsPeople, button">Download CSV
          </Trans></button>
        </div>
      </form>

      {listError && (
        <p role="alert" className="text-sm text-red-700">
          {listError}
        </p>
      )}

      {rows && rows.length === 0 && !listError && (
        <p className="text-sm text-gray-500">{search ? t({ message: "Nobody matches that search.", context: "people, empty list after a search" }) : t({ message: "Nobody is in the address book yet.", context: "people, empty list with no search" })}</p>
      )}

      {rows && rows.length > 0 && (
        // One list: under 640px each person is a stacked row with their initials and a label before each value; from
        // 640px up the same rows line up under the header as a table.
        <div className="rounded-xl border border-gray-200 bg-white" data-comms-people="">
          <div className="hidden grid-cols-1 gap-3 bg-gray-50 px-3 py-2 text-left text-sm font-medium text-gray-600 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.5fr)_4.5rem_minmax(0,1fr)]" aria-hidden="true">
            <span><Trans context="CommsPeople, th">Address</Trans></span>
            <span><Trans context="CommsPeople, th">Name</Trans></span>
            <span><Trans context="CommsPeople, th">First met</Trans></span>
            <span><Trans context="CommsPeople, th">Emails</Trans></span>
            <span><Trans context="CommsPeople, th">Stopped</Trans></span>
          </div>
          <ul>
            {rows.map((r) => (
              <li
                key={r.id}
                className={`flex grid-cols-1 gap-3 border-t border-gray-100 px-3 py-2 text-sm first:border-t-0 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.5fr)_4.5rem_minmax(0,1fr)] sm:items-center sm:first:border-t ${openId === r.id ? "bg-gray-50" : ""}`}
                data-comms-person={r.id}
              >
                <KitFace name={r.name || r.email} size={40} className="mt-1 shrink-0 sm:hidden" />
                <div className="min-w-0 flex-1 space-y-1 sm:contents">
                  {r.name ? <p className="font-semibold text-gray-900 sm:hidden">{r.name}</p> : null}
                  <div className="min-w-0">
                    <button type="button" className="inline-flex min-h-11 max-w-full items-center text-left text-gray-900 underline underline-offset-2 [overflow-wrap:anywhere]" onClick={() => setOpenId(r.id)}>
                      {r.email}
                    </button>
                    {r.userId && <span className="ml-2 text-xs text-gray-500"><Trans context="CommsPeople, span">member</Trans></span>}
                  </div>
                  <p className="hidden min-w-0 text-gray-700 sm:block">{r.name ?? ""}</p>
                  <p className="min-w-0 text-gray-500">
                    <span className="sm:hidden"><Trans context="CommsPeople, a label before the value on a phone">First met:</Trans> </span>
                    {r.firstSource}, {day(r.createdAt)}
                  </p>
                  <p className="text-gray-700">
                    <span className="sm:hidden"><Trans context="CommsPeople, a label before the value on a phone">Emails:</Trans> </span>
                    {r.messages}
                  </p>
                  {r.suppression ? (
                    <p className="text-gray-700">
                      <span className="sm:hidden"><Trans context="CommsPeople, a label before the value on a phone">Stopped:</Trans> </span>
                      {words(SUPPRESSION_WORDS, r.suppression)}
                    </p>
                  ) : (
                    <span className="hidden sm:block" />
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-3 py-2 text-sm text-gray-500">
            <span>
              <Trans context="CommsPeople, span">{offset + 1} to {offset + rows.length} of {total}</Trans>
            </span>
            <span className="flex gap-2">
              <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))} className={BTN_SECONDARY}>
                <Trans context="CommsPeople, button">Previous
              </Trans></button>
              <button type="button" disabled={offset + rows.length >= total} onClick={() => setOffset(offset + PAGE)} className={BTN_SECONDARY}>
                <Trans context="CommsPeople, button">Next
              </Trans></button>
            </span>
          </div>
        </div>
      )}

      {detailError && (
        <p role="alert" className="text-sm text-red-700">
          {detailError}
        </p>
      )}

      {detail && (
        <section aria-label={t({ message: "Person", context: "CommsPeople, aria-label" })} className="border border-gray-200 rounded-xl bg-white p-4 space-y-5">
          <div>
            <h3 className="text-lg font-semibold text-gray-900">{detail.person.email}</h3>
            <p className="text-sm text-gray-500">
              {personLine(detail)}
            </p>
          </div>

          {note && (
            <p role="status" className="text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-lg p-2">
              {note}
            </p>
          )}

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-gray-900"><Trans context="CommsPeople, h4">Email to this address</Trans></h4>
            {held ? (
              <div className="space-y-2">
                <p className="text-sm text-gray-700">
                  {stoppedLine(held)}
                </p>
                {complained && (
                  <label className="block text-sm text-gray-700">
                    <Trans context="people, a stopped address: the question asked before lifting a stop after a spam complaint">Why is it right to write to this address again?</Trans>
                    <textarea
                      value={restoreReason}
                      onChange={(e) => setRestoreReason(e.target.value)}
                      rows={2}
                      maxLength={400}
                      className="mt-1 block w-full border border-gray-300 rounded-lg p-2 text-sm bg-white text-gray-900"
                    />
                  </label>
                )}
                <button
                  type="button"
                  disabled={busy || (complained && !restoreReason.trim())}
                  onClick={() =>
                    void act(
                      `${API_BASE}/admin/comms/people/${encodeURIComponent(detail.person.id)}/restore`,
                      { reason: restoreReason.trim() },
                      t({ message: "Email to this address can go again.", context: "people, note after lifting a stop" }),
                    )
                  }
                  className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-800 disabled:opacity-40"
                >
                  <Trans context="CommsPeople, button">Lift the stop
                </Trans></button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-gray-700"><Trans context="CommsPeople, p">Email can go to this address. Essential mail always goes.</Trans></p>
                <label className="block text-sm text-gray-700">
                  <Trans context="people, label of the note field when stopping all email to an address">A note on why (optional)</Trans>
                  <input
                    value={stopNote}
                    onChange={(e) => setStopNote(e.target.value)}
                    maxLength={500}
                    className="mt-1 block w-full border border-gray-300 rounded-lg p-2 text-sm bg-white text-gray-900"
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      `${API_BASE}/admin/comms/people/${encodeURIComponent(detail.person.id)}/suppress`,
                      { detail: stopNote.trim() },
                      t({ message: "Email to this address is stopped, except essential mail.", context: "people, note after stopping all email to an address" }),
                    )
                  }
                  className="px-3 py-1.5 rounded-lg border border-red-300 bg-white text-sm text-red-700 disabled:opacity-40"
                >
                  <Trans context="CommsPeople, button">Stop all email to this address
                </Trans></button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-gray-900"><Trans context="CommsPeople, h4">What they agreed to</Trans></h4>
            <table className="w-full text-sm">
              <tbody>
                {detail.answers.map((a) => (
                  <tr key={a.kind} className="border-t border-gray-100">
                    <td className="py-1.5 pr-3 text-gray-800">{KIND_WORDS[a.kind].label}</td>
                    <td className="py-1.5 pr-3 font-medium text-gray-900">{a.state === "yes" ? t({ message: "Yes", context: "people, what they agreed to: a yes" }) : t({ message: "No", context: "people, what they agreed to: a no" })}</td>
                    <td className="py-1.5 text-gray-500">
                      {a.basis ? words(BASIS_WORDS, a.basis) : t({ message: "nothing said yet", context: "people, what they agreed to: no grounds recorded" })}
                      {a.source ? `, ${a.source}` : ""}
                      {a.pausedUntil ? `. ${t({ message: `Paused until ${new Date(a.pausedUntil).toLocaleDateString()}`, context: "people, what they agreed to: a pause with its end date" })}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-gray-900"><Trans context="CommsPeople, h4">Journeys</Trans></h4>
            {detail.journeys.length === 0 ? (
              <p className="text-sm text-gray-500"><Trans context="CommsPeople, p">On no journey.</Trans></p>
            ) : (
              <ul className="space-y-1">
                {detail.journeys.map((j) => (
                  <li key={j.id} className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
                    <span className="font-medium text-gray-900">{j.journeyKey}</span>
                    <span className="text-gray-500">
                      {journeyLine(j)}
                    </span>
                    {j.state === "active" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void act(
                            `${API_BASE}/admin/comms/people/${encodeURIComponent(detail.person.id)}/journeys/${encodeURIComponent(j.id)}/stop`,
                            {},
                            t({ message: "That journey is stopped for this person.", context: "people, note after stopping one journey" }),
                          )
                        }
                        className="px-2 py-0.5 rounded border border-gray-300 bg-white text-xs text-gray-800 disabled:opacity-40"
                      >
                        <Trans context="CommsPeople, button">Stop
                      </Trans></button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-gray-900"><Trans context="CommsPeople, h4">Every email</Trans></h4>
            {detail.emails.length === 0 ? (
              <p className="text-sm text-gray-500"><Trans context="CommsPeople, p">Nothing has been written to this address yet.</Trans></p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-gray-600">
                    <tr>
                      <th className="py-1 pr-3 font-medium"><Trans context="CommsPeople, th">When</Trans></th>
                      <th className="py-1 pr-3 font-medium"><Trans context="CommsPeople, th">Subject</Trans></th>
                      <th className="py-1 pr-3 font-medium"><Trans context="CommsPeople, th">Kind</Trans></th>
                      <th className="py-1 font-medium"><Trans context="CommsPeople, th">What became of it</Trans></th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.emails.map((m) => (
                      <tr key={m.id} className="border-t border-gray-100 align-top">
                        <td className="py-1.5 pr-3 text-gray-500 whitespace-nowrap">{when(m.createdAt)}</td>
                        <td className="py-1.5 pr-3 text-gray-900">{m.subject}</td>
                        <td className="py-1.5 pr-3 text-gray-500">
                          {m.kind}, {m.origin}
                        </td>
                        <td className="py-1.5 text-gray-700">
                          {words(STATUS_WORDS, m.status)}
                          {m.skipReason ? `: ${words(SKIP_WORDS, m.skipReason)}` : ""}
                          {m.lastError ? ` (${m.lastError})` : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
