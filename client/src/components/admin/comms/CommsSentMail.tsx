/**
 * SENT MAIL, in the Comms section of Admin (the comms build spec 5.1 and 6):
 * every email the village has written, what became of each, and the two things
 * a person running the village's email may do about one.
 *
 * Reads `GET /api/admin/comms/messages` (a filtered page) and
 * `GET /api/admin/comms/messages/:id` (one email, its words and its delivery
 * reports), and acts through `POST .../:id/retry` and `POST .../:id/cancel`.
 * server/routes/commsSent.ts says who may, and why a retry is sometimes
 * refused.
 *
 * THE WORDS RENDER IN A SANDBOX. An email's HTML is shown in an iframe with
 * `sandbox` set and nothing allowed, so nothing in it can run, submit, or reach
 * this page. The plain-text part is shown as text.
 *
 * NOT MODULE-GATED: essential mail and notices go out whatever the comms module
 * says, so the record of them has to be readable while it is off.
 *
 * Light-only, like every admin surface: fixed grays on fixed white.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { EmailKind, MessageStatus, SkipReason } from "@shared/comms/kinds";
import { EMAIL_KINDS, MESSAGE_STATUSES } from "@shared/comms/kinds";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/journey/look";
import { PhoneFilter } from "@/components/admin/PhoneFilter";
import { whenOfIso } from "./commsSettingsApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg, plural } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";

interface MessageRow {
  id: string;
  createdAt: string;
  sentAt: string | null;
  toEmail: string;
  kind: EmailKind;
  origin: string;
  subject: string;
  status: MessageStatus;
  skipReason: SkipReason | null;
  attempts: number;
  lastError: string | null;
  rehearsalTo: string | null;
  hasBody: boolean;
}

interface ListAnswer {
  messages: MessageRow[];
  total: number;
  page: number;
  pageSize: number;
  origins: Array<{ origin: string; count: number }>;
  /** Months an email and its words are kept, as the village is set now; null when unknown. */
  retentionMonths?: number | null;
}

/** The keeping rule in one sentence, with the number when the server sent it. */
function keptFor(months: number | null | undefined): string {
  const how = months
    ? i18n._(msg({ message: plural(months, { one: "for # month, as the village is set now (Comms Settings, Dials)", other: "for # months, as the village is set now (Comms Settings, Dials)" }), context: "sent mail, how long an email is kept: the number of months" }))
    : i18n._(msg({ message: "for as long as the village's email record setting says", context: "sent mail, how long an email is kept: no number known" }));
  return i18n._(msg({ message: `An email and its words are kept ${how}. The words of essential mail are never kept.`, context: "sent mail, the keeping rule in one sentence" }));
}

interface Detail extends MessageRow {
  replyTo: string | null;
  bodyHtml: string | null;
  bodyText: string | null;
  attachments: Array<{ filename: string; contentType: string; bytes: number }>;
  templateKey: string | null;
  journeyKey: string | null;
  stepKey: string | null;
  provider: string | null;
  providerMessageId: string | null;
  sendAfter: string | null;
  nextAttemptAt: string | null;
  expiresAt: string | null;
  deliveredAt: string | null;
  bouncedAt: string | null;
  complainedAt: string | null;
  wordsNote: string | null;
}

interface DetailAnswer {
  message: Detail;
  reports: Array<{ id: string; type: string; receivedAt: string; processedAt: string | null; outcome: string | null }>;
  canRetry: boolean;
  canCancel: boolean;
}

interface Filters {
  status: string;
  kind: string;
  origin: string;
  q: string;
  from: string;
  to: string;
}

const NO_FILTERS: Filters = { status: "", kind: "", origin: "", q: "", from: "", to: "" };

