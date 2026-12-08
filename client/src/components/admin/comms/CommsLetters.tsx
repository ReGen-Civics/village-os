/**
 * LETTERS, in the Comms section of Admin (the comms build spec 5.12 and 6):
 * village news, written here and sent to the people who said yes to it.
 *
 * Write a letter (LetterComposer.tsx), choose who it is for, preview it as its
 * first reader will see it, send yourself a test, then send it now or
 * schedule it. History lists every letter with what became of it: sent,
 * delivered, bounced, complained and skipped, from the post office's own
 * record. A scheduled letter can be cancelled or moved from here.
 *
 * The routes are server/routes/commsLetters.ts. Light-only, like every admin
 * surface: fixed grays on fixed white.
 */
import { useCallback, useEffect, useState } from "react";
import type { LetterState } from "@shared/comms/letters";
import AskFirst from "@/components/admin/AskFirst";
import LetterComposer from "./LetterComposer";
import {
  cancelLetter,
  fetchLetters,
  localToIso,
  momentLabel,
  rescheduleLetter,
  type LettersAnswer,
  type LetterView,
} from "./lettersApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { moduleOffOf } from "@/lib/moduleOff";
import { CommsModuleOff } from "@/components/admin/ModuleOffNote";

const STATE_LABEL: Record<LetterState, MessageDescriptor> = {
  draft: msg({ message: "Draft", context: "letter history, state badge: not sent yet" }),
  scheduled: msg({ message: "Scheduled", context: "letter history, state badge: waiting for its time" }),
  sending: msg({ message: "Going out", context: "letter history, state badge: being sent now" }),
  sent: msg({ message: "Sent", context: "letter history, state badge: the letter went" }),
  cancelled: msg({ message: "Cancelled", context: "letter history, state badge: the letter was cancelled" }),
};

const STATE_STYLE: Record<LetterState, string> = {
  draft: "bg-gray-100 text-gray-700",
  scheduled: "bg-blue-50 text-blue-800",
  sending: "bg-amber-50 text-amber-900",
  sent: "bg-green-50 text-green-800",
  cancelled: "bg-gray-100 text-gray-700",
};

