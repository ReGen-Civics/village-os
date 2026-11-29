/**
 * ONE JOURNEY on the Journeys screen: its timeline, Turn on and off, editing a
 * step, a step's test to yourself, the people on it with Stop, its versions,
 * and the walk-through (JourneyWalk.tsx). The routes are
 * server/routes/commsJourneys.ts.
 *
 * Light-only, like every admin surface: fixed grays on fixed white.
 */
import { useCallback, useEffect, useState } from "react";
import AskFirst from "@/components/admin/AskFirst";
import JourneyOutcomes from "./JourneyOutcomes";
import JourneyWalk from "./JourneyWalk";
import PathJourneyOptions from "./PathJourneyOptions";
import {
  fetchJourney,
  saveStep,
  setJourneyOn,
  stopEnrollment,
  testStep,
  whenLabel,
  type JourneyDetail as Detail,
  type JourneyStepView,
  type StepEdit,
} from "./journeysApi";
import { Trans, useLingui } from "@lingui/react/macro";

type Unit = "minutes" | "hours" | "days";
const UNIT_MINUTES: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440 };

function splitOffset(offset: number): { amount: number; unit: Unit; before: boolean } {
  const m = Math.abs(offset);
  const unit: Unit = m > 0 && m % 1440 === 0 ? "days" : m > 0 && m % 60 === 0 ? "hours" : "minutes";
  return { amount: m / UNIT_MINUTES[unit], unit, before: offset < 0 };
}