/** What each status means to somebody reading the list. Keyed by the union, so a new status cannot render blank. */
const STATUS_LABEL: Record<MessageStatus, MessageDescriptor> = {
  queued: msg({ message: "Waiting to go", context: "sent mail, what became of an email: waiting to go" }),
  sending: msg({ message: "Sending", context: "sent mail, what became of an email: going out now" }),
  sent: msg({ message: "Sent", context: "sent mail, what became of an email: it went" }),
  delivered: msg({ message: "Delivered", context: "sent mail, what became of an email: it arrived" }),
  bounced: msg({ message: "Bounced", context: "sent mail, what became of an email: it came back" }),
  complained: msg({ message: "Marked as spam", context: "sent mail, what became of an email: the reader marked it as spam" }),
  failed: msg({ message: "Failed", context: "sent mail, what became of an email: it failed" }),
  skipped: msg({ message: "Not sent", context: "sent mail, what became of an email: it was left out" }),
  expired: msg({ message: "Too late, not sent", context: "sent mail, what became of an email: its time passed" }),
  rehearsed: msg({ message: "Sent to the rehearsal inbox", context: "sent mail, what became of an email: it went to the rehearsal inbox" }),
  cancelled: msg({ message: "Cancelled", context: "sent mail, what became of an email: it was cancelled" }),
};

const STATUS_TONE: Record<MessageStatus, string> = {
  queued: "border-gray-300 bg-gray-50 text-gray-700",
  sending: "border-gray-300 bg-gray-50 text-gray-700",
  sent: "border-sky-200 bg-sky-50 text-sky-800",
  delivered: "border-emerald-200 bg-emerald-50 text-emerald-800",
  bounced: "border-red-200 bg-red-50 text-red-700",
  complained: "border-red-200 bg-red-50 text-red-700",
  failed: "border-red-200 bg-red-50 text-red-700",
  skipped: "border-amber-200 bg-amber-50 text-amber-800",
  expired: "border-amber-200 bg-amber-50 text-amber-800",
  rehearsed: "border-violet-200 bg-violet-50 text-violet-800",
  cancelled: "border-gray-300 bg-gray-50 text-gray-600",
};

const KIND_LABEL: Record<EmailKind, MessageDescriptor> = {
  essential: msg({ message: "Essential", context: "sent mail, kind of email: the reader asked for it" }),
  events: msg({ message: "Gatherings", context: "sent mail, kind of email: gatherings" }),
  paths: msg({ message: "Paths", context: "sent mail, kind of email: paths" }),
  letters: msg({ message: "Letters", context: "sent mail, kind of email: letters" }),
  notices: msg({ message: "Notices", context: "sent mail, kind of email: member notices" }),
};

/** Why an email was not sent, finishing the sentence "Not sent, because". */
const SKIP_LABEL: Record<SkipReason, MessageDescriptor> = {
  no_permission: msg({ message: "they have not said yes to this kind of email", context: "sent mail, why an email was not sent, finishing the sentence Not sent, because: no yes on record" }),
  suppressed: msg({ message: "the address is on the list that receives essential mail only", context: "sent mail, why an email was not sent, finishing the sentence Not sent, because: address stopped" }),
  over_cap: msg({ message: "they had already had their automated emails for the day", context: "sent mail, why an email was not sent, finishing the sentence Not sent, because: over the daily limit" }),
  paused: msg({ message: "all email was paused", context: "sent mail, why an email was not sent, finishing the sentence Not sent, because: email paused" }),
  module_off: msg({ message: "Village Comms is switched off", context: "sent mail, why an email was not sent, finishing the sentence Not sent, because: comms off" }),
  not_configured: msg({ message: "sending is not set up yet", context: "sent mail, why an email was not sent, finishing the sentence Not sent, because: sending not set up" }),
  bad_address: msg({ message: "the address cannot be written to", context: "sent mail, why an email was not sent, finishing the sentence Not sent, because: bad address" }),
  expired: msg({ message: "it was too late to be worth sending", context: "sent mail, why an email was not sent, finishing the sentence Not sent, because: too late" }),
  duplicate: msg({ message: "the same email had already been written", context: "sent mail, why an email was not sent, finishing the sentence Not sent, because: duplicate" }),
};

