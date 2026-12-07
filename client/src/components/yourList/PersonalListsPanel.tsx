/**
 * STEWARD: whose personal task list is on ("Your list", PR 2).
 *
 * Each member's list starts off. A steward turns it on here, one member at a
 * time, and it appears on that member's profile under their task board. The
 * switch waits for the server's answer before it shows the new state.
 *
 * This panel reads ids and names only. A member's tasks, and any journal words
 * a task carries, are never shown here.
 */
import { useCallback, useEffect, useState } from "react";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import LibraryImportPanel from "./LibraryImportPanel";
import BridgePanel from "./BridgePanel";
import { BTN_SECONDARY, HINT, LABEL_CAPS, PANEL } from "@/components/sessions/roomUi";
import { Trans, useLingui } from "@lingui/react/macro";

export interface PanelPerson {
  id: string;
  name?: string | null;
  email?: string | null;
}

export default function PersonalListsPanel({ password, players }: { password: string; players: PanelPerson[] }) {
  const { t } = useLingui();
  const [on, setOn] = useState<string[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/member-tasks/access`, { headers: authHeaders(password) });
      const data = await res.json().catch(() => ({}));
      setOn(res.ok && Array.isArray(data.on) ? data.on.map(String) : []);
      if (!res.ok) setProblem(refusal(data, t({ message: "Could not read whose lists are on.", context: "personal task lists panel (steward): reading the access list failed" })));
    } catch {
      setOn([]);
      setProblem(t({ message: "Could not reach the village.", context: "personal task lists panel (steward): the network did not answer, on reading" }));
    }
  }, [password, t]);
  useEffect(() => { void load(); }, [load]);

  const flip = async (id: string, next: boolean) => {
    setBusy(id);
    setProblem(null);
    try {
      const res = await fetch(`${API_BASE}/admin/member-tasks/access/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ on: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setProblem(refusal(data, t({ message: "That did not save.", context: "personal task lists panel (steward): switching a list was refused with no reason given" })));
    } catch {
      setProblem(t({ message: "Could not reach the village.", context: "personal task lists panel (steward): the network did not answer, on a switch" }));
    }
    setBusy(null);
    await load();
  };

  const q = query.trim().toLowerCase();
  const people = players.filter((p) => !q || `${p.name ?? ""} ${p.email ?? ""}`.toLowerCase().includes(q));
  const onSet = new Set(on ?? []);
  const listsOn = onSet.size;

  return (
    <section className={`${PANEL} mb-4`} aria-labelledby="personal-lists-h">
      <h3 id="personal-lists-h" className="text-lg font-semibold text-foreground"><Trans context="PersonalListsPanel, h3">Personal task lists</Trans></h3>
      <p className={`${HINT} mt-1`}>
        <Trans context="PersonalListsPanel, p">Turn on Your list for a member. It shows on their profile under their task board. You never see their tasks here.
      </Trans></p>
      <p className={`${HINT} mt-1`}>{on === null ? t({ message: "Reading...", context: "personal task lists panel (steward): while the access list is read" }) : t({ message: `${listsOn} on`, context: "personal task lists panel (steward): how many members have Your list on" })}</p>
      <label className="mt-3 block">
        <span className={LABEL_CAPS}><Trans context="PersonalListsPanel, span">Find a member</Trans></span>
        <input
          className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t({ message: "Name or email", context: "PersonalListsPanel, placeholder" })}
        />
      </label>
      {problem && <p role="alert" className="mt-2 text-sm text-foreground">{problem}</p>}
      {q && (
        <ul className="mt-3 space-y-2">
          {people.slice(0, 12).map((p) => {
            const isOn = onSet.has(p.id);
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 text-foreground">
                  {p.name || p.email || p.id}
                  <span className={`${HINT} ml-2`}>{isOn ? t({ message: "List on", context: "personal task lists panel (steward): beside a member, their list is on" }) : t({ message: "List off", context: "personal task lists panel (steward): beside a member, their list is off" })}</span>
                </span>
                <button type="button" className={BTN_SECONDARY} disabled={busy === p.id || on === null} onClick={() => flip(p.id, !isOn)}>
                  {isOn ? t({ message: "Turn off", context: "personal task lists panel (steward): button, switch a member's list off" }) : t({ message: "Turn on", context: "personal task lists panel (steward): button, switch a member's list on" })}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <LibraryImportPanel password={password} players={players} />
      <BridgePanel password={password} />
    </section>
  );
}
