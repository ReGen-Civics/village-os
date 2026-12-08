/**
 * "WALK SOMEONE THROUGH IT" on the Journeys screen: pick somebody on the
 * journey, somebody real by their address, or a made-up person, and see every
 * email they would get, with its date, time and subject, and why any step is
 * skipped. It runs the same planner the sending does, and sends nothing
 * (server/lib/comms/journeys.ts, `walkThrough`).
 *
 * Light-only, like every admin surface: fixed grays on fixed white.
 */
import { useEffect, useState } from "react";
import { fetchSubjects, walk, whenLabel, type JourneyDetail, type WalkRequest, type WalkView } from "./journeysApi";
import { Trans, useLingui } from "@lingui/react/macro";

type Who = "real" | "madeUp";

/** The browser's own zone, offered as the made-up person's. */
const browserZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
};

export default function JourneyWalk({ password, detail, enrollmentId }: { password: string; detail: JourneyDetail; enrollmentId: string | null }) {
  const { t } = useLingui();
  const [who, setWho] = useState<Who>("madeUp");
  const [email, setEmail] = useState("");
  const [subjectRef, setSubjectRef] = useState("");
  const [subjects, setSubjects] = useState<Array<{ subjectRef: string; label: string; startsAt: string | null }>>([]);
  const [name, setName] = useState("");
  const [zone, setZone] = useState(browserZone());
  const [startsAt, setStartsAt] = useState("");
  const [result, setResult] = useState<WalkView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const event = detail.kind === "event";

  const run = async (request: WalkRequest) => {
    setBusy(true);
    setError("");
    const answer = await walk(password, detail.key, request);
    setBusy(false);
    if (!answer.ok) {
      setResult(null);
      setError(answer.error);
      return;
    }
    setResult(answer.body);
  };

  useEffect(() => {
    if (enrollmentId) run({ enrollmentId });
    // Run once for the person picked from the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enrollmentId]);

  useEffect(() => {
    if (who !== "real") return;
    fetchSubjects(password, detail.key).then((answer) => {
      if (!answer.ok) return;
      setSubjects(answer.body.subjects);
      setSubjectRef((cur) => cur || answer.body.subjects[0]?.subjectRef || "");
    });
  }, [who, password, detail.key]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (who === "real") return run({ email: email.trim(), subjectRef });
    const start = startsAt ? new Date(startsAt).toISOString() : undefined;
    return run({ madeUp: { name: name.trim() || undefined, timezone: zone.trim() || undefined, startsAt: start } });
  };

  const field = "rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900";
  /** Who the walk-through is for, from when, and whether the journey is off. */
  const walkLine = (r: WalkView): string => {
    const person = r.person.name || r.person.email || t({ message: "This person", context: "journey walk, the person has no name or address" });
    const from = whenLabel(r.enrolledAt);
    const placeZone = r.zone;
    const first = t({ message: `${person}, from ${from}. Daytime emails wait for daytime in ${placeZone}.`, context: "journey walk, result: who it is for, from when, and the time zone" });
    return r.state === "off" ? `${first} ${t({ message: "The journey is off, so nothing goes until it is turned on.", context: "journey walk, result: the journey is off" })}` : first;
  };
  return (
    <section aria-label={t({ message: "Walk someone through it", context: "JourneyWalk, aria-label" })} className="rounded-lg border border-gray-200 bg-white p-4">
      <h4 className="text-sm font-semibold uppercase tracking-wide text-gray-500"><Trans context="JourneyWalk, h4">Walk someone through it</Trans></h4>
      <p className="mt-1 text-sm text-gray-600"><Trans context="JourneyWalk, p">Every email one person would get from this journey, and when. Nothing is sent.</Trans></p>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <div className="flex gap-4 text-sm text-gray-700">
          <label className="flex items-center gap-1.5">
            <input type="radio" name="who" checked={who === "madeUp"} onChange={() => setWho("madeUp")} />
            <Trans context="journey walk, choice: walk a made-up person through it">A made-up person</Trans>
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" name="who" checked={who === "real"} onChange={() => setWho("real")} />
            <Trans context="journey walk, choice: walk a real person through it">Someone real</Trans>
          </label>
        </div>
        {who === "real" ? (
          <div className="flex flex-wrap gap-2">
            <input aria-label={t({ message: "Their email address", context: "JourneyWalk, aria-label" })} placeholder={t({ message: "Their email address", context: "JourneyWalk, placeholder" })} value={email} onChange={(e) => setEmail(e.target.value)} className={`${field} min-w-0 flex-1`} />
            {subjects.length > 0 && (
              <select aria-label={t({ message: "What it is about", context: "JourneyWalk, aria-label" })} value={subjectRef} onChange={(e) => setSubjectRef(e.target.value)} className={`${field} min-w-0 flex-1`}>
                {subjects.map((s) => (
                  <option key={s.subjectRef} value={s.subjectRef}>
                    {s.label}
                    {s.startsAt ? `, ${whenLabel(s.startsAt)}` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <input aria-label={t({ message: "Name", context: "JourneyWalk, aria-label" })} placeholder={t({ message: "Name", context: "JourneyWalk, placeholder" })} value={name} onChange={(e) => setName(e.target.value)} className={`${field} min-w-0 flex-1`} />
            <input aria-label={t({ message: "Their time zone", context: "JourneyWalk, aria-label" })} placeholder={t({ message: "Time zone, such as Europe/Lisbon", context: "JourneyWalk, placeholder" })} value={zone} onChange={(e) => setZone(e.target.value)} className={`${field} min-w-0 flex-1`} />
            {event && (
              <input aria-label={t({ message: "When the gathering starts", context: "JourneyWalk, aria-label" })} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={field} />
            )}
          </div>
        )}
        <button type="submit" disabled={busy || (who === "real" && !email.trim())} className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60">
          {busy ? t({ message: "Working...", context: "journey walk, button while working" }) : t({ message: "Walk them through it", context: "journey walk, button" })}
        </button>
      </form>

      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {result && (
        <div className="mt-4">
          <p className="text-sm text-gray-700">
            {walkLine(result)}
          </p>
          {result.stoppedBy && <p className="mt-1 text-sm text-red-700"><Trans context="JourneyWalk, p">This journey has ended for them, so nothing more goes.</Trans></p>}
          <ol className="mt-2 space-y-2">
            {result.steps.map((s) => (
              <li key={s.key} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-gray-900">{s.label}</span>
                  <span className={s.outcome === "sent" ? "text-gray-900" : "text-gray-500"}>
                    {s.outcome === "sent" ? (s.alreadySent ? t({ message: "Already sent", context: "journey walk, a step of the walk-through: it was already sent" }) : whenLabel(s.sendsAt)) : s.outcome === "skipped" ? t({ message: "Skipped", context: "journey walk, a step of the walk-through: it is skipped" }) : t({ message: "Not yet known", context: "journey walk, a step of the walk-through: not known yet" })}
                  </span>
                </div>
                {s.subject && <p className="truncate text-gray-700" title={s.subject}>{s.subject}</p>}
                {s.why && <p className="text-xs text-gray-500">{s.why}</p>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