/** The same day and time as the Tower's record writes them ("7 Dec 2026, 14:05"). */
const at = (iso: string | null): string => whenOfIso(iso);

function StatusBadge({ status }: { status: MessageStatus }) {
  // self-start: on a phone the row is a column, and a column stretches its
  // children, which turned the badge into a bar the width of the screen.
  return (
    <span
      className={`inline-block self-start rounded-full border px-2 py-0.5 text-xs font-medium sm:self-center ${STATUS_TONE[status] ?? STATUS_TONE.queued}`}
    >
      {STATUS_LABEL[status] ? i18n._(STATUS_LABEL[status]) : status}
    </span>
  );
}

function query(filters: Filters, page: number): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v.trim()) p.set(k, v.trim());
  if (page > 0) p.set("page", String(page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export default function CommsSentMail({ password }: { password: string }) {
  const { t } = useLingui();
  const [draft, setDraft] = useState<Filters>(NO_FILTERS);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [page, setPage] = useState(0);
  const [list, setList] = useState<ListAnswer | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailAnswer | null>(null);
  const [detailProblem, setDetailProblem] = useState("");
  const [acting, setActing] = useState(false);
  const detailRef = useRef<HTMLElement | null>(null);

  // The email opens below a list of fifty, which on a phone is out of sight,
  // so choosing one brings it into view: once it has LOADED, because before
  // that the section is one short line at the foot of the page and there is no
  // room below it to scroll its top into view. Optional, because not every
  // browser (or test DOM) has scrollIntoView.
  const shownId = detail?.message.id ?? null;
  useEffect(() => {
    if (shownId) detailRef.current?.scrollIntoView?.({ block: "start" });
  }, [shownId]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/comms/messages${query(filters, page)}`, { headers: authHeaders(password) });
      const body = await res.json().catch(() => null);
      if (res.ok && body) {
        setList(body as ListAnswer);
        setProblem("");
      } else {
        setList(null);
        setProblem(refusal(body, t({ message: "The record of sent mail could not be read.", context: "sent mail, when the list cannot be read" })));
      }
    } catch {
      setList(null);
      setProblem(t({ message: "The record of sent mail could not be read. Check your connection, then reload.", context: "sent mail, when the list cannot be reached" }));
    }
    setLoading(false);
  }, [filters, page, password, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = useCallback(
    async (id: string) => {
      setOpenId(id);
      setDetail(null);
      setDetailProblem("");
      try {
        const res = await fetch(`${API_BASE}/admin/comms/messages/${encodeURIComponent(id)}`, { headers: authHeaders(password) });
        const body = await res.json().catch(() => null);
        if (res.ok && body) setDetail(body as DetailAnswer);
        else setDetailProblem(refusal(body, t({ message: "This email could not be read.", context: "sent mail, when one email cannot be read" })));
      } catch {
        setDetailProblem(t({ message: "This email could not be read. Check your connection, then try again.", context: "sent mail, when one email cannot be reached" }));
      }
    },
    [password, t],
  );

  const act = async (id: string, action: "retry" | "cancel") => {
    setActing(true);
    try {
      const res = await fetch(`${API_BASE}/admin/comms/messages/${encodeURIComponent(id)}/${action}`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: "{}",
      });
      const body = await res.json().catch(() => null);
      if (res.ok) {
        toast.success(String(body?.message ?? (action === "retry" ? t({ message: "It is back in the queue.", context: "sent mail, toast after trying an email again" }) : t({ message: "It will not be sent.", context: "sent mail, toast after cancelling an email" }))));
        await Promise.all([load(), open(id)]);
      } else {
        toast.error(refusal(body, action === "retry" ? t({ message: "It could not be tried again.", context: "sent mail, toast when trying an email again fails" }) : t({ message: "It could not be cancelled.", context: "sent mail, toast when cancelling an email fails" })));
      }
    } catch {
      toast.error(t({ message: "That did not reach the server. Check your connection, then try again.", context: "CommsSentMail, toast" }));
    }
    setActing(false);
  };

  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(0);
    setFilters({ ...draft });
  };

  const clear = () => {
    setDraft(NO_FILTERS);
    setPage(0);
    setFilters(NO_FILTERS);
  };

  const pages = list ? Math.max(1, Math.ceil(list.total / list.pageSize)) : 1;
  const pageNumber = page + 1;
  const field = "min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
  const label = "mb-1 block text-xs font-medium text-gray-700";
  const button = BTN_SECONDARY;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-xl font-semibold text-gray-900"><Trans context="CommsSentMail, h2">Sent mail</Trans></h2>
            <p className="mt-2 text-sm text-gray-600">
              <Trans context="CommsSentMail, p">Every email the village writes is recorded here before it goes: password links, form replies, notices,
              reminders and letters. Each one says what became of it. {keptFor(list?.retentionMonths)}</Trans>
            </p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} className={button}>
            {loading ? t({ message: "Reading", context: "sent mail, reload button while the list is being read" }) : t({ message: "Reload", context: "sent mail, reload button" })}
          </button>
        </div>

        <div className="mt-4">
        <PhoneFilter chosen={(["status", "kind", "origin", "q", "from", "to"] as const).filter((k) => !!filters[k]).length}>
        <form onSubmit={apply} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="sent-status" className={label}><Trans context="CommsSentMail, label">What became of it</Trans></label>
            <select id="sent-status" className={field} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
              <option value="">{t({ message: "Any", context: "sent mail, filter by what became of it: any" })}</option>
              {MESSAGE_STATUSES.map((s) => (
                <option key={s} value={s}>{i18n._(STATUS_LABEL[s])}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sent-kind" className={label}><Trans context="CommsSentMail, label">Kind of email</Trans></label>
            <select id="sent-kind" className={field} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
              <option value="">{t({ message: "Any", context: "sent mail, filter by kind of email: any" })}</option>
              {EMAIL_KINDS.map((k) => (
                <option key={k} value={k}>{i18n._(KIND_LABEL[k])}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sent-origin" className={label}><Trans context="CommsSentMail, label">What wrote it</Trans></label>
            <select id="sent-origin" className={field} value={draft.origin} onChange={(e) => setDraft({ ...draft, origin: e.target.value })}>
              <option value="">{t({ message: "Anything", context: "sent mail, filter by what wrote it: anything" })}</option>
              {(list?.origins ?? []).map((o) => (
                <option key={o.origin} value={o.origin}>{`${o.origin} (${o.count})`}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sent-q" className={label}><Trans context="CommsSentMail, label">Address contains</Trans></label>
            <input id="sent-q" type="search" className={field} value={draft.q} placeholder={t({ message: "name@example.org", context: "CommsSentMail, placeholder" })} onChange={(e) => setDraft({ ...draft, q: e.target.value })} />
          </div>
          <div>
            <label htmlFor="sent-from" className={label}><Trans context="CommsSentMail, label">Written on or after</Trans></label>
            <input id="sent-from" type="date" className={field} value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          </div>
          <div>
            <label htmlFor="sent-to" className={label}><Trans context="CommsSentMail, label">Written on or before</Trans></label>
            <input id="sent-to" type="date" className={field} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
            <button type="submit" className={BTN_PRIMARY}>
              <Trans context="CommsSentMail, button">Show
            </Trans></button>
            <button type="button" onClick={clear} className={button}>
              <Trans context="CommsSentMail, button">Clear
            </Trans></button>
          </div>
        </form>
        </PhoneFilter>
        </div>
      </div>

      {problem && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {problem}
        </p>
      )}

      {list && (
        <div className="rounded-xl border border-gray-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 text-sm text-gray-600">
            <span>{t({ message: plural(list.total, { one: "# email", other: "# emails" }), context: "sent mail, how many emails the list holds" })}</span>
            {pages > 1 && (
              <span className="flex items-center gap-2">
                <button type="button" className={button} disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>
                  <Trans context="CommsSentMail, button">Newer
                </Trans></button>
                <span>{t({ message: `Page ${pageNumber} of ${pages}`, context: "sent mail, which page of the list this is" })}</span>
                <button type="button" className={button} disabled={page + 1 >= pages || loading} onClick={() => setPage(page + 1)}>
                  <Trans context="CommsSentMail, button">Older
                </Trans></button>
              </span>
            )}
          </div>
          {list.messages.length === 0 ? (
            <p className="px-4 py-6 text-sm text-gray-500"><Trans context="CommsSentMail, p">No email matches these filters.</Trans></p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {list.messages.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => void open(m.id)}
                    aria-expanded={openId === m.id}
                    className={`flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-gray-50 sm:flex-row sm:items-center sm:gap-4 ${openId === m.id ? "bg-gray-50" : ""}`}
                  >
                    <span className="w-40 shrink-0 text-xs text-gray-500">{at(m.createdAt)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-gray-900">{m.subject}</span>
                      {/* What wrote it is a template's id: it stays in the email's own facts and its filter, never on the row. */}
                      <span className="block truncate text-xs text-gray-600">{`${m.toEmail} · ${KIND_LABEL[m.kind] ? i18n._(KIND_LABEL[m.kind]) : m.kind}`}</span>
                    </span>
                    <StatusBadge status={m.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {openId && (
        <section ref={detailRef} aria-label={t({ message: "The email", context: "CommsSentMail, aria-label" })} className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h3 className="text-lg font-semibold text-gray-900">{detail?.message.subject ?? t({ message: "Reading this email", context: "sent mail, heading of an email while it loads" })}</h3>
            <button type="button" className={button} onClick={() => { setOpenId(null); setDetail(null); }}>
              <Trans context="CommsSentMail, button">Close
            </Trans></button>
          </div>
          {detailProblem && (
            <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {detailProblem}
            </p>
          )}
          {detail && <EmailDetail answer={detail} acting={acting} onAct={(action) => void act(detail.message.id, action)} />}
        </section>
      )}
    </div>
  );
}

function EmailDetail({ answer, acting, onAct }: { answer: DetailAnswer; acting: boolean; onAct: (action: "retry" | "cancel") => void }) {
  const { t } = useLingui();
  const m = answer.message;
  const subject = m.subject;
  const facts: Array<[string, string]> = [
    [t({ message: "To", context: "sent mail, one email's facts: who it went to" }), m.toEmail],
    [t({ message: "What became of it", context: "sent mail, one email's facts: its status" }), STATUS_LABEL[m.status] ? i18n._(STATUS_LABEL[m.status]) : m.status],
    [t({ message: "Kind", context: "sent mail, one email's facts: its kind" }), KIND_LABEL[m.kind] ? i18n._(KIND_LABEL[m.kind]) : m.kind],
    [t({ message: "What wrote it", context: "sent mail, one email's facts: the template or part that wrote it" }), m.origin],
    [t({ message: "Written", context: "sent mail, one email's facts: when it was written" }), at(m.createdAt)],
  ];
  if (m.sentAt) facts.push([t({ message: "Handed to the provider", context: "sent mail, one email's facts: when the provider took it" }), at(m.sentAt)]);
  if (m.deliveredAt) facts.push([t({ message: "Delivered", context: "sent mail, one email's facts: when it arrived" }), at(m.deliveredAt)]);
  if (m.bouncedAt) facts.push([t({ message: "Bounced", context: "sent mail, one email's facts: when it came back" }), at(m.bouncedAt)]);
  if (m.complainedAt) facts.push([t({ message: "Marked as spam", context: "sent mail, one email's facts: when the reader marked it as spam" }), at(m.complainedAt)]);
  if (m.status === "skipped" && m.skipReason) facts.push([t({ message: "Not sent, because", context: "sent mail, one email's facts: why it was not sent" }), SKIP_LABEL[m.skipReason] ? i18n._(SKIP_LABEL[m.skipReason]) : m.skipReason]);
  if (m.rehearsalTo) facts.push([t({ message: "Sent instead to", context: "sent mail, one email's facts: the rehearsal address it went to" }), m.rehearsalTo]);
  if (m.replyTo) facts.push([t({ message: "Replies go to", context: "sent mail, one email's facts: the reply address" }), m.replyTo]);
  if (m.status === "queued" && m.sendAfter) facts.push([t({ message: "Goes no earlier than", context: "sent mail, one email's facts: the earliest time it may go" }), at(m.sendAfter)]);
  if (m.status === "queued" && m.nextAttemptAt) facts.push([t({ message: "Next try", context: "sent mail, one email's facts: when it will be tried again" }), at(m.nextAttemptAt)]);
  if (m.expiresAt) facts.push([t({ message: "Worth sending until", context: "sent mail, one email's facts: when it is too late to send" }), at(m.expiresAt)]);
  if (m.attempts) facts.push([t({ message: "Tries", context: "sent mail, one email's facts: how many times it was tried" }), String(m.attempts)]);
  if (m.lastError) facts.push([t({ message: "What the provider said", context: "sent mail, one email's facts: the provider's last answer" }), m.lastError]);
  const button = BTN_SECONDARY;

  return (
    <div className="mt-4 space-y-5">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-medium text-gray-600">{k}</dt>
            <dd className="break-words text-gray-900">{v}</dd>
          </div>
        ))}
      </dl>

      {(answer.canRetry || answer.canCancel) && (
        <div className="flex flex-wrap gap-2">
          {answer.canRetry && (
            <button type="button" className={button} disabled={acting} onClick={() => onAct("retry")}>
              <Trans context="CommsSentMail, button">Try again
            </Trans></button>
          )}
          {answer.canCancel && (
            <button type="button" className={button} disabled={acting} onClick={() => onAct("cancel")}>
              <Trans context="CommsSentMail, button">Cancel this email
            </Trans></button>
          )}
        </div>
      )}

      {answer.reports.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-gray-900"><Trans context="CommsSentMail, h4">What the provider reported</Trans></h4>
          <ul className="mt-2 space-y-1 text-sm text-gray-700">
            {answer.reports.map((r) => (
              <li key={r.id}>{`${at(r.receivedAt)}: ${r.type.replace(/^email\./, "").replace(/_/g, " ")}${r.outcome ? ` (${r.outcome.replace(/_/g, " ")})` : ""}`}</li>
            ))}
          </ul>
        </div>
      )}

      {m.attachments.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-gray-900"><Trans context="CommsSentMail, h4">Attached</Trans></h4>
          <ul className="mt-2 space-y-1 text-sm text-gray-700">
            {m.attachments.map((a, i) => (
              <li key={`${a.filename}-${i}`}>{`${a.filename} (${a.contentType}, ${Math.max(1, Math.round(a.bytes / 1024))} KB)`}</li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h4 className="text-sm font-semibold text-gray-900"><Trans context="CommsSentMail, h4">The words</Trans></h4>
        {m.wordsNote ? (
          <p className="mt-2 text-sm text-gray-600">{m.wordsNote}</p>
        ) : (
          <div className="mt-2 space-y-3">
            {m.bodyHtml && (
              <iframe
                title={t({ message: `The email: ${subject}`, context: "sent mail, title of the frame that shows one email's words" })}
                sandbox=""
                srcDoc={m.bodyHtml}
                className="h-96 w-full rounded-lg border border-gray-200 bg-white"
              />
            )}
            {m.bodyText && (
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-800">
                {m.bodyText}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
