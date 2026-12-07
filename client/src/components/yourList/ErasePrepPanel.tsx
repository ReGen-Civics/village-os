/**
 * Before a steward erases a member: export their tasks (the village's own
 * copy, a file for the steward, nothing sent anywhere) and, separately, remove
 * their tasks in Sera. The Sera step is a dry run first that shows a count;
 * only a second, explicit press asks Sera to archive them. Run both BEFORE the
 * erasure itself, which forgets the member's link to Sera.
 */
import { useState } from "react";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { BTN_PRIMARY, BTN_SECONDARY, HINT, LABEL_CAPS } from "@/components/sessions/roomUi";
import type { PanelPerson } from "./PersonalListsPanel";
import { Trans, useLingui } from "@lingui/react/macro";

const FIELD = "mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground";

export default function ErasePrepPanel({ password, players, initialUserId = "", onContinue, onCancel }: {
  password: string;
  players: PanelPerson[];
  initialUserId?: string;
  /** Players tab: the steward has done the steps and goes on to delete the account. */
  onContinue?: () => void;
  onCancel?: () => void;
}) {
  const { t } = useLingui();
  const [userId, setUserId] = useState(initialUserId);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [dry, setDry] = useState<{ userId: string; count: number; code: string } | null>(null);

  const exportTasks = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`${API_BASE}/admin/member-tasks/${encodeURIComponent(userId)}/export`, { headers: authHeaders(password) });
      if (!res.ok) setMsg(refusal(await res.json().catch(() => ({})), t({ message: "The export did not run.", context: "erase preparation panel (steward): exporting the tasks was refused" })));
      else {
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement("a");
        a.href = url;
        a.download = `member-tasks-${userId}.json`;
        a.click();
        URL.revokeObjectURL(url);
        setMsg(t({ message: "Downloaded. Private detail stays out of a steward's file.", context: "erase preparation panel (steward): the export finished" }));
      }
    } catch {
      setMsg(t({ message: "Could not reach the village.", context: "erase preparation panel (steward): the network did not answer" }));
    }
    setBusy(false);
  };

  const hardDelete = async (confirm: boolean) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`${API_BASE}/admin/member-tasks/${encodeURIComponent(userId)}/sera-hard-delete`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(confirm && dry ? { confirm: true, code: dry.code } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg(refusal(data, t({ message: "Sera did not answer.", context: "erase preparation panel (steward): Sera gave no answer to the removal" })));
      else if (data.dryRun) setDry({ userId, count: Number(data.count ?? 0), code: String(data.code ?? "") });
      else {
        setDry(null);
        const archived = Number(data.count ?? 0);
        setMsg(t({ message: `Sera archived ${archived} task(s).`, context: "erase preparation panel (steward): Sera archived the member's tasks" }));
      }
    } catch {
      setMsg(t({ message: "Could not reach the village.", context: "erase preparation panel (steward): the network did not answer" }));
    }
    setBusy(false);
  };

  return (
    <div className="mt-5 border-t border-border pt-4">
      <h4 className="font-semibold text-foreground"><Trans context="ErasePrepPanel, h4">Before you erase a member</Trans></h4>
      <p className={`${HINT} mt-1`}><Trans context="ErasePrepPanel, p">Do these first: erasing a member forgets their link to Sera.</Trans></p>
      <label className="mt-2 block">
        <span className={LABEL_CAPS}><Trans context="ErasePrepPanel, span">Member</Trans></span>
        <select className={FIELD} value={userId} onChange={(e) => { setUserId(e.target.value); setDry(null); setMsg(null); }}>
          <option value=""><Trans context="erase preparation panel (steward): first choice of the member menu">Choose a member</Trans></option>
          {players.map((p) => <option key={p.id} value={p.id}>{p.name || p.email || p.id}</option>)}
        </select>
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={BTN_SECONDARY} disabled={busy || !userId} onClick={exportTasks}><Trans context="ErasePrepPanel, button">Export their tasks</Trans></button>
        <button type="button" className={BTN_SECONDARY} disabled={busy || !userId} onClick={() => hardDelete(false)}><Trans context="ErasePrepPanel, button">Also remove their tasks in Sera (dry run)</Trans></button>
      </div>
      {dry && dry.userId === userId && (
        <div className="mt-2 text-sm text-foreground" role="status">
          <p><Trans context="ErasePrepPanel, p">Sera holds {dry.count} task(s) for this member. Nothing has changed yet.</Trans></p>
          <button type="button" className={`${BTN_PRIMARY} mt-1`} disabled={busy || dry.count === 0} onClick={() => hardDelete(true)}>
            <Trans context="ErasePrepPanel, button">Yes, archive these {dry.count} in Sera
          </Trans></button>
        </div>
      )}
      {msg && <p role="alert" className="mt-2 text-sm text-foreground">{msg}</p>}
      {(onContinue || onCancel) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {onContinue && <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={onContinue}><Trans context="ErasePrepPanel, button">Go on to delete the account</Trans></button>}
          {onCancel && <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={onCancel}><Trans context="ErasePrepPanel, button">Not now</Trans></button>}
        </div>
      )}
    </div>
  );
}
