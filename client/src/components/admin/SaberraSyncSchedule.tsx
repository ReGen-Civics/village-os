/**
 * The schedule beside Sync now, and the report of every run under it.
 *
 * The founder's words to the vendor, 2026-10-13: a polling schedule beside the
 * Sync now button, live in the module's settings, "with a full report of each
 * run". So the schedule is one choice saved through the module's own config
 * route, and every run, pressed or scheduled, is listed with what it read, what
 * it sent to the review queue, what it skipped, and why it stopped when it did.
 *
 * ── WHAT THIS SCREEN NEVER SHOWS ─────────────────────────────────────────
 *
 * The key, and anything the service wrote. The log the server keeps is typed
 * fields only (`shared/saberraSyncLog.ts`), so there is nothing of either to
 * show, and every line below is built here from those fields.
 *
 * ── THE TIME ─────────────────────────────────────────────────────────────
 *
 * Every time is the village's own, named, because the schedule runs on the
 * server's clock and a founder reads it on their own: "6:00 PM" with no zone is
 * a time two people read two ways.
 *
 * Light-only, by the founder's ruling on the admin workspace, like the panel
 * it sits in.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MODULES_BY_ID, SABERRA_POLL_SCHEDULES, saberraPollSchedule, type SaberraPollSchedule } from "@shared/modules";
import type { SyncFailureWhy, SyncKind, SyncRun, SyncRunsAnswer } from "@shared/saberraSyncLog";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";

const MODULE_ID = "saberra";

const selectCls =
  "border border-gray-200 rounded-lg px-2 py-1.5 text-sm min-h-[44px] bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-teal-deep";
const btnCls =
  "min-h-[44px] px-3 text-sm rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-teal-deep disabled:opacity-40";

/** How each schedule is offered. */
export const SCHEDULE_WORDS: Record<SaberraPollSchedule, MessageDescriptor> = {
  off: msg({ message: "Off", context: "sera sync, schedule choice" }),
  daily: msg({ message: "Daily", context: "sera sync, schedule choice" }),
  "every-6-hours": msg({ message: "Every 6 hours", context: "sera sync, schedule choice" }),
};

/** How a kind is named on this screen, as the server's `KIND_LABEL` names it. */
const KIND_WORDS: Record<SyncKind, MessageDescriptor> = {
  circle: msg({ message: "circle", context: "sera sync, kind of record" }),
  role: msg({ message: "role", context: "sera sync, kind of record" }),
  roleAssignment: msg({ message: "role assignment", context: "sera sync, kind of record" }),
  tension: msg({ message: "tension", context: "sera sync, kind of record" }),
  risk: msg({ message: "risk", context: "sera sync, kind of record" }),
};

const kindName = (k: SyncKind): string => (KIND_WORDS[k] ? i18n._(KIND_WORDS[k]) : k);

/** How a call failed, as `server/lib/saberraClient.ts` names it. */
export const WHY_WORDS: Record<SyncFailureWhy, MessageDescriptor> = {
  "no-session": msg({ message: "no session was open", context: "sera sync, why a call failed" }),
  refused: msg({ message: "the call did not go through", context: "sera sync, why a call failed" }),
  unreadable: msg({ message: "the reply could not be read", context: "sera sync, why a call failed" }),
  "vendor-error": msg({ message: "the service said no", context: "sera sync, why a call failed" }),
};

/** Why a call failed, in words; an unknown reason reads as a plain failure. */
export const whyWords = (why: string): string =>
  WHY_WORDS[why as SyncFailureWhy] ? i18n._(WHY_WORDS[why as SyncFailureWhy]) : i18n._(msg({ message: "it failed", context: "sera sync, a failure with no known reason" }));

const OUTCOME_WORDS: Record<SyncRun["outcome"], MessageDescriptor> = {
  landed: msg({ message: "Sent to the review queue", context: "sera sync, outcome of a run" }),
  "no-change": msg({ message: "No changes", context: "sera sync, outcome of a run" }),
  failed: msg({ message: "Failed", context: "sera sync, outcome of a run" }),
  "not-run": msg({ message: "Not run", context: "sera sync, outcome of a run" }),
};

const TRIGGER_WORDS: Record<SyncRun["trigger"], MessageDescriptor> = {
  scheduled: msg({ message: "Scheduled", context: "sera sync, what started a run" }),
  "by-hand": msg({ message: "By hand", context: "sera sync, what started a run" }),
};

const OUTCOME_TONE: Record<SyncRun["outcome"], string> = {
  landed: "text-teal-deep",
  "no-change": "text-gray-700",
  failed: "text-red-700",
  "not-run": "text-amber-800",
};

