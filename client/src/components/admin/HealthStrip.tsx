/**
 * A word and a shape for each connection, at the Fire's home and at setup;
 * and in every other room ONE LINE while a connection that worked has stopped
 * (`full={false}`; the coordinator, 23 Dec 2026). A service nobody connected is
 * not broken, and when all is well the line is not there at all. On the old
 * dashboard (`always`) the line stands in every room and says so either way.
 *
 * Colour is never the only signal. Each row says Working, Needs you, or
 * Broken right now, and the shape matches the word.
 */
import { useEffect, useState } from "react";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { revealCard } from "./revealCard";
import { connectionRows, type ConnectionRow, type ConnState } from "./todayGlance";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";

const SHAPE: Record<ConnState, string> = {
  working: "rounded-sm",
  needs: "rounded-full",
  broken: "rounded-sm rotate-45",
};

function openService(onOpen: (tab: string) => void, id: string) {
  onOpen(id === "calendar" ? "events-admin" : "integrations");
  revealCard(id);
}

export default function HealthStrip({ password, onOpen, full = true, always = false }: { password: string; onOpen: (tab: string) => void; full?: boolean; always?: boolean }) {
  const { t } = useLingui();
  const [rows, setRows] = useState<ConnectionRow[] | null>(null);
  useEffect(() => {
    let gone = false;
    fetch(`${API_BASE}/admin/integrations`, { headers: authHeaders(password) })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (!gone && data) setRows(connectionRows(data)); })
      .catch(() => { if (!gone) setRows([]); });
    return () => { gone = true; };
  }, [password]);
  if (!rows || rows.length === 0) return null;
  if (!full && always) {
    const needs = rows.filter((row) => row.state !== "working").length;
    return (
      <button type="button" onClick={() => onOpen("integrations")} className="mb-4 inline-flex min-h-[44px] items-center rounded-full border border-border bg-card px-3 text-sm text-card-foreground">
        {needs === 0 ? t({ message: "Connections are fine.", context: "HealthStrip, the strip when every connection works" }) : t({ message: plural(needs, { one: "# connection needs you.", other: "# connections need you." }), context: "HealthStrip, the strip when some connections need the admin" })}
      </button>
    );
  }
  if (!full) {
    const broken = rows.filter((row) => row.state === "broken").length;
    if (broken === 0) return null;
    return (
      <button type="button" data-broken-connections={broken} onClick={() => onOpen("integrations")} className="inline-flex min-h-[44px] items-center gap-2 self-start rounded-full border border-destructive bg-card px-3 text-sm font-medium text-card-foreground">
        <span aria-hidden="true" className={`inline-block h-3 w-3 border-2 border-current ${SHAPE.broken}`} />
        {t({ message: plural(broken, { one: "# connection needs you.", other: "# connections need you." }), context: "HealthStrip, the strip when some connections need the admin" })}
      </button>
    );
  }
  return (
    <ul className="admin-chip-row mb-4 flex flex-nowrap gap-2 overflow-x-auto" aria-label={t({ message: "Connections", context: "HealthStrip, aria-label" })}>
      {rows.map((row) => (
        <li key={row.id} className="shrink-0">
          <button
            type="button"
            onClick={() => openService(onOpen, row.id)}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-card px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span aria-hidden="true" className={`inline-block h-3 w-3 border-2 border-current ${SHAPE[row.state]}`} />
            <span className="font-medium">{row.name}</span>
            <span>{row.word}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