function Numbers({ l }: { l: LetterView }) {
  const { t } = useLingui();
  const n = l.numbers;
  const cells: Array<[MessageDescriptor, number]> = [
    [msg({ message: "Sent", context: "letter history, numbers: how many emails went" }), n.sent],
    [msg({ message: "Delivered", context: "letter history, numbers: how many emails arrived" }), n.delivered],
    [msg({ message: "Bounced", context: "letter history, numbers: how many emails came back" }), n.bounced],
    [msg({ message: "Complained", context: "letter history, numbers: how many readers marked it as spam" }), n.complained],
    [msg({ message: "Skipped", context: "letter history, numbers: how many emails were left out" }), n.skipped],
  ];
  if (n.waiting) cells.push([msg({ message: "Waiting", context: "letter history, numbers: how many emails are waiting to go" }), n.waiting]);
  if (n.failed) cells.push([msg({ message: "Failed", context: "letter history, numbers: how many emails failed" }), n.failed]);
  if (n.rehearsed) cells.push([msg({ message: "Rehearsed", context: "letter history, numbers: how many emails went to the rehearsal inbox" }), n.rehearsed]);
  return (
    <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600" aria-label={t({ message: "Numbers", context: "CommsLetters, aria-label" })}>
      {cells.map(([label, value], i) => (
        <div key={i} className="flex gap-1">
          <dt>{i18n._(label)}</dt>
          <dd className="font-semibold text-gray-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Scheduled({ password, l, onChanged }: { password: string; l: LetterView; onChanged: (note: string) => void }) {
  const { t } = useLingui();
  const [when, setWhen] = useState("");
  const [error, setError] = useState("");
  /** Cancel the scheduled letter, asked first in the page (AskFirst). A refusal stays in the question. */
  const cancel = async (): Promise<string | null> => {
    const answer = await cancelLetter(password, l.id);
    if (!answer.ok) return answer.error;
    onChanged(t({ message: "Cancelled. Open it to change it or send it again.", context: "letter history, note after cancelling a scheduled letter" }));
    return null;
  };
  const move = async () => {
    const iso = localToIso(when);
    if (!iso) return setError(t({ message: "Pick a date and time.", context: "letter history, when moving a scheduled letter without a time" }));
    const answer = await rescheduleLetter(password, l.id, iso);
    if (!answer.ok) return setError(answer.error);
    const moment = momentLabel(answer.body.scheduledFor);
    onChanged(t({ message: `Moved to ${moment}.`, context: "letter history, note after moving a scheduled letter to a new time" }));
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <label className="sr-only" htmlFor={`move-${l.id}`}>
        <Trans context="CommsLetters, label">New time
      </Trans></label>
      <input
        id={`move-${l.id}`}
        type="datetime-local"
        value={when}
        onChange={(e) => setWhen(e.target.value)}
        className="rounded-lg border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900"
      />
      <button type="button" disabled={!when} onClick={move} className="text-gray-900 underline disabled:opacity-50">
        <Trans context="CommsLetters, button">Reschedule
      </Trans></button>
      <AskFirst
        controlClass="text-red-700 underline"
        control={<Trans context="CommsLetters, button">Cancel</Trans>}
        title={<Trans context="CommsLetters: ask before cancelling a scheduled letter">Cancel this letter?</Trans>}
        body={<Trans context="CommsLetters: what cancelling a scheduled letter does">It will not go out, and you can change it and send it later.</Trans>}
        keep={<Trans context="CommsLetters: keep the letter scheduled">Keep it scheduled</Trans>}
        yes={<Trans context="CommsLetters: cancel the scheduled letter">Cancel the letter</Trans>}
        onYes={cancel}
      />
      {error && <span className="text-red-700">{error}</span>}
    </div>
  );
}

export default function CommsLetters({ password }: { password: string }) {
  const { t } = useLingui();
  const [data, setData] = useState<LettersAnswer | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  /** The letter open in the composer: an id, "new", or null for none. */
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const answer = await fetchLetters(password);
    if (!answer.ok) return setError(answer.error);
    setError("");
    setData(answer.body);
  }, [password]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    // The comms module switched off answers `module_disabled`: the page keeps its heading and says so, with the door.
    const off = moduleOffOf(error, null, "comms");
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-gray-900"><Trans context="CommsLetters, h2">Letters</Trans></h2>
        {off !== null ? <CommsModuleOff module={off} /> : <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>
    );
  }
  if (!data) return <p className="py-12 text-center text-sm text-muted-foreground"><Trans context="CommsLetters, p">Loading...</Trans></p>;

  const editing = open && open !== "new" ? data.letters.find((l) => l.id === open) ?? null : null;
  const done = async (line: string, keepOpen: boolean) => {
    setNote(line);
    if (!keepOpen) setOpen(null);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900"><Trans context="CommsLetters, h2">Letters</Trans></h2>
          <p className="mt-1 text-sm text-gray-500">
            <Trans context="CommsLetters, p">Village news, to the people who said yes to it. At most {data.limit.perDay} a day, ten minutes apart.{" "}
            {data.limit.today} went in the last 24 hours.
          </Trans></p>
        </div>
        {open === null && (
          <button type="button" onClick={() => setOpen("new")} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white">
            <Trans context="CommsLetters, button">Write a letter
          </Trans></button>
        )}
      </div>
      {!data.ready && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <Trans context="CommsLetters, p">This village cannot send email yet. Finish the setup in Comms Settings, then come back to send.
        </Trans>{" "}
          <a href="/admin?tab=comms-settings" className="font-medium underline underline-offset-2" data-letters-setup="">
            <Trans context="CommsLetters, link to the mail setup when email cannot be sent yet">Open Comms Settings</Trans>
          </a></p>
      )}
      {note && <p className="rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700">{note}</p>}

      {open !== null && (
        <section aria-label={t({ message: "Write", context: "CommsLetters, aria-label" })}>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">{editing ? t({ message: "Your letter", context: "letter composer, heading when a draft is open" }) : t({ message: "A new letter", context: "letter composer, heading for a blank letter" })}</h3>
            <button type="button" onClick={() => setOpen(null)} className="text-sm text-gray-700 underline">
              <Trans context="CommsLetters, button">Close
            </Trans></button>
          </div>
          <LetterComposer key={open} password={password} letter={editing} choices={data.choices} onDone={done} />
        </section>
      )}

      <section aria-label={t({ message: "History", context: "CommsLetters, aria-label" })}>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500"><Trans context="CommsLetters, h3">History</Trans></h3>
        {data.letters.length === 0 ? (
          <p className="text-sm text-gray-500"><Trans context="CommsLetters, p">No letters yet.</Trans></p>
        ) : (
          <ul className="space-y-3">
            {data.letters.map((l) => (
              <li key={l.id} className="rounded-lg border border-gray-200 bg-white p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-medium text-gray-900" title={l.subject}>
                    {l.subject}
                  </p>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATE_STYLE[l.state]}`}>{i18n._(STATE_LABEL[l.state])}</span>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  {l.audienceLabel}
                  {l.recipientCount ? t({ message: `, ${l.recipientCount} in the last preview`, context: "letter history, after the audience: how many people the last preview counted" }) : ""}
                  {l.sentAt ? t({ message: `. Went ${momentLabel(l.sentAt)}`, context: "letter history, after the audience: when the letter went" }) : ""}
                  {l.state === "scheduled" && l.scheduledFor ? t({ message: `. Goes ${momentLabel(l.scheduledFor)}`, context: "letter history, after the audience: when the letter will go" }) : ""}
                </p>
                {(l.state === "sent" || l.state === "sending") && <Numbers l={l} />}
                {l.state === "scheduled" && <Scheduled password={password} l={l} onChanged={(line) => done(line, false)} />}
                {(l.state === "draft" || l.state === "cancelled") && open !== l.id && (
                  <button type="button" onClick={() => setOpen(l.id)} className="mt-2 text-sm text-gray-900 underline">
                    <Trans context="CommsLetters, button">Open
                  </Trans></button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