function StepEditor({
  detail,
  step,
  password,
  onSaved,
  onCancel,
}: {
  detail: Detail;
  step: JourneyStepView;
  password: string;
  onSaved: (version: number) => void;
  onCancel: () => void;
}) {
  const { t } = useLingui();
  const start = splitOffset(step.offsetMinutes);
  const [amount, setAmount] = useState(String(start.amount));
  const [unit, setUnit] = useState<Unit>(start.unit);
  const [before, setBefore] = useState(start.before);
  const [window, setWindow] = useState(step.window);
  const [audience, setAudience] = useState(step.audience);
  const [templateKey, setTemplateKey] = useState(step.templateKey);
  const [skipIf, setSkipIf] = useState<string[]>(step.skipIf);
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const event = step.anchor !== "enrolled";

  const save = async () => {
    const n = Number(amount);
    const minutes = Math.round(n * UNIT_MINUTES[unit]);
    const edit: StepEdit = {
      offsetMinutes: event && before ? -minutes : minutes,
      window,
      audience,
      templateKey,
      skipIf: skipIf as StepEdit["skipIf"],
    };
    setSaving(true);
    const answer = await saveStep(password, detail.key, step.key, edit);
    setSaving(false);
    if (!answer.ok) {
      setProblems(answer.problems ?? [answer.error]);
      return;
    }
    onSaved(answer.body.version);
  };

  const field = "rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900";
  return (
    <div className="mt-3 space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
        <label className="sr-only" htmlFor={`amount-${step.key}`}>
          <Trans context="JourneyDetail, label">How long
        </Trans></label>
        <input id={`amount-${step.key}`} type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${field} w-20`} />
        <select aria-label={t({ message: "Unit", context: "JourneyDetail, aria-label" })} value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className={field}>
          <option value="minutes">minutes</option>
          <option value="hours">hours</option>
          <option value="days">days</option>
        </select>
        {event ? (
          <>
            <select aria-label={t({ message: "Before or after", context: "JourneyDetail, aria-label" })} value={before ? "before" : "after"} onChange={(e) => setBefore(e.target.value === "before")} className={field}>
              <option value="before">before</option>
              <option value="after">after</option>
            </select>
            <span>{step.anchor === "event_start" ? "it starts" : "it ends"}</span>
          </>
        ) : (
          <span><Trans context="JourneyDetail, span">after they start</Trans></span>
        )}
      </div>
      <div className="flex flex-wrap gap-4 text-sm text-gray-700">
        <label className="flex items-center gap-2">
          When
          <select value={window} onChange={(e) => setWindow(e.target.value as typeof window)} className={field}>
            <option value="any">Any time</option>
            <option value="daytime">Daytime only, where they are</option>
          </select>
        </label>
        {step.anchor === "event_end" && (
          <label className="flex items-center gap-2">
            Who
            <select value={audience} onChange={(e) => setAudience(e.target.value as typeof audience)} className={field}>
              <option value="all">Everyone who said yes</option>
              <option value="came">People who came</option>
              <option value="missed">People who missed it</option>
            </select>
          </label>
        )}
        <label className="flex items-center gap-2">
          Words
          <select value={templateKey} onChange={(e) => setTemplateKey(e.target.value)} className={field}>
            {detail.templates.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {detail.conditions.length > 0 && (
        <fieldset className="text-sm text-gray-700">
          <legend className="font-medium text-gray-900"><Trans context="JourneyDetail, legend">Skip this email when</Trans></legend>
          {detail.conditions.map((c) => (
            <label key={c.key} className="mt-1 flex items-center gap-2">
              <input
                type="checkbox"
                checked={skipIf.includes(c.key)}
                onChange={(e) => setSkipIf((cur) => (e.target.checked ? [...cur, c.key] : cur.filter((k) => k !== c.key)))}
              />
              {c.label}
            </label>
          ))}
        </fieldset>
      )}
      {problems.length > 0 && (
        <ul className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={saving} onClick={save} className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60">
          {saving ? "Saving..." : "Save as a new version"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700">
          <Trans context="JourneyDetail, button">Cancel
        </Trans></button>
      </div>
      <p className="text-xs text-gray-500"><Trans context="JourneyDetail, p">People already on this journey keep the version they started on.</Trans></p>
    </div>
  );
}

export default function JourneyDetail({ password, journeyKey, onChanged }: { password: string; journeyKey: string; onChanged: () => void }) {
  const { t } = useLingui();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [tests, setTests] = useState<Record<string, string>>({});
  const [walkFor, setWalkFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const answer = await fetchJourney(password, journeyKey);
    if (!answer.ok) return setError(answer.error);
    setError("");
    setDetail(answer.body);
  }, [password, journeyKey]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  if (!detail) return <p className="py-12 text-center text-sm text-muted-foreground"><Trans context="JourneyDetail, p">Loading...</Trans></p>;

  const toggle = async () => {
    setBusy(true);
    const answer = await setJourneyOn(password, detail.key, detail.state !== "on");
    setBusy(false);
    if (!answer.ok) return setNote(answer.error);
    setNote(answer.body.state === "on" ? "Turned on." : "Turned off.");
    await load();
    onChanged();
  };

  const sendTest = async (step: string) => {
    setTests((t) => ({ ...t, [step]: "Sending..." }));
    const answer = await testStep(password, detail.key, step);
    const line = !answer.ok
      ? answer.error
      : answer.body.status === "sent"
        ? `Sent to ${answer.body.sentTo}.`
        : answer.body.reason === "no_api_key" || answer.body.reason === "no_sender"
          ? "Not sent. Finish the setup in Comms Settings first."
          : "Not sent. Sent mail has the details.";
    setTests((t) => ({ ...t, [step]: line }));
  };

  /** Stop one person's journey, asked first in the page (AskFirst). A refusal stays in the question. */
  const stop = async (id: string): Promise<string | null> => {
    const answer = await stopEnrollment(password, id);
    if (!answer.ok) return answer.error;
    setNote("Stopped.");
    await load();
    onChanged();
    return null;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-900">{detail.title}</h3>
          <p className="text-sm text-gray-500">
            <Trans context="JourneyDetail, p">{detail.state === "on" ? "On" : "Off"}, version {detail.version}
            {detail.own ? ", your own steps" : ", the platform's steps"}. {detail.active} on it now.
          </Trans></p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={toggle}
          className={`rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60 ${detail.state === "on" ? "border border-gray-300 bg-white text-gray-900" : "bg-gray-900 text-white"}`}
        >
          {detail.state === "on" ? "Turn off" : "Turn on"}
        </button>
      </div>
      {note && <p className="rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700">{note}</p>}
      {detail.state === "off" && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <Trans context="JourneyDetail, p">Off. Nobody gets these emails. People who join it wait, and turning it on sends what is still worth sending.
        </Trans></p>
      )}
      {detail.followsDials && (
        <p className="text-sm text-gray-600">
          <Trans context="JourneyDetail, p">The reminder times follow the dials in Comms Settings until you change a step here.
        </Trans></p>
      )}
      <PathJourneyOptions password={password} journeyKey={detail.key} onChanged={load} />

      <section aria-label={t({ message: "Timeline", context: "JourneyDetail, aria-label" })}>
        <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500"><Trans context="JourneyDetail, h4">Timeline</Trans></h4>
        <ol className="space-y-3">
          {detail.steps.map((s, i) => (
            <li key={s.key} className="rounded-lg border border-gray-200 bg-white p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-gray-900">
                  {i + 1}. {s.label}
                </p>
                <p className="text-sm text-gray-600">
                  {s.timing}
                  {s.window === "daytime" ? ", daytime only" : ""}
                </p>
              </div>
              {s.subject && <p className="mt-1 truncate text-sm text-gray-700" title={s.subject}><Trans context="JourneyDetail, p">Subject: {s.subject}</Trans></p>}
              {s.skipIf.length > 0 && (
                <p className="mt-1 text-xs text-gray-500">
                  Skipped when: {s.skipIf.map((k) => detail.conditions.find((c) => c.key === k)?.label ?? k).join("; ")}
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                <button type="button" onClick={() => setEditing(editing === s.key ? null : s.key)} className="text-gray-900 underline">
                  <Trans context="JourneyDetail, button">Edit this step
                </Trans></button>
                <button type="button" onClick={() => sendTest(s.key)} className="text-gray-900 underline">
                  <Trans context="JourneyDetail, button">Send me a test
                </Trans></button>
                <a href="/admin?tab=comms-words" className="text-gray-900 underline">
                  <Trans context="JourneyDetail, a">Edit the words
                </Trans></a>
                <span className="text-xs text-gray-500">{s.words === "village" ? "Your words" : s.words === "platform" ? "Platform words" : "No words yet"}</span>
              </div>
              {tests[s.key] && <p className="mt-1 text-xs text-gray-600">{tests[s.key]}</p>}
              {editing === s.key && (
                <StepEditor
                  detail={detail}
                  step={s}
                  password={password}
                  onCancel={() => setEditing(null)}
                  onSaved={async (version) => {
                    setEditing(null);
                    setNote(`Saved as version ${version}.`);
                    await load();
                    onChanged();
                  }}
                />
              )}
            </li>
          ))}
        </ol>
        {detail.stops.length > 0 && (
          <p className="mt-3 text-sm text-gray-600">Ends early when: {detail.stops.map((s) => s.label.toLowerCase()).join("; ")}.</p>
        )}
      </section>

      <JourneyOutcomes password={password} journeyKey={detail.key} labels={Object.fromEntries(detail.steps.map((s) => [s.key, s.label]))} />
      <JourneyWalk key={walkFor ?? "none"} password={password} detail={detail} enrollmentId={walkFor} />

      <section aria-label={t({ message: "People on it", context: "JourneyDetail, aria-label" })}>
        <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500"><Trans context="JourneyDetail, h4">People on it ({detail.active})</Trans></h4>
        {detail.enrollments.length === 0 ? (
          <p className="text-sm text-gray-500"><Trans context="JourneyDetail, p">Nobody is on this journey now.</Trans></p>
        ) : (
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
            {detail.enrollments.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900">{e.name || e.email || "Somebody"}</p>
                  <p className="truncate text-xs text-gray-500">
                    <Trans context="JourneyDetail, p">{e.email}
                    {e.nextCheckAt ? `, next look ${whenLabel(e.nextCheckAt)}` : ""}, version {e.version}</Trans>
                  </p>
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setWalkFor(e.id)} className="text-gray-900 underline">
                    <Trans context="JourneyDetail, button">Walk through
                  </Trans></button>
                  <AskFirst
                    controlClass="text-red-700 underline"
                    control={<Trans context="JourneyDetail, button">Stop</Trans>}
                    title={<Trans context="JourneyDetail: ask before stopping one person's journey">Stop this journey for this person?</Trans>}
                    body={<Trans context="JourneyDetail: what stopping one person's journey does">Nothing more from it reaches them.</Trans>}
                    keep={<Trans context="JourneyDetail: keep the person on the journey">Keep them on it</Trans>}
                    yes={<Trans context="JourneyDetail: stop the journey for this person">Stop it for them</Trans>}
                    onYes={() => stop(e.id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {detail.versions.length > 0 && (
        <details className="text-sm text-gray-700">
          <summary className="cursor-pointer font-medium text-gray-900"><Trans context="JourneyDetail, summary">Versions</Trans></summary>
          <ul className="mt-2 space-y-1">
            {detail.versions.map((v) => (
              <li key={v.version}>
                <Trans context="JourneyDetail, li">Version {v.version}, saved {whenLabel(v.createdAt)}. {v.active} on it now.
              </Trans></li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
