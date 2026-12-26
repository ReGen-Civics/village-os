/**
 * STEWARD: one member's personal task list, on or off ("Your list", PR 2), in their own card on Players.
 *
 * It waits for the server's answer before it shows the new state. It reads ids only: a member's tasks, and any journal
 * words a task carries, are never shown here.
 */
import { useState } from "react";
import { API_BASE, refusal, sendJson } from "@/components/admin/adminApi";
import { BTN_SECONDARY, LABEL_CAPS } from "@/components/sessions/roomUi";
import { Trans, useLingui } from "@lingui/react/macro";

/** One member's list, on or off. `on` is everybody whose list is on: null while it is read, `false` when it could not be. */
export default function ListSwitch({ userId, name, on, password, onChanged }: { userId: string; name: string; on: string[] | null | false; password: string; onChanged: (on: string[]) => void }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const isOn = !!on && on.includes(userId);

  const flip = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const res = await sendJson(`${API_BASE}/admin/member-tasks/access/${encodeURIComponent(userId)}`, password, { on: !isOn });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setProblem(refusal(data, t({ message: "That did not save.", context: "personal task lists panel (steward): switching a list was refused with no reason given" })));
      else onChanged(isOn ? (on || []).filter((id) => id !== userId) : [...(on || []), userId]);
    } catch {
      setProblem(t({ message: "Could not reach the village.", context: "personal task lists panel (steward): the network did not answer, on a switch" }));
    }
    setBusy(false);
  };

  return (
    <section aria-label={t({ message: `${name}'s task list`, context: "players page, a person's card: their own task list" })} className="rounded-xl bg-muted px-4 py-3 sm:col-span-2">
      <h4 className={LABEL_CAPS}><Trans context="players page, a person's card, heading">Their task list</Trans></h4>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm text-foreground">
          {on === null
            ? t({ message: "Reading...", context: "personal task lists panel (steward): while the access list is read" })
            : on === false
            ? t({ message: "Could not read whose lists are on.", context: "personal task lists panel (steward): reading the access list failed" })
            : isOn
              ? t({ message: "List on", context: "personal task lists panel (steward): beside a member, their list is on" })
              : t({ message: "List off", context: "personal task lists panel (steward): beside a member, their list is off" })}
          <span className="block text-xs text-muted-foreground"><Trans context="players page, a person's card: what the task list switch does">It shows on their profile under their task board. You never see their tasks here.</Trans></span>
        </p>
        <button type="button" className={BTN_SECONDARY} disabled={busy || !on} onClick={() => void flip()}>
          {isOn ? t({ message: "Turn off", context: "personal task lists panel (steward): button, switch a member's list off" }) : t({ message: "Turn on", context: "personal task lists panel (steward): button, switch a member's list on" })}
        </button>
      </div>
      {problem && <p role="alert" className="mt-2 text-sm text-foreground">{problem}</p>}
    </section>
  );
}
