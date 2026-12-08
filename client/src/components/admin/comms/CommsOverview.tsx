/**
 * OVERVIEW, in the Comms section of Admin (the comms build spec 5.15 and 6).
 *
 * The village's email summed up on one screen:
 *
 *   the setup banner   until the six required items of Comms Settings are
 *                      green, read from the same checklist that screen shows;
 *   the last 30 days   how many emails were written, delivered, bounced,
 *                      refused, skipped or rehearsed, and of which kind;
 *   the next 7 days    what is waiting in the post office, soonest first, and
 *                      the letters scheduled to go;
 *   each journey       on or off, and how many people are walking it;
 *   failures           every email that did not reach its person lately;
 *   Run now            the post office, the journeys and the time votes, moved
 *                      forward by hand (`POST /api/admin/comms/run`). The
 *                      scheduler runs them on its own; this is for a founder
 *                      who wants to see a change land now, and for the e2e
 *                      suites, which run with the scheduler off.
 *
 * Light-only, like every admin surface: fixed grays on fixed white.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { EMAIL_KINDS, MESSAGE_STATUSES, type EmailKind, type MessageStatus } from "@shared/comms/kinds";
import { refusal } from "@/components/admin/adminApi";
import { commsCall, whenOf, type OverviewPayload } from "./commsSettingsApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg, plural } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { ChevronDown } from "lucide-react";
import { LINK_DOOR } from "@/components/journey/look";

const KIND_LABEL: Record<EmailKind, MessageDescriptor> = {
  essential: msg({ message: "Asked for (password links, confirmations)", context: "comms overview, kind of email: the reader asked for it" }),
  events: msg({ message: "Gatherings", context: "comms overview, kind of email: gatherings" }),
  paths: msg({ message: "Paths and welcomes", context: "comms overview, kind of email: paths and welcomes" }),
  letters: msg({ message: "Letters", context: "comms overview, kind of email: letters" }),
  notices: msg({ message: "Member notices", context: "comms overview, kind of email: member notices" }),
};

const STATUS_LABEL: Record<MessageStatus, MessageDescriptor> = {
  queued: msg({ message: "Waiting", context: "comms overview, what became of an email: waiting to go" }),
  sending: msg({ message: "Sending", context: "comms overview, what became of an email: going out now" }),
  sent: msg({ message: "Accepted by Resend", context: "comms overview, what became of an email: the provider took it" }),
  delivered: msg({ message: "Delivered", context: "comms overview, what became of an email: it arrived" }),
  bounced: msg({ message: "Bounced", context: "comms overview, what became of an email: it came back" }),
  complained: msg({ message: "Marked as spam", context: "comms overview, what became of an email: the reader marked it as spam" }),
  failed: msg({ message: "Refused", context: "comms overview, what became of an email: the provider refused it" }),
  skipped: msg({ message: "Not sent", context: "comms overview, what became of an email: it was left out" }),
  expired: msg({ message: "Too late to send", context: "comms overview, what became of an email: its time passed" }),
  rehearsed: msg({ message: "Rehearsed", context: "comms overview, what became of an email: it went to the rehearsal inbox" }),
  cancelled: msg({ message: "Cancelled", context: "comms overview, what became of an email: it was cancelled" }),
};

/** What each "run now" job does, in a founder's words. A job the server adds later shows its own name. */
const JOB_LABEL: Record<string, MessageDescriptor> = {
  drain: msg({ message: "Send what is due now", context: "comms overview, run now button: send the due emails" }),
  journeys: msg({ message: "Move the journeys forward", context: "comms overview, run now button: move the journeys on" }),
  polls: msg({ message: "Settle the time votes", context: "comms overview, run now button: settle the time votes" }),
  letters: msg({ message: "Send the letters that are due", context: "comms overview, run now button: send the due letters" }),
};

function jobName(job: string): string {
  return JOB_LABEL[job] ? i18n._(JOB_LABEL[job]) : job;
}

function journeyName(key: string): string {
  if (key === "gathering.going") return i18n._(msg({ message: "Gatherings, for everybody who said yes", context: "comms overview, name of a journey" }));
  if (key === "gathering.host") return i18n._(msg({ message: "Gatherings, for the host", context: "comms overview, name of a journey" }));
  if (key === "member.welcome") return i18n._(msg({ message: "Welcome for a new member", context: "comms overview, name of a journey" }));
  if (key === "joining.request") return i18n._(msg({ message: "Somebody asking to join", context: "comms overview, name of a journey" }));
  if (key.startsWith("path.")) {
    const pathName = key.slice("path.".length).replace(/-/g, " ");
    return i18n._(msg({ message: `The ${pathName} path`, context: "comms overview, name of a path journey" }));
  }
  return key;
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="border border-gray-200 rounded-xl bg-white px-3 py-2 min-w-[120px] flex-1">
      <div className="text-xl font-semibold text-gray-900">{value}</div>
      <div className="text-xs text-gray-600">{label}</div>
    </div>
  );
}