/** "1 record", "3 records". */
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const kindList = (kinds: SyncKind[]) => kinds.map((k) => kindName(k)).join(", ");

/** "Wed, Oct 15, 6:00 PM CST" in the village's zone, or the browser's when the zone will not format. */
export function villageTime(iso: string, timeZone: string): string {
  const opts: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  };
  const date = new Date(iso);
  try {
    return new Intl.DateTimeFormat(undefined, { ...opts, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(undefined, opts).format(date);
  }
}

/** "twice", "four times". */
const times = (factor: number) => (factor === 2 ? i18n._(msg({ message: "twice", context: "sera sync, how many times as long" })) : factor === 4 ? i18n._(msg({ message: "four times", context: "sera sync, how many times as long" })) : i18n._(msg({ message: `${factor} times`, context: "sera sync, how many times as long" })));

/** The schedule select and its save, beside the button. */
export function ScheduleControl({
  config,
  save,
  onSaved,
}: {
  config: Record<string, unknown> | null;
  save: (patch: Record<string, unknown>) => Promise<boolean>;
  onSaved: () => void;
}) {
  const { t } = useLingui();
  const stored = saberraPollSchedule(config);
  // What a founder picked, or null for "show what is stored": derived, never
  // copied in by an effect, for the reason the address fields give.
  const [draft, setDraft] = useState<SaberraPollSchedule | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const value = draft ?? stored;

  const onSave = async () => {
    if (draft === null || draft === stored) {
      setProblem(t({ message: "The schedule has not changed, so there is nothing to save.", context: "sera sync, refusal when nothing changed" }));
      return;
    }
    // The merged result is what the server validates, so the browser does too.
    const refused = MODULES_BY_ID[MODULE_ID]?.validateConfig?.({ ...(config ?? {}), pollSchedule: draft }) ?? null;
    if (refused) {
      setProblem(refused);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      if (await save({ pollSchedule: draft })) {
        setDraft(null);
        const how = i18n._(SCHEDULE_WORDS[draft]).toLowerCase();
        toast.success(draft === "off" ? t({ message: "Saved. Syncs run only when somebody presses Sync now", context: "sera sync, toast after saving the schedule off" }) : t({ message: `Saved. The module syncs ${how}`, context: "sera sync, toast after saving a schedule" }));
        onSaved();
      }
    } catch {
      setProblem(t({ message: "That did not reach the server, so nothing was saved.", context: "sera sync, refusal when the save did not reach the server" }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-gray-600">
          <Trans context="sera sync, schedule field">Sync by itself</Trans>
          <select
            value={value}
            onChange={(e) => setDraft(e.target.value as SaberraPollSchedule)}
            aria-describedby={problem ? "saberra-schedule-problem" : undefined}
            className={`${selectCls} block mt-1`}
          >
            {SABERRA_POLL_SCHEDULES.map((s) => (
              <option key={s} value={s}>
                {i18n._(SCHEDULE_WORDS[s])}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={btnCls} disabled={saving || draft === null} onClick={onSave}>
          {saving ? t({ message: "Saving…", context: "sera sync, save button while saving" }) : t({ message: "Save schedule", context: "sera sync, save button" })}
        </button>
      </div>
      {problem && (
        <p
          id="saberra-schedule-problem"
          className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-2"
          role="alert"
        >
          {problem}
        </p>
      )}
    </div>
  );
}

/** Believed only in its own shape: a body without a schedule and a list is said to be unreadable. */
function readAnswer(d: unknown): SyncRunsAnswer | null {
  if (!d || typeof d !== "object") return null;
  const a = d as Partial<SyncRunsAnswer>;
  if (typeof a.schedule !== "string" || !Array.isArray(a.runs) || typeof a.timezone !== "string") return null;
  if (!a.backoff || typeof a.backoff.failures !== "number" || typeof a.backoff.factor !== "number") return null;
  return a as SyncRunsAnswer;
}

/** When the schedule next calls the service, or why it will not. */
function nextLine(a: SyncRunsAnswer, now: number): string {
  if (a.schedule === "off") return i18n._(msg({ message: "Off. A sync runs only when somebody presses Sync now.", context: "sera sync, next sync line, schedule off" }));
  if (!a.schedulerOn) return i18n._(msg({ message: "This server runs no background work, so no scheduled sync will run here. Sync now still works.", context: "sera sync, next sync line, no scheduler" }));
  if (a.blocked === "no-address") return i18n._(msg({ message: "Waiting for a service address. The schedule calls the service once one is saved above.", context: "sera sync, next sync line, no address" }));
  if (a.blocked) return i18n._(msg({ message: "Waiting for a key this server can use. The schedule calls the service once one is set in Integrations.", context: "sera sync, next sync line, no key" }));
  if (!a.nextAt) return i18n._(msg({ message: "The next scheduled sync could not be worked out.", context: "sera sync, next sync line, unknown" }));
  const at = Date.parse(a.nextAt);
  if (!Number.isFinite(at) || at - now <= 5 * 60 * 1000) return i18n._(msg({ message: "Next scheduled sync: due now, at the server's next check, within five minutes.", context: "sera sync, next sync line, due now" }));
  const when = villageTime(a.nextAt, a.timezone);
  return i18n._(msg({ message: `Next scheduled sync: ${when}.`, context: "sera sync, next sync line, with the time" }));
}

/**
 * The way from a sync to what it put in the queue. A button, since reviewing
 * the suggestions is the next thing to do after a sync.
 */
export function ReviewQueueButton({ waiting }: { waiting: number }) {
  return (
    <a
      href="/governance/work"
      className="mt-2 inline-flex items-center min-h-11 px-4 py-2 text-sm font-medium rounded-lg bg-teal-deep text-white hover:bg-teal-deep-dark transition-colors"
    >
      <Trans context="SaberraSyncSchedule, a">Open the review queue ({count(waiting, "suggestion")})
    </Trans></a>
  );
}

/** Everything one run did, as sentences built from its fields. */
function runLines(r: SyncRun): string[] {
  const lines: string[] = [];
  if (r.error) lines.push(r.error);
  if (r.outcome === "landed") {
    const records = count(r.records, "record");
    const landed = count(r.landed, "suggestion");
    const rebatched = r.rebatched;
    const superseded = r.superseded;
    const refused = r.refused;
    const facts = count(r.facts, "fact");
    lines.push(
      i18n._(msg({ message: `${records} read. ${landed} reached the review queue: ${rebatched} carried forward unchanged, ${superseded} replaced by a changed claim, ${refused} refused. ${facts} stored.`, context: "sera sync, run line, what a run sent to the queue" })),
    );
    if (r.gone > 0) {
      lines.push(
        i18n._(
          msg({
            message: plural(r.gone, {
              one: "# waiting suggestion withdrawn: the service stopped sending its record.",
              other: "# waiting suggestions withdrawn: the service stopped sending their records.",
            }),
            context: "sera sync, run line, suggestions withdrawn",
          }),
        ),
      );
    }
  } else if (r.outcome === "no-change") {
    const records = count(r.records, "record");
    lines.push(
      i18n._(msg({ message: `${records} read, the same as the last sync that reached the review queue. Nothing in the queue was touched.`, context: "sera sync, run line, nothing changed" })),
    );
  } else if (r.outcome === "failed" && r.records > 0) {
    const records = count(r.records, "record");
    lines.push(i18n._(msg({ message: `${records} read before it stopped.`, context: "sera sync, run line, a failed run" })));
  }
  if (r.failed.length > 0) lines.push(r.failed.map((f) => `${kindName(f.kind)}: ${whyWords(f.why)}`).join(". ") + ".");
  if (r.truncated.length > 0) {
    const kinds = kindList(r.truncated);
    lines.push(i18n._(msg({ message: `Cut short, because the service holds more than one sync reads: ${kinds}.`, context: "sera sync, run line, cut short" })));
  }
  if (r.held > 0) {
    const held = count(r.held, "record");
    lines.push(i18n._(msg({ message: `${held} held back from the queue.`, context: "sera sync, run line, held back" })));
  }
  if (r.addresses > 0) {
    const withEmail = count(r.addresses, "record");
    lines.push(i18n._(msg({ message: `${withEmail} carried an email address, and those fields were dropped.`, context: "sera sync, run line, email addresses dropped" })));
  }
  if (r.circles) {
    const c = r.circles;
    const { placed, unresolved, absent, several, inArchived } = c;
    const shapes = c.shapes.join("; ");
    lines.push(
      i18n._(msg({ message: `Circles: ${placed} placed, ${unresolved} unresolved, ${absent} with none, ${several} naming several, ${inArchived} in an archived circle.`, context: "sera sync, run line, where circles landed" })) +
        (c.shapes.length > 0 ? " " + i18n._(msg({ message: `The circle field arrived as: ${shapes}.`, context: "sera sync, run line, the shape the circle field arrived in" })) : ""),
    );
  }
  // What was asked for and how that was decided, on one line.
  const skippedKinds = kindList(r.skipped);
  const asked = [
    r.skipped.length > 0 ? i18n._(msg({ message: `Not offered by the service, so not asked for: ${skippedKinds}.`, context: "sera sync, run line, kinds not asked for" })) : "",
    r.plan === "schema" ? i18n._(msg({ message: "Kinds chosen from the service's own schema.", context: "sera sync, run line, how kinds were chosen" })) : r.plan === "mail" ? i18n._(msg({ message: "Kinds chosen from the service's mail, as a guess.", context: "sera sync, run line, how kinds were chosen" })) : "",
  ].filter((part) => part !== "");
  if (asked.length > 0) lines.push(asked.join(" "));
  return lines;
}

/** The schedule's state and the last twenty runs, read from the server each time `version` moves. */
export function SyncRunLog({ password, version }: { password: string; version: number }) {
  const { t } = useLingui();
  const [answer, setAnswer] = useState<SyncRunsAnswer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/saberra/runs`, { headers: authHeaders(password) });
        const d = await res.json().catch(() => ({}));
        if (!live) return;
        if (!res.ok) {
          setAnswer(null);
          setProblem(refusal(d, i18n._(msg({ message: "The sync log could not be read.", context: "sera sync, sync log, refusal" }))));
          return;
        }
        const read = readAnswer(d);
        setAnswer(read);
        setProblem(read ? null : i18n._(msg({ message: "The sync log came back in a shape this screen cannot read.", context: "sera sync, sync log, unreadable answer" })));
      } catch {
        if (!live) return;
        setAnswer(null);
        setProblem(i18n._(msg({ message: "The sync log could not be read, because the request did not reach the server.", context: "sera sync, sync log, request failed" })));
      }
    })();
    return () => {
      live = false;
    };
  }, [password, version]);

  if (problem) return <p className="text-xs text-amber-800 mt-4">{problem}</p>;
  if (!answer) return <p className="text-xs text-gray-500 mt-4"><Trans context="SaberraSyncSchedule, p">Reading the sync log…</Trans></p>;

  const { backoff, runs } = answer;
  return (
    <div className="mt-4 space-y-3">
      <div className="text-sm text-gray-700 space-y-1">
        <p>{nextLine(answer, Date.now())}</p>
        {answer.schedule !== "off" && backoff.failures === 1 && (
          <p className="text-amber-800"><Trans context="SaberraSyncSchedule, p">The last sync failed. The schedule tries again at its usual time.</Trans></p>
        )}
        {answer.schedule !== "off" && backoff.factor > 1 && (
          <p className="text-amber-800">
            <Trans context="SaberraSyncSchedule, p">The last {backoff.failures} syncs failed, so the schedule waits {times(backoff.factor)} as long before it
            tries again.
          </Trans></p>
        )}
        <p className="text-xs text-gray-500"><Trans context="SaberraSyncSchedule, p">Times are village time, {answer.timezone.replace(/_/g, " ")}.</Trans></p>
      </div>

      <div>
        <h4 className="text-sm font-semibold text-gray-900 mb-2"><Trans context="SaberraSyncSchedule, h4">Recent syncs</Trans></h4>
        {runs.length === 0 ? (
          <p className="text-sm text-gray-500"><Trans context="SaberraSyncSchedule, p">No sync has run yet.</Trans></p>
        ) : (
          <ol className="space-y-2 max-h-[36rem] overflow-y-auto pr-1" aria-label={t({ message: "Recent syncs, newest first", context: "SaberraSyncSchedule, aria-label" })}>
            {runs.map((r) => (
              <li key={`${r.at}-${r.trigger}`} className="border border-gray-100 rounded-lg px-3 py-2">
                <p className="text-sm">
                  <span className={`font-semibold ${OUTCOME_TONE[r.outcome]}`}>{i18n._(OUTCOME_WORDS[r.outcome])}</span>
                  <span className="text-gray-500">
                    {" · "}
                    {i18n._(TRIGGER_WORDS[r.trigger])}
                    {" · "}
                    <time dateTime={r.at}>{villageTime(r.at, answer.timezone)}</time>
                    {r.outcome !== "not-run" && <>{" · "}{t({ message: `${(r.ms / 1000).toFixed(1)} seconds`, context: "sera sync, how long a run took" })}</>}
                  </span>
                </p>
                <ul className="text-xs text-gray-600 mt-1 space-y-0.5">
                  {runLines(r).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {r.outcome === "landed" && r.landed > 0 && <ReviewQueueButton waiting={r.landed} />}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
