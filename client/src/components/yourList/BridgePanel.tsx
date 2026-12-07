/**
 * STEWARD: the feedback bridge to Organisational Memory (PR E).
 *
 * What is waiting to be sent and what failed, the notes switch (held until a
 * steward releases notes), "Send now" and "Read changes now", the items the
 * library leaves for a steward (merged, other removals, heard wrong), and
 * tasks members handed to a role. Members' notes are never shown here.
 */
import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { SCREEN_REASON_WORDS, SERA_TEST_OWNER_ID, type ScreenReason } from "@shared/memberTaskFeedback";
import { BTN_QUIET, BTN_SECONDARY, HINT } from "@/components/sessions/roomUi";
import { Trans, useLingui } from "@lingui/react/macro";

const SeraActionsPanel = lazy(() => import("./SeraActionsPanel"));

interface Bridge {
  notes: "held" | "released";
  outbox: Record<string, number>;
  errors: { kind: string; error: string; attempts: number }[];
  review: { feedbackId: string; title: string; action: string; reason: string | null; createdAt: string }[];
  roleQueue: { id: string; roleName: string | null; title: string; createdAt: string }[];
}

export default function BridgePanel({ password }: { password: string }) {
  const { t } = useLingui();
  const [b, setB] = useState<Bridge | null>(null);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/member-tasks/bridge`, { headers: authHeaders(password) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setB(data as Bridge);
      else setLine(refusal(data, t({ message: "Could not read Organisational Memory. Reload the page to try again.", context: "feedback bridge panel (steward): reading the bridge failed" })));
    } catch {
      setLine(t({ message: "Could not reach the village.", context: "feedback bridge panel (steward): the network did not answer, on reading" }));
    }
  }, [password, t]);
  useEffect(() => { void load(); }, [load]);

  const call = async (path: string, method: string, body?: unknown, say?: (d: any) => string) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      setLine(res.ok ? (say ? say(data) : t({ message: "Saved.", context: "feedback bridge panel (steward): a change was saved" })) : refusal(data, t({ message: "That did not work.", context: "feedback bridge panel (steward): a change was refused with no reason given" })));
    } catch {
      setLine(t({ message: "Could not reach the village.", context: "feedback bridge panel (steward): the network did not answer, on a change" }));
    }
    setBusy(false);
    await load();
  };

  if (!b) return <p className={`${HINT} mt-4`}>{line ?? t({ message: "Reading Organisational Memory...", context: "feedback bridge panel (steward): while the bridge is read" })}</p>;
  const notesWords = b.notes === "held" ? t({ message: "held in the village", context: "feedback bridge panel (steward): the notes switch, notes are kept here" }) : t({ message: "released to Organisational Memory", context: "feedback bridge panel (steward): the notes switch, notes are sent on" });
  const roleWords = (name: string | null) => name ?? t({ message: "a role", context: "feedback bridge panel (steward): a task handed to a role with no name" });
  const count = (k: string) => Object.entries(b.outbox).filter(([key]) => key.endsWith(`:${k}`)).reduce((n, [, v]) => n + v, 0);

  return (
    <div className="mt-5 border-t border-border pt-4">
      <h4 className="font-semibold text-foreground"><Trans context="BridgePanel, h4">Feedback to Organisational Memory</Trans></h4>
      <p className={`${HINT} mt-1`}>
        <Trans context="BridgePanel, p">{count("queued")} waiting, {count("sent")} sent, {count("failed")} retrying, {count("held")} notes held.
      </Trans></p>
      <details className={`${HINT} mt-2`}>
        <summary className="cursor-pointer"><Trans context="BridgePanel, summary">Testing a send end to end</Trans></summary>
        <p className="mt-1">
          <Trans context="feedback bridge panel (steward): how to test a send end to end">Use Sera's test person, never a real member's owner id. Link a test member to <code className="font-mono">{SERA_TEST_OWNER_ID}</code> in the import above, import, remove one task with a reason, then press Send now. The test person's tasks are Sera's own fixtures.</Trans>
        </p>
      </details>
      <p className="mt-2 text-sm text-foreground">
        <Trans context="BridgePanel, p">Notes are {notesWords}.
      </Trans></p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={BTN_SECONDARY}
          disabled={busy}
          onClick={() => call("/admin/member-tasks/bridge/notes", "PUT", { release: b.notes === "held" }, (d) => { const notes = d.notes; return t({ message: `Notes are now ${notes}.`, context: "feedback bridge panel (steward): the notes switch was changed, held or released" }); })}
        >
          {b.notes === "held" ? t({ message: "Release notes", context: "feedback bridge panel (steward): button, send the notes on" }) : t({ message: "Hold notes again", context: "feedback bridge panel (steward): button, keep the notes here" })}
        </button>
        <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => call("/admin/member-tasks/bridge/send", "POST", {}, (d) => String(d.result ?? t({ message: "Done.", context: "feedback bridge panel (steward): sending finished" })))}><Trans context="BridgePanel, button">Send now</Trans></button>
        <button
          type="button"
          className={BTN_QUIET}
          disabled={busy}
          onClick={() => call("/admin/member-tasks/bridge/sync", "POST", {}, (d) => { const status = d.status; const created = d.created ?? 0; const updated = d.updated ?? 0; const closed = d.closed ?? 0; return t({ message: `${status}: ${created} new, ${updated} refreshed, ${closed} closed.`, context: "feedback bridge panel (steward): the result of reading changes from Organisational Memory" }); })}
        >
          <Trans context="BridgePanel, button">Read changes now
        </Trans></button>
      </div>
      {line && <p role="status" className="mt-2 text-sm text-foreground">{line}</p>}
      {b.errors.length > 0 && (
        <ul className={`${HINT} mt-2 list-disc pl-5`}>
          {b.errors.map((e, i) => <li key={i}><Trans context="BridgePanel, li">{e.kind}: {e.error} (tried {e.attempts})</Trans></li>)}
        </ul>
      )}
      {b.review.length > 0 && (
        <>
          <p className="mt-3 text-sm font-semibold text-foreground"><Trans context="BridgePanel, p">For a steward to look at ({b.review.length})</Trans></p>
          <ul className="mt-1 space-y-1">
            {b.review.map((r) => (
              <li key={r.feedbackId} className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                <span className="min-w-0 flex-1">
                  {r.title || t({ message: "A task", context: "feedback bridge panel (steward): a task with no title, before the reason it needs a look" })}: {r.reason ? SCREEN_REASON_WORDS[r.reason as ScreenReason] ?? r.reason : r.action}
                </span>
                <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => call(`/admin/member-tasks/review/${encodeURIComponent(r.feedbackId)}`, "POST", {})}><Trans context="BridgePanel, button">Looked at</Trans></button>
              </li>
            ))}
          </ul>
        </>
      )}
      {b.roleQueue.length > 0 && (
        <>
          <p className="mt-3 text-sm font-semibold text-foreground"><Trans context="BridgePanel, p">Handed to a role ({b.roleQueue.length})</Trans></p>
          <ul className="mt-1 space-y-1">
            {b.roleQueue.map((q) => {
              const roleName = roleWords(q.roleName);
              return (
              <li key={q.id} className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                <span className="min-w-0 flex-1">{q.title} <span className={HINT}><Trans context="BridgePanel, span">for {roleName}</Trans></span></span>
                <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => call(`/admin/member-tasks/role-queue/${encodeURIComponent(q.id)}`, "POST", { status: "taken" })}><Trans context="BridgePanel, button">Taken</Trans></button>
                <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => call(`/admin/member-tasks/role-queue/${encodeURIComponent(q.id)}`, "POST", { status: "dismissed" })}><Trans context="BridgePanel, button">Dismiss</Trans></button>
              </li>
              );
            })}
          </ul>
        </>
      )}
      <Suspense fallback={null}><SeraActionsPanel password={password} /></Suspense>
    </div>
  );
}
