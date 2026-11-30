/**
 * A FORM IN THE HALL (design/HALL.md 2.5 FormRow; the end test's "decide a form", 3 presses or fewer from /admin): the
 * list's own row with its door to the All forms room, where Redirect, Remove and the whole form stay, and inside it who
 * sent it and the one status system's acts (formActs.ts, Rye no. 34): Accept, Decline, Tomorrow, Next week.
 *
 * The same routes as the All forms room (SubmissionHandling `oneSystem`): the handling route marks it done, and the
 * status route moves it, which for a request to join answers the request itself. Accept and Decline wait for Undo
 * (adminUndo.ts) like Done there. The person's own setting decides whether Sera is told (the route reads it).
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import type { InboxItem } from "@shared/reviewInbox";
import InboxRow from "@/components/reviewInbox/InboxRow";
import { inboxHeaders } from "@/components/reviewInbox/useReviewInbox";
import { putSubmissionStatus } from "@/components/admin/submissionStatus";
import { holdUndo } from "@/components/admin/adminUndo";
import { nextWeek, snoozeUntil, tomorrow } from "@/components/admin/adminSnooze";
import { FORM_ACTS, statusAlready, type FormAct } from "@/components/admin/formActs";

interface FormRow { id: string; type: string; status?: string; data: Record<string, unknown> }

/** One read of the forms for every card on the page, shared for a few seconds (as useHallRead.ts shares the count). */
let inFlight: { at: number; read: Promise<FormRow[]> } | null = null;
function readForms(): Promise<FormRow[]> {
  if (inFlight && Date.now() - inFlight.at < 3000) return inFlight.read;
  const read = fetch("/api/admin/submissions", { headers: inboxHeaders() })
    .then((r) => (r.ok ? r.json() : null))
    .then((b) => (Array.isArray(b) ? b : Array.isArray(b?.submissions) ? b.submissions : []) as FormRow[])
    .catch(() => [] as FormRow[]);
  inFlight = { at: Date.now(), read };
  return read;
}

/** The bearer the admin routes take: the signed-in person's token, as the review list sends it. */
function bearer(): string {
  return (inboxHeaders().Authorization ?? "").replace(/^Bearer /, "");
}

export default function HallFormCard({ item, onDone }: { item: InboxItem; onDone: () => void }) {
  const { t } = useLingui();
  const id = item.key.slice(item.key.indexOf(":") + 1);
  const [form, setForm] = useState<FormRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void readForms().then((rows) => { if (live) setForm(rows.find((r) => r.id === id) ?? null); });
    return () => { live = false; };
  }, [id]);
  if (!form) return <InboxRow item={item} />;
  const who = typeof form.data?.name === "string" && form.data.name.trim() ? form.data.name.trim() : null;

  const settle = async (act: FormAct) => {
    const effect = FORM_ACTS[act];
    setBusy(true);
    setSaid(null);
    try {
      if (effect.handling === "done") {
        const res = await fetch(`/api/admin/submissions/${encodeURIComponent(form.id)}/handling`, {
          method: "POST",
          headers: { ...inboxHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ action: "done", feedbackId: `fb-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`, reason: null, note: null, data: form.data }),
        });
        if (!res.ok) throw new Error(t({ message: "That did not save. Nothing was changed.", context: "admin garden, the Hall's form card: a refusal" }));
      }
      if (effect.status && !statusAlready(form.status, act)) {
        const moved = await putSubmissionStatus(bearer(), form.id, effect.status, form.type);
        if (!moved) throw new Error(t({ message: "That did not save. The form is still here.", context: "admin garden, the Hall's form card: a refusal" }));
      }
      if (effect.snooze) snoozeUntil(form.id, effect.snooze === "tomorrow" ? tomorrow() : nextWeek());
      inFlight = null;
      onDone();
    } catch (err) {
      setSaid(err instanceof Error ? err.message : t({ message: "That did not save. Nothing was changed.", context: "admin garden, the Hall's form card: a refusal" }));
    }
    setBusy(false);
  };
  const held = (act: "accept" | "decline", line: string) => holdUndo(line, () => { void settle(act); }, `submission:${form.id}`);

  return (
    <InboxRow
      item={item}
      acts={<div data-hall-form={item.key}>
        {who ? <p className="kit-quiet">{t({ message: `From ${who}`, context: "admin garden, the Hall's form card: who sent it" })}</p> : null}
        <div className="kit-acts">
          <button type="button" className="kit-control" disabled={busy} onClick={() => held("accept", t({ message: "Accepting this.", context: "SubmissionHandling, the one status system: the undo line" }))}>
            {t({ message: "Accept", context: "SubmissionHandling, the one status system: button" })}
          </button>
          <button type="button" className="kit-control" disabled={busy} onClick={() => held("decline", t({ message: "Declining this.", context: "SubmissionHandling, the one status system: the undo line" }))}>
            {t({ message: "Decline", context: "SubmissionHandling, the one status system: button" })}
          </button>
          <button type="button" className="kit-control" disabled={busy} onClick={() => void settle("tomorrow")}>
            {t({ message: "Tomorrow", context: "SubmissionHandling, button" })}
          </button>
          <button type="button" className="kit-control" disabled={busy} onClick={() => void settle("next-week")}>
            {t({ message: "Next week", context: "SubmissionHandling, button" })}
          </button>
        </div>
        <p className="kit-oneline">
          {t({ message: "Accept and Decline mark it done. Tomorrow and Next week keep it under review.", context: "SubmissionHandling, the one status system: what the buttons do" })}
        </p>
        {said ? <p role="status" className="hall-order">{said}</p> : null}
      </div>}
    />
  );
}
