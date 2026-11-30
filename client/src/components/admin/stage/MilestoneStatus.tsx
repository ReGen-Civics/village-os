/**
 * WHERE EACH MILESTONE STANDS, under "What we show in numbers" (design STAGE.md 2.3): the milestones visitors read on
 * the home page, each with its status, changed in the same two presses as today. It reads and writes through Build
 * progress's own routes (`GET /api/admin/milestones`, `PUT /api/admin/milestones/:id`, behind their own gates), and
 * saves on change, as the room does. Adding, editing words and removing stay in the room (Open Build progress).
 *
 * The design asks for one row component shared with the room (MilestoneRow, taken out of Admin.tsx). Admin.tsx is
 * not this lane's to edit, so this is the status alone, with the room's four values in the room's order.
 */
import { useEffect, useState } from "react";
import { FIELD, HINT } from "@/components/journey/look";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import type { StageWords } from "./stageWords";

/** Build progress's four stands, in the room's order (Admin.tsx MilestonesAdminTab). */
export const MILESTONE_STATUSES = ["complete", "in-progress", "upcoming", "future"] as const;
type Status = (typeof MILESTONE_STATUSES)[number];

interface Milestone {
  id: string;
  title: string;
  phase?: string;
  status: string;
}

export default function MilestoneStatus({ token, words }: { token: string; words: StageWords }) {
  const w = words.milestones;
  const [items, setItems] = useState<Milestone[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<{ id: string; text: string; alert?: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/admin/milestones`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => live && setItems(Array.isArray(d) ? d : []))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [token]);

  const change = async (m: Milestone, status: Status) => {
    const before = m.status;
    setItems((list) => (list ?? []).map((x) => (x.id === m.id ? { ...x, status } : x)));
    setSaid(null);
    try {
      const res = await fetch(`${API_BASE}/admin/milestones/${encodeURIComponent(m.id)}`, {
        method: "PUT",
        headers: authHeaders(token, { "Content-Type": "application/json" }),
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error(refusal(await res.json().catch(() => null), words.story.fallback));
      setSaid({ id: m.id, text: w.saved(m.title) });
    } catch (e) {
      setItems((list) => (list ?? []).map((x) => (x.id === m.id ? { ...x, status: before } : x)));
      setSaid({ id: m.id, text: words.story.refused(e instanceof Error ? e.message : words.story.fallback), alert: true });
    }
  };

  if (failed) return <p role="alert" className="text-base text-destructive">{w.failed}</p>;
  if (items === null) return null;
  if (items.length === 0) return <p className={HINT}>{w.none}</p>;
  return (
    <ul className="flex flex-col" data-stage-milestones="">
      {items.map((m) => (
        <li key={m.id} className="flex flex-col gap-1 border-b border-border py-2" data-stage-milestone={m.id}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={`stage-ms-${m.id}`} className="min-w-0 text-base font-semibold text-foreground">{m.title}</label>
            <select id={`stage-ms-${m.id}`} value={m.status} onChange={(e) => void change(m, e.target.value as Status)} className={`${FIELD} min-h-11`}>
              {MILESTONE_STATUSES.map((s) => (
                <option key={s} value={s}>{w.status[s]}</option>
              ))}
            </select>
          </div>
          {said?.id === m.id ? <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>{said.text}</p> : null}
        </li>
      ))}
    </ul>
  );
}
