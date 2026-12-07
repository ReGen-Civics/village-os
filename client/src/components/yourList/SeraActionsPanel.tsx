/**
 * SERA'S ACTIONS, ON THE BRIDGE PANEL (End of Moon addendum v6, B7).
 *
 * Every action Sera's agent took through the connector, newest first, each
 * with an Undo button for a steward. Undo works for 30 days and only while
 * nobody has touched what the action wrote; when it cannot, the server says
 * why and that sentence is shown. Its own lazy chunk.
 */
import { useCallback, useEffect, useState } from "react";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { BTN_QUIET, HINT } from "@/components/sessions/roomUi";
// A value import of the runtime, so the build compiles these messages (client/src/config/navWords.ts says why).
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { MessageDescriptor } from "@lingui/core";

type SeraTool = "link_sera_person" | "suggest_task" | "set_board_access" | "draft_agenda_item" | "suggest_moon_item" | "undo_sera_action";
interface Action { id: string; tool: SeraTool; subjectUserId: string | null; subjectName?: string | null; state: string; createdAt: string; undoneAt: string | null }

const TOOL_WORDS: Record<SeraTool, MessageDescriptor> = {
  link_sera_person: msg({ message: "Linked a member to their Sera person", context: "Sera's actions panel (steward): what Sera's agent did" }),
  suggest_task: msg({ message: "Suggested a task", context: "Sera's actions panel (steward): what Sera's agent did" }),
  set_board_access: msg({ message: "Switched a task board", context: "Sera's actions panel (steward): what Sera's agent did" }),
  draft_agenda_item: msg({ message: "Drafted an agenda item", context: "Sera's actions panel (steward): what Sera's agent did" }),
  suggest_moon_item: msg({ message: "Suggested a moon item", context: "Sera's actions panel (steward): what Sera's agent did" }),
  undo_sera_action: msg({ message: "Undid an action", context: "Sera's actions panel (steward): what Sera's agent did" }),
};

export default function SeraActionsPanel({ password }: { password: string }) {
  const { t } = useLingui();
  const [actions, setActions] = useState<Action[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/admin/agent-actions?scope=sera.undoable&limit=50`, { headers: authHeaders(password) });
      if (!r.ok) return setActions(null);
      setActions(((await r.json()) as { actions: Action[] }).actions ?? []);
    } catch {
      setActions(null);
    }
  }, [password]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!actions || actions.length === 0) return null;

  const undo = async (id: string) => {
    setBusy(true);
    try {
      const r = await fetch(`${API_BASE}/admin/agent-actions/${encodeURIComponent(id)}/undo`, { method: "POST", headers: authHeaders(password, { "Content-Type": "application/json" }), body: "{}" });
      const d = await r.json().catch(() => ({}));
      setNote(r.ok ? t({ message: "Put back.", context: "Sera's actions panel (steward): an action was undone" }) : refusal(d, t({ message: "That could not be put back.", context: "Sera's actions panel (steward): undoing was refused with no reason given" })));
      void load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4">
      <p className="text-sm font-semibold text-foreground"><Trans context="SeraActionsPanel, p">What Sera's agent did ({actions.length})</Trans></p>
      {note && <p role="status" className={HINT}>{note}</p>}
      <ul className="mt-1 space-y-1">
        {actions.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm text-foreground">
            <span className="min-w-0 flex-1">
              {TOOL_WORDS[a.tool] ? i18n._(TOOL_WORDS[a.tool]) : a.tool}
              {a.subjectName ? <span><Trans context="SeraActionsPanel, span">, for {a.subjectName}</Trans></span> : null} <span className={HINT}>{a.createdAt.slice(0, 10)}{a.state === "undone" ? `, ${t({ message: "undone", context: "Sera's actions panel (steward): after the date, the action was undone" })}` : a.state === "refused" ? `, ${t({ message: "refused", context: "Sera's actions panel (steward): after the date, the action was refused" })}` : ""}</span>
            </span>
            {a.state === "done" && a.tool !== "undo_sera_action" && (
              <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => void undo(a.id)}><Trans context="SeraActionsPanel, button">Undo</Trans></button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
