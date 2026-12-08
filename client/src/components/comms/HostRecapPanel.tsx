/**
 * The host's side of a gathering once it has begun: who came, the recap, and
 * the answers that come back (the comms build spec 5.9 and 5.14).
 *
 * Shown on the gathering's card and opened straight from the host nudge
 * (`/events?recap=<id>`, `recapComposerPath`). It asks
 * `/api/events/:id/recap`, which answers `{ manage: false }` to anybody
 * without `event.manage`; then this renders nothing at all.
 *
 * "Draft it for me" fills the box from what we know and never sends. Send
 * says how many people it reaches before it goes, and a sent recap stays
 * shown as sent.
 *
 * Member page: semantic theme tokens, never numbered grays.
 */
import { useCallback, useEffect, useState } from "react";
import { RECAP_EMPTY, type RecapAnswerRow, type RecapView } from "@shared/comms/recap";
import { authToken } from "@/lib/gameApi";
import AttendanceList from "./AttendanceList";
import { Trans, useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import GrowingTextField from "@/components/form/GrowingTextField";

// The Authorization header is attached HERE, in this declaration, so the auth
// guard (scripts/check-auth-fetch.mjs) reads it one helper deep.
const headers = (): Record<string, string> => {
  const t = authToken();
  return { ...(t ? { Authorization: `Bearer ${t}` } : {}), "Content-Type": "application/json" };
};

const quiet =
  "px-3 py-1.5 text-xs font-medium rounded-lg border border-border bg-background text-foreground hover:bg-muted disabled:opacity-40";
const primary =
  "px-3 py-1.5 text-xs font-medium rounded-lg bg-teal-deep text-white border border-teal-deep hover:bg-teal-deep-dark disabled:opacity-40";
const box = "mt-1 block w-full rounded-lg border border-border bg-background p-2 text-sm text-foreground";

/** Whether a gathering card offers the host's tools: a gathering that has begun, in the last month. */
export function hostToolsFor(g: { kind: string; startsAt: string; daysUntil: number }, now = Date.now()): boolean {
  return (g.kind === "gathering" || g.kind === "festival") && Date.parse(g.startsAt) <= now && g.daysUntil >= -31;
}

/** The evening a `/events?recap=<id>&occ=<date>` link names (`recapComposerPath`), or null. */
export function recapLinkIn(search: string): { eventId: string; occurrenceKey: string } | null {
  const p = new URLSearchParams(search);
  const eventId = (p.get("recap") ?? "").trim();
  const occ = (p.get("occ") ?? "").trim();
  if (!eventId || eventId.length > 64) return null;
  return { eventId, occurrenceKey: /^\d{4}-\d{2}-\d{2}$/.test(occ) ? occ : "" };
}

export default function HostRecapPanel({
  eventId,
  occurrenceKey,
  startOpen = false,
  withTitle = false,
}: {
  eventId: string;
  occurrenceKey: string;
  startOpen?: boolean;
  /** Name the gathering in the heading, where the panel stands apart from its card. */
  withTitle?: boolean;
}) {
  const { t } = useLingui();
  const nameOf = (a: Pick<RecapAnswerRow, "name" | "guest">) => {
    const who = a.name ?? (a.guest ? t({ message: "A guest", context: "host recap, name shown for a guest with no name" }) : t({ message: "A member who has since left", context: "host recap, name shown for a member who has left" }));
    return a.guest ? t({ message: `${who} (guest)`, context: "host recap, a guest's name in the answers" }) : who;
  };
  const [view, setView] = useState<RecapView | null>(null);
  const [open, setOpen] = useState(startOpen);
  const [body, setBody] = useState("");
  const [missed, setMissed] = useState("");
  const [recording, setRecording] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const url = `/api/events/${encodeURIComponent(eventId)}/recap`;

  const take = (v: RecapView, fill: boolean) => {
    setView(v);
    if (fill && v.recap) {
      setBody(v.recap.bodyMd);
      setMissed(v.recap.missedNoteMd);
      setRecording(v.recap.recordingUrl);
    }
  };

  const load = useCallback(
    (fill: boolean) => {
      fetch(`${url}?occurrence=${encodeURIComponent(occurrenceKey)}`, { headers: headers() })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((a: RecapView | { manage: false }) => {
          if (a.manage) take(a, fill);
        })
        .catch(() => setView(null));
    },
    [url, occurrenceKey],
  );

  useEffect(() => load(true), [load]);

  if (!view) return null;

  const call = async (what: string, path: string, payload: Record<string, unknown>) => {
    setBusy(what);
    setNote(null);
    try {
      const res = await fetch(path, { method: "POST", headers: headers(), body: JSON.stringify({ occurrenceKey, ...payload }) });
      const out = await res.json().catch(() => ({}));
      setBusy(null);
      if (!res.ok) {
        setNote(String(out?.error ?? t({ message: "That didn't go through. Try again.", context: "host recap, a call was refused" })));
        return null;
      }
      return out;
    } catch {
      setBusy(null);
      setNote(t({ message: "That didn't go through. Try again.", context: "host recap, a call was refused" }));
      return null;
    }
  };

  const draft = async () => {
    const out = await call("draft", `${url}/draft`, { notes: body });
    if (out?.bodyMd) {
      setBody(String(out.bodyMd));
      setNote(out.polished ? t({ message: "Drafted, with your notes polished. Read it over, then save or send.", context: "host recap, after the draft is made from your notes" }) : t({ message: "Drafted. Read it over, then save or send.", context: "host recap, after the draft is made" }));
    }
  };

  const saveDraft = async () => {
    const out = await call("save", url, { bodyMd: body, missedNoteMd: missed, recordingUrl: recording });
    if (out?.manage) {
      take(out as RecapView, false);
      setNote(t({ message: "Draft saved.", context: "host recap, after the draft is saved" }));
    }
    return Boolean(out);
  };

  const send = async () => {
    if (!(await saveDraft())) return;
    const out = await call("send", `${url}/send`, {});
    if (out?.ok) {
      const sentTo = Number(out.came) + Number(out.missed);
      setNote(t({ message: `Sent to ${sentTo} people.`, context: "host recap, after the recap is sent" }));
      load(false);
    }
  };

  const sent = view.recap?.state === "sent";
  // An empty stored draft is no block: Send saves the box first.
  const blocked = !view.sendable.ok && view.sendable.reason !== RECAP_EMPTY;
  const reach = view.audience.came + view.audience.missed;
  const q1 = view.answers.filter((a) => a.questionKey === "q1");
  const q2 = view.answers.filter((a) => a.questionKey === "q2");
  const q1Yes = q1.filter((a) => a.answer === "yes").length;
  const q1No = q1.filter((a) => a.answer === "no").length;
  const cameCount = view.audience.came;
  const missedCount = view.audience.missed;
  const nextTitle = view.next?.title ?? "";
  const nextWhen = view.next?.when ?? "";

  return (
    <section aria-label={t({ message: "After the gathering", context: "HostRecapPanel, aria-label" })} className="mt-3 rounded-xl border border-border bg-background p-3">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-sm font-medium text-foreground">
        {withTitle ? `${view.title}: ` : ""}
        {sent ? t({ message: "Recap sent", context: "host recap, heading button when the recap is sent" }) : t({ message: "Write the recap", context: "host recap, heading button when the recap is not sent" })}
        <span className="ml-2 text-xs text-muted-foreground">{open ? t({ message: "Hide", context: "host recap, heading button, closes the panel" }) : t({ message: "Open", context: "host recap, heading button, opens the panel" })}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-4">
          <AttendanceList eventId={eventId} occurrenceKey={occurrenceKey} onSaved={() => load(false)} />

          {sent ? (
            <p className="text-sm text-foreground">
              <Trans context="HostRecapPanel, p">Sent
              {view.recap?.sentAt ? ` ${new Date(view.recap.sentAt * 1000).toLocaleDateString()}` : ""}.
            </Trans></p>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs text-muted-foreground">
                <Trans context="host recap, label of the notes box">What happened</Trans>
                <GrowingTextField value={body} onChange={(e) => setBody(e.target.value)} rows={6} maxLength={20000} className={box} />
              </label>
              <label className="block text-xs text-muted-foreground">
                <Trans context="host recap, label of the note for people who missed it">A note for people who missed it (optional)</Trans>
                <GrowingTextField value={missed} onChange={(e) => setMissed(e.target.value)} rows={2} maxLength={5000} className={box} />
              </label>
              <label className="block text-xs text-muted-foreground">
                <Trans context="host recap, label of the recording link">Recording link (optional)</Trans>
                <input value={recording} onChange={(e) => setRecording(e.target.value)} inputMode="url" maxLength={500} className={box} />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={quiet} disabled={busy !== null} onClick={draft}>
                  <Trans context="HostRecapPanel, button">Draft it for me
                </Trans></button>
                <button type="button" className={quiet} disabled={busy !== null} onClick={() => void saveDraft()}>
                  <Trans context="HostRecapPanel, button">Save draft
                </Trans></button>
                <button type="button" className={primary} disabled={busy !== null || !body.trim() || blocked} onClick={send}>
                  {t({ message: plural(reach, { one: "Send to # person", other: "Send to # people" }), context: "host recap, send button" })}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                {view.audience.missed > 0
                  ? t({ message: `${cameCount} get the recap, ${missedCount} get it with your note for people who missed it.`, context: "host recap, who gets which version of the recap" })
                  : t({ message: "Everyone who said yes gets the recap.", context: "host recap, who gets the recap" })}
                {view.next ? ` ${t({ message: `It offers the next gathering: ${nextTitle}, ${nextWhen}.`, context: "host recap, the recap points to the next gathering" })}` : ""}
              </p>
              {blocked && (
                <p className="text-xs text-muted-foreground">{view.sendable.reason}</p>
              )}
            </div>
          )}
          {note && (
            <p role="status" className="text-xs text-muted-foreground">
              {note}
            </p>
          )}

          <div className="space-y-1">
            <h4 className="text-sm font-semibold text-foreground"><Trans context="HostRecapPanel, h4">Answers</Trans></h4>
            {view.answers.length === 0 && <p className="text-xs text-muted-foreground"><Trans context="HostRecapPanel, p">No answers yet.</Trans></p>}
            {q1.length > 0 && (
              <p className="text-sm text-foreground">
                {view.questions[0]} <Trans context="host recap, answers, count of yes and no">Yes: {q1Yes}, No: {q1No}</Trans>
                <span className="block text-xs text-muted-foreground">{q1.map((a) => `${nameOf(a)}: ${a.answer === "yes" ? t({ message: "Yes", context: "host recap, answers, one person said yes" }) : t({ message: "No", context: "host recap, answers, one person said no" })}`).join(", ")}</span>
              </p>
            )}
            {q2.length > 0 && (
              <div className="text-sm text-foreground">
                <p>{view.questions[1]}</p>
                <ul className="mt-1 space-y-1">
                  {q2.map((a) => (
                    <li key={a.personKey} className="text-sm">
                      <span className="text-muted-foreground">{nameOf(a)}:</span> {a.answer}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