export default function CommsOverview({ password }: { password: string }) {
  const { t } = useLingui();
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<{ job: string; summary: Record<string, number>; ranAt: string } | null>(null);

  const load = useCallback(async () => {
    const r = await commsCall<OverviewPayload>("/admin/comms/overview", password);
    if (r.ok) {
      setData(r.data);
      setFailed(null);
    } else {
      setFailed(refusal(r.data, t({ message: "The overview could not be read.", context: "comms overview, when the numbers cannot be read" })));
    }
  }, [password, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (job: string) => {
    setRunning(job);
    const r = await commsCall<{ job: string; summary: Record<string, number>; ranAt: string }>("/admin/comms/run", password, {
      method: "POST",
      body: { job },
    });
    setRunning(null);
    if (!r.ok) {
      toast.error(refusal(r.data, t({ message: "That job did not run.", context: "comms overview, run now: the job failed" })));
      return;
    }
    setLastRun(r.data);
    const jobWords = jobName(job);
    toast.success(t({ message: `${jobWords}: done`, context: "comms overview, run now: the job finished" }));
    await load();
  };

  if (!data) {
    return (
      <div>
        <h2 className="text-xl font-bold text-gray-900"><Trans context="CommsOverview, h2">Overview</Trans></h2>
        {failed ? (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-4" role="alert">
            {failed}
          </p>
        ) : (
          <div className="text-center py-12 text-muted-foreground"><Trans context="CommsOverview, div">Loading...</Trans></div>
        )}
      </div>
    );
  }

  const { setup, numbers, upcoming } = data;
  const written = Object.values(numbers.byStatus).reduce((n, v) => n + v, 0);
  const waitingCount = upcoming.total;
  const shownCount = upcoming.next.length;
  /** One journey's state line: on or off, whether it is edited here, and how many are walking it. */
  const journeyLine = (j: (typeof data.journeys)[number]) => {
    const state = j.state === "on" ? t({ message: "On", context: "comms overview, journey state: on" }) : t({ message: "Off", context: "comms overview, journey state: off" });
    const active = j.active;
    return j.edited
      ? t({ message: `${state}, edited here, ${active} walking it now`, context: "comms overview, one journey: state, edited by this village, how many are on it" })
      : t({ message: `${state}, ${active} walking it now`, context: "comms overview, one journey: state and how many are on it" });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-gray-900"><Trans context="CommsOverview, h2">Overview</Trans></h2>
        <p className="text-sm text-gray-500 mt-1"><Trans context="CommsOverview, p">The village's email: what went out, what is waiting, and anything that needs a person.</Trans></p>
      </div>

      {!setup.ready && (
        <div className="border border-amber-300 bg-amber-50 rounded-xl p-4" role="status">
          <p className="text-sm font-semibold text-amber-900">
            <Trans context="CommsOverview, p">Setup is not finished: {setup.done} of {setup.total} required steps done.
          </Trans></p>
          {/* The steps are Comms Settings' own checklist: here they stay folded, so the page says them once. */}
          <details className="group mt-1" data-comms-setup-steps="">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-amber-900 [&::-webkit-details-marker]:hidden">
              <Trans context="CommsOverview, the fold that holds the setup steps still open">Show the steps left</Trans>
              <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="list-disc pl-5 text-sm text-amber-900 space-y-1">
              {setup.open.map((o) => (
                <li key={o.key}>
                  {o.label}. {o.fix}
                </li>
              ))}
            </ul>
          </details>
          <a href="/admin?tab=comms-settings" className={`${LINK_DOOR} text-sm`}>
            <Trans context="CommsOverview, a">Open Comms Settings
          </Trans></a>
        </div>
      )}
      {data.paused && (
        <p className="text-sm border border-amber-300 bg-amber-50 text-amber-900 rounded-xl px-4 py-3" role="status">
          <Trans context="CommsOverview, p">Pause all is on. Gathering emails, path emails and letters wait in the queue until it is lifted in Comms Settings.
        </Trans></p>
      )}
      {data.lifecycle === "preview" && (
        <p className="text-sm border border-gray-200 bg-white text-gray-700 rounded-xl px-4 py-3">
          <Trans context="CommsOverview, p">Comms is rehearsing: every gathering, path and letter email goes to the rehearsal inbox.
        </Trans></p>
      )}

      <section aria-labelledby="comms-numbers">
        <h3 id="comms-numbers" className="text-base font-semibold text-gray-900 mb-2">
          <Trans context="CommsOverview, h3">The last {numbers.days} days
        </Trans></h3>
        <div className="flex flex-wrap gap-2">
          <Tile label={t({ message: "Written", context: "CommsOverview, label" })} value={written} />
          {MESSAGE_STATUSES.filter((s) => numbers.byStatus[s]).map((s) => (
            <Tile key={s} label={i18n._(STATUS_LABEL[s])} value={numbers.byStatus[s]} />
          ))}
        </div>
        {written > 0 && (
          <ul className="text-sm text-gray-700 mt-3 space-y-1">
            {EMAIL_KINDS.filter((k) => numbers.byKind[k]).map((k) => (
              <li key={k}>
                {i18n._(KIND_LABEL[k])}: {numbers.byKind[k]}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="comms-upcoming">
        <h3 id="comms-upcoming" className="text-base font-semibold text-gray-900 mb-2">
          <Trans context="CommsOverview, h3">The next {upcoming.days} days
        </Trans></h3>
        {upcoming.total === 0 && upcoming.letters.length === 0 ? (
          <p className="text-sm text-gray-600"><Trans context="CommsOverview, p">Nothing is waiting to go.</Trans></p>
        ) : (
          <>
            {upcoming.total > 0 && (
              <p className="text-sm text-gray-600 mb-2">
                {waitingCount > shownCount
                  ? t({ message: `${plural(waitingCount, { one: "# email", other: "# emails" })} waiting, the first ${shownCount} below.`, context: "comms overview, next days: how many emails wait, when only the first few are listed" })
                  : t({ message: `${plural(waitingCount, { one: "# email", other: "# emails" })} waiting.`, context: "comms overview, next days: how many emails wait" })}
              </p>
            )}
            <ul className="divide-y divide-gray-100 border border-gray-200 rounded-xl bg-white">
              {upcoming.letters.map((l) => (
                <li key={l.id} className="px-4 py-2 text-sm">
                  <span className="text-gray-500">{whenOf(l.scheduledFor)}</span>{" "}
                  <span className="text-gray-900"><Trans context="CommsOverview, span">Letter: {l.subject}</Trans></span>{" "}
                  <span className="text-gray-500"><Trans context="CommsOverview, span">to {l.recipientCount}</Trans></span>
                </li>
              ))}
              {upcoming.next.map((m) => (
                <li key={m.id} className="px-4 py-2 text-sm">
                  <span className="text-gray-500">{m.at ? whenOf(m.at) : t({ message: "As soon as the post office runs", context: "comms overview, next days: an email with no set time" })}</span>{" "}
                  <span className="text-gray-900">{m.subject}</span>{" "}
                  <span className="text-gray-500">
                    ({m.journeyKey ? journeyName(m.journeyKey) : m.origin})
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="comms-journeys">
        <h3 id="comms-journeys" className="text-base font-semibold text-gray-900 mb-2">
          <Trans context="CommsOverview, h3">Journeys
        </Trans></h3>
        <ul className="divide-y divide-gray-100 border border-gray-200 rounded-xl bg-white">
          {data.journeys.map((j) => (
            <li key={j.key} className="px-4 py-2 text-sm flex flex-col gap-0.5">
              <span className="text-gray-900">{journeyName(j.key)}</span>
              <span className="text-gray-600">{journeyLine(j)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="comms-failures">
        <h3 id="comms-failures" className="text-base font-semibold text-gray-900 mb-2">
          <Trans context="CommsOverview, h3">Emails that did not arrive
        </Trans></h3>
        {data.failures.length === 0 ? (
          <p className="text-sm text-gray-600"><Trans context="CommsOverview, p">None in the last {numbers.days} days.</Trans></p>
        ) : (
          <ul className="divide-y divide-gray-100 border border-gray-200 rounded-xl bg-white">
            {data.failures.map((f) => (
              <li key={f.id} className="px-4 py-2 text-sm">
                <div className="text-gray-900">
                  {f.subject} <span className="text-gray-500"><Trans context="CommsOverview, span">to {f.toEmail}</Trans></span>
                </div>
                <div className="text-xs text-gray-600">
                  {STATUS_LABEL[f.status as MessageStatus] ? i18n._(STATUS_LABEL[f.status as MessageStatus]) : f.status}, {whenOf(f.at)}
                  {f.lastError ? `: ${f.lastError}` : ""}
                </div>
              </li>
            ))}
          </ul>
        )}
        <a href="/admin?tab=comms-sent" className={`${LINK_DOOR} mt-2 text-sm`}>
          <Trans context="CommsOverview, a">Every email is in Sent mail
        </Trans></a>
      </section>

      <section aria-labelledby="comms-run-now" className="border-t border-gray-100 pt-5">
        <h3 id="comms-run-now" className="text-base font-semibold text-gray-900">
          <Trans context="CommsOverview, h3">Run now
        </Trans></h3>
        <p className="text-sm text-gray-600 mt-1">
          <Trans context="CommsOverview, p">The post office and the journeys run by themselves every few minutes. Press one to move it along now.
        </Trans></p>
        <div className="flex flex-wrap gap-2 mt-3">
          {data.jobs.map((job) => (
            <button
              key={job}
              type="button"
              onClick={() => run(job)}
              disabled={running !== null}
              className="min-h-[44px] px-4 text-sm rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-deep"
            >
              {running === job ? t({ message: "Running...", context: "comms overview, run now button while the job runs" }) : jobName(job)}
            </button>
          ))}
        </div>
        {lastRun && (
          <p className="text-xs text-gray-600 mt-2" role="status">
            {jobName(lastRun.job)}:{" "}
            {Object.entries(lastRun.summary)
              .map(([k, v]) => `${k} ${v}`)
              .join(", ")}
            .
          </p>
        )}
      </section>
    </div>
  );
}
