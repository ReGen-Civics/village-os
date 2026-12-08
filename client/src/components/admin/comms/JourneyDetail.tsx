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
          <option value="minutes">{t({ message: "minutes", context: "journey detail, step editor, unit of the time before or after" })}</option>
          <option value="hours">{t({ message: "hours", context: "journey detail, step editor, unit of the time before or after" })}</option>
          <option value="days">{t({ message: "days", context: "journey detail, step editor, unit of the time before or after" })}</option>
        </select>
        {event ? (
          <>
            <select aria-label={t({ message: "Before or after", context: "JourneyDetail, aria-label" })} value={before ? "before" : "after"} onChange={(e) => setBefore(e.target.value === "before")} className={field}>
              <option value="before">{t({ message: "before", context: "journey detail, step editor, the step goes before the event" })}</option>
              <option value="after">{t({ message: "after", context: "journey detail, step editor, the step goes after the event" })}</option>
            </select>
            <span>{step.anchor === "event_start" ? t({ message: "it starts", context: "journey detail, step editor, after before or after: the event starts" }) : t({ message: "it ends", context: "journey detail, step editor, after before or after: the event ends" })}</span>
          </>
        ) : (
          <span><Trans context="JourneyDetail, span">after they start</Trans></span>
        )}
      </div>
      <div className="flex flex-wrap gap-4 text-sm text-gray-700">
        <label className="flex items-center gap-2">
          <Trans context="journey detail, step editor, label: when in the day it may go">When</Trans>
          <select value={window} onChange={(e) => setWindow(e.target.value as typeof window)} className={field}>
            <option value="any">{t({ message: "Any time", context: "journey detail, step editor, when it may go: at any time" })}</option>
            <option value="daytime">{t({ message: "Daytime only, where they are", context: "journey detail, step editor, when it may go: daytime only" })}</option>
          </select>
        </label>
        {step.anchor === "event_end" && (
          <label className="flex items-center gap-2">
            <Trans context="journey detail, step editor, label: who gets the email">Who</Trans>
            <select value={audience} onChange={(e) => setAudience(e.target.value as typeof audience)} className={field}>
              <option value="all">{t({ message: "Everyone who said yes", context: "journey detail, step editor, who gets it: everyone who said yes" })}</option>
              <option value="came">{t({ message: "People who came", context: "journey detail, step editor, who gets it: people who came" })}</option>
              <option value="missed">{t({ message: "People who missed it", context: "journey detail, step editor, who gets it: people who missed it" })}</option>
            </select>
          </label>
        )}
        <label className="flex items-center gap-2">
          <Trans context="journey detail, step editor, label: which words the email uses">Words</Trans>
          <select value={templateKey} onChange={(e) => setTemplateKey(e.target.value)} className={field}>
            {detail.templates.map((tpl) => (
              <option key={tpl.key} value={tpl.key}>
                {tpl.label}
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
          {saving ? t({ message: "Saving...", context: "journey detail, step editor, save button while saving" }) : t({ message: "Save as a new version", context: "journey detail, step editor, save button" })}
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
    setNote(answer.body.state === "on" ? t({ message: "Turned on.", context: "journey detail, note after turning the journey on" }) : t({ message: "Turned off.", context: "journey detail, note after turning the journey off" }));
    await load();
    onChanged();
  };

  const sendTest = async (step: string) => {
    setTests((cur) => ({ ...cur, [step]: t({ message: "Sending...", context: "journey detail, a test email is being sent" }) }));
    const answer = await testStep(password, detail.key, step);
    const line = !answer.ok
      ? answer.error
      : answer.body.status === "sent"
        ? t({ message: `Sent to ${answer.body.sentTo}.`, context: "journey detail, a test email was sent to this address" })
        : answer.body.reason === "no_api_key" || answer.body.reason === "no_sender"
          ? t({ message: "Not sent. Finish the setup in Comms Settings first.", context: "journey detail, a test email was not sent: sending is not set up" })
          : t({ message: "Not sent. Sent mail has the details.", context: "journey detail, a test email was not sent: see Sent mail" });
    setTests((cur) => ({ ...cur, [step]: line }));
  };

  /** Stop one person's journey, asked first in the page (AskFirst). A refusal stays in the question. */
  const stop = async (id: string): Promise<string | null> => {
    const answer = await stopEnrollment(password, id);
    if (!answer.ok) return answer.error;
    setNote(t({ message: "Stopped.", context: "journey detail, note after stopping one person's journey" }));
    await load();
    onChanged();
    return null;
  };

  const stateWords = detail.state === "on" ? t({ message: "On", context: "journey detail, state of the journey: on" }) : t({ message: "Off", context: "journey detail, state of the journey: off" });
  const stepsWhose = detail.own ? t({ message: "your own steps", context: "journey detail, whose steps the journey uses: the village's" }) : t({ message: "the platform's steps", context: "journey detail, whose steps the journey uses: the platform's" });
  const summaryLine = t({ message: `${stateWords}, version ${detail.version}, ${stepsWhose}. ${detail.active} on it now.`, context: "journey detail, summary under the title: state, version, whose steps, how many are on it" });
  /** Why a step is skipped, in the village's own condition names. */
  const skippedWhen = (s: JourneyStepView) => {
    const conditions = s.skipIf.map((k) => detail.conditions.find((c) => c.key === k)?.label ?? k).join("; ");
    return t({ message: `Skipped when: ${conditions}`, context: "journey detail, timeline: the conditions that skip a step" });
  };
  const stopConditions = detail.stops.map((s) => s.label.toLowerCase()).join("; ");
  const endsEarlyLine = t({ message: `Ends early when: ${stopConditions}.`, context: "journey detail, timeline: the conditions that end the journey early" });
  /** One person on the journey: their address, when it looks at them next, and their version. */
  const enrollmentLine = (e: Detail["enrollments"][number]) => {
    const email = e.email ?? "";
    const version = e.version;
    if (!e.nextCheckAt) return t({ message: `${email}, version ${version}`, context: "journey detail, a person on the journey: address and version" });
    const nextLook = whenLabel(e.nextCheckAt);
    return t({ message: `${email}, next look ${nextLook}, version ${version}`, context: "journey detail, a person on the journey: address, when it looks next, and version" });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-900">{detail.title}</h3>
          <p className="text-sm text-gray-500">
            {summaryLine}
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={toggle}
          className={`rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60 ${detail.state === "on" ? "border border-gray-300 bg-white text-gray-900" : "bg-gray-900 text-white"}`}
        >
          {detail.state === "on" ? t({ message: "Turn off", context: "journey detail, button that turns the journey off" }) : t({ message: "Turn on", context: "journey detail, button that turns the journey on" })}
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
                  {s.window === "daytime" ? t({ message: ", daytime only", context: "journey detail, a step's timing: it only goes in the daytime" }) : ""}
                </p>
              </div>
              {s.subject && <p className="mt-1 truncate text-sm text-gray-700" title={s.subject}><Trans context="JourneyDetail, p">Subject: {s.subject}</Trans></p>}
              {s.skipIf.length > 0 && (
                <p className="mt-1 text-xs text-gray-500">
                  {skippedWhen(s)}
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
                <span className="text-xs text-gray-500">{s.words === "village" ? t({ message: "Your words", context: "journey detail, which words a step uses: the village's own" }) : s.words === "platform" ? t({ message: "Platform words", context: "journey detail, which words a step uses: the platform's" }) : t({ message: "No words yet", context: "journey detail, which words a step uses: none" })}</span>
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
                    setNote(t({ message: `Saved as version ${version}.`, context: "journey detail, note after saving a step as a new version" }));
                    await load();
                    onChanged();
                  }}
                />
              )}
            </li>
          ))}
        </ol>
        {detail.stops.length > 0 && (
          <p className="mt-3 text-sm text-gray-600">{endsEarlyLine}</p>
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
                  <p className="truncate font-medium text-gray-900">{e.name || e.email || t({ message: "Somebody", context: "journey detail, a person on the journey who has no name or address" })}</p>
                  <p className="truncate text-xs text-gray-500">
                    {enrollmentLine(e)}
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
