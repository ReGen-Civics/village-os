/**
 * THE CONNECTOR'S APPROVED WRITES, for Admin, Players, Agents.
 *
 * Every write the connector makes under `agents.lead_approved_writes` carries who approved it and their approval in
 * their own words, and leaves one admin-only audit event and one record for the village's organisational memory
 * (server/lib/agentLeadApproval.ts). This lists the latest from the events: when, what, who approved it, the note,
 * and whether the memory holds the record yet. A person reads it; the server refuses an agent account.
 *
 * The change itself always stood by the time a row shows here. When the memory has no copy, one box on top says so,
 * with why in plain words and one press to try again (the lead, 24 Dec 2026: "why does this say trying again?").
 *
 * Light-only, like the rest of the admin tabs.
 */
import { useCallback, useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { BTN_SECONDARY } from "@/components/journey/look";
import type { MemoryReason } from "@shared/agentApprovalRecord";
import { API_BASE, authHeaders } from "./adminApi";

type Memory = "sent" | "waiting" | "failed" | "blocked" | "stopped" | "held" | "dropped" | "none";

export interface ApprovedWrite {
  writeKey: string;
  at: string;
  what: string;
  target: string | null;
  approvedBy: string | null;
  /** The holder pressed Yes in the app for this write (shared/agentWriteConfirm.ts). Absent on an older server. */
  confirmedInApp?: boolean;
  approvalNote: string | null;
  text: string;
  memory: Memory;
  memoryError: string | null;
  /** Why the memory has no copy yet, and when it is next tried. Absent on an older server. */
  memoryReason?: MemoryReason | null;
  memoryNextAt?: string | null;
}

type MemoryLink = "on" | "off" | "not_connected";

export default function ApprovedWritesPanel({ password }: { password: string }) {
  const { t, i18n } = useLingui();
  const [writes, setWrites] = useState<ApprovedWrite[] | null>(null);

  const [link, setLink] = useState<MemoryLink>("on");
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState<"queued" | "failed" | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/admin/agent-approvals`, { headers: authHeaders(password) });
      if (!r.ok) return;
      const d = (await r.json()) as { writes?: ApprovedWrite[]; memoryLink?: MemoryLink };
      setWrites(Array.isArray(d.writes) ? d.writes : []);
      setLink(d.memoryLink ?? "on");
    } catch {
      // What was read before stays on the screen.
    }
  }, [password]);
  useEffect(() => void load(), [load]);

  const tryAgain = async () => {
    setAsking(true);
    const r = await fetch(`${API_BASE}/admin/agent-approvals/retry`, { method: "POST", headers: authHeaders(password) }).catch(() => null);
    setAsked(r?.ok ? "queued" : "failed");
    if (r?.ok) await load();
    setAsking(false);
  };

  if (writes === null) return null;

  const MEMORY_WORDS: Record<Memory, string> = {
    sent: t({ message: "In the memory", context: "approved writes, the memory record" }),
    waiting: t({ message: "Waiting to send", context: "approved writes, the memory record" }),
    failed: t({ message: "Still trying", context: "approved writes, the memory record" }),
    blocked: t({ message: "Needs fuller access", context: "approved writes, the memory record" }),
    stopped: t({ message: "Stopped after 20 tries", context: "approved writes, the memory record" }),
    held: t({ message: "Held", context: "approved writes, the memory record" }),
    dropped: t({ message: "Not sent", context: "approved writes, the memory record" }),
    none: t({ message: "Not queued", context: "approved writes, the memory record" }),
  };
  const when = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(i18n.locale, { dateStyle: "medium", timeStyle: "short" });
  };

  const REASON_WORDS: Record<MemoryReason, string> = {
    needs_access: t({ message: "The memory does not let this village's connection save records. The connection needs fuller access: the people who run the memory give it, and whoever runs this village's server puts the new key in.", context: "approved writes, why the memory has no copy" }),
    key_refused: t({ message: "The memory refused this village's key. The people who run the memory can give a new one.", context: "approved writes, why the memory has no copy" }),
    no_answer: t({ message: "The memory could not be reached, or turned the request away.", context: "approved writes, why the memory has no copy" }),
    unreadable: t({ message: "The memory answered in a way this village could not read.", context: "approved writes, why the memory has no copy" }),
    declined: t({ message: "The memory answered and did not take the record.", context: "approved writes, why the memory has no copy" }),
    unknown: t({ message: "The memory gave no reason this page knows.", context: "approved writes, why the memory has no copy" }),
  };
  const missing = writes.filter((w) => w.memory === "failed" || w.memory === "blocked" || w.memory === "stopped");
  const missingCount = missing.length;
  const reasons = Array.from(new Set(missing.map((w) => w.memoryReason ?? "unknown")));
  const answers = Array.from(new Set(missing.flatMap((w) => (w.memoryError ? [w.memoryError] : []))));
  const unsent = missingCount > 0 || writes.some((w) => w.memory === "waiting");

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4" aria-label={t({ message: "Approved agent writes", context: "approved writes" })} role="region">
      <p className="text-sm font-semibold text-foreground"><Trans context="approved writes">Approved agent writes</Trans></p>
      <p className="text-sm text-muted-foreground">
        <Trans context="approved writes">
          Each change the connector made with a person's approval: when, what, who approved it and their words. A copy of each goes to the village's organisational memory, and the last column says whether it is there yet.
        </Trans>
      </p>
      {unsent && (missingCount > 0 || link !== "on") && (
        <div className="space-y-2 rounded-lg border border-border bg-muted p-3 text-sm text-foreground" data-memory-missing="">
          <p className="font-medium">
            <Trans context="approved writes">These changes were made and they stand. Only the copy in the memory is missing.</Trans>
            {missingCount > 0 && <> <Trans context="approved writes, how many records the memory does not have">Missing copies: {missingCount}.</Trans></>}
          </p>
          {link !== "on" && (
            <p>
              {link === "off"
                ? <Trans context="approved writes">The Organisational Memory module is off, so nothing is sent until it is on.</Trans>
                : <Trans context="approved writes">The memory is not connected, so nothing is sent until it is.</Trans>}
            </p>
          )}
          {reasons.map((r) => <p key={r}>{REASON_WORDS[r]}</p>)}
          {answers.length > 0 && (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer py-1"><Trans context="approved writes">What the memory's side answered</Trans></summary>
              {answers.map((a) => <p key={a} className="break-words">{a}</p>)}
            </details>
          )}
          {missingCount > 0 && (
            <button type="button" className={BTN_SECONDARY} disabled={asking} onClick={() => void tryAgain()}>
              <Trans context="approved writes, button">Try again</Trans>
            </button>
          )}
        </div>
      )}
      <p role="status" className="text-sm text-foreground empty:hidden">
        {asked === "queued" && link === "on" && <Trans context="approved writes">Waiting to send. The next send is within 15 minutes.</Trans>}
        {asked === "queued" && link !== "on" && <Trans context="approved writes">Waiting to send, once the memory is connected.</Trans>}
        {asked === "failed" && <Trans context="approved writes">That did not work. Nothing changed. Try once more.</Trans>}
      </p>
      {writes.length === 0 ? (
        <p className="text-sm text-muted-foreground"><Trans context="approved writes">No approved writes yet.</Trans></p>
      ) : (
        <ul className="divide-y divide-border">
          {writes.map((w) => (
            <li key={w.writeKey} className="grid gap-1 py-2 sm:grid-cols-[10rem_1fr_8rem] sm:gap-3">
              <span className="text-xs text-muted-foreground">{when(w.at)}</span>
              <div className="min-w-0 space-y-1">
                {w.what ? (
                  <p className="text-sm text-foreground">
                    {w.what}
                    {w.target && <span className="text-muted-foreground"> ({w.target})</span>}
                  </p>
                ) : (
                  <p className="break-words text-sm text-foreground">{w.text}</p>
                )}
                {w.approvedBy && (
                  <p className="text-xs text-muted-foreground">
                    {/* The agent typed this name itself (audit, 15 Nov 2026); whether its holder pressed Yes in the app is a fact the record carries. */}
                    {w.confirmedInApp
                      ? <Trans context="approved writes">The agent says {w.approvedBy} approved it. The person who holds the agent confirmed it in the app.</Trans>
                      : <Trans context="approved writes">The agent says {w.approvedBy} approved it. No person confirmed it in the app.</Trans>}
                  </p>
                )}
                {w.approvalNote && <blockquote className="break-words border-l-2 border-border pl-2 text-xs text-foreground">{w.approvalNote}</blockquote>}
              </div>
              <span className={`text-xs ${w.memory === "sent" ? "text-foreground" : "text-muted-foreground"}`}>
                {MEMORY_WORDS[w.memory]}
                {w.memoryNextAt && <span className="block"><Trans context="approved writes, when the record is next tried">Next try: {when(w.memoryNextAt)}</Trans></span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
