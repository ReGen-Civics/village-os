/**
 * A REPORT IN THE HALL (design/HALL.md 2.5, the end test's "deal with a report", 2 presses from /admin even with an
 * older form ahead): the list's own row with its door to the Reports room, where hiding, locking and putting back
 * stay, and under it the two acts that close a report, in the kit's look (kit.css, which the Hall's frame loads). They call the routes the Reports room calls
 * (pages/Admin.tsx ForumReportCard and MessageReportCard): PUT /api/admin/forum/reports/:id and
 * PUT /api/admin/messages/reports/:id with { status }. Nothing here hides or deletes anyone's words.
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import type { InboxItem } from "@shared/reviewInbox";
import InboxRow from "@/components/reviewInbox/InboxRow";
import { inboxHeaders } from "@/components/reviewInbox/useReviewInbox";
import { refusal } from "@/components/admin/adminApi";

/** The report's half and id from the list's key (`report:forum:<id>`, `report:message:<id>`), or null. */
export function reportOf(key: string): { half: "forum" | "message"; id: string } | null {
  const m = /^report:(forum|message):(.+)$/.exec(key);
  return m ? { half: m[1] as "forum" | "message", id: m[2] } : null;
}

export default function HallReportCard({ item, onDone }: { item: InboxItem; onDone: () => void }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const report = reportOf(item.key);
  if (!report) return <InboxRow item={item} />;
  const close = async (status: "resolved" | "dismissed") => {
    setBusy(true);
    setSaid(null);
    try {
      const res = await fetch(`/api/admin/${report.half === "forum" ? "forum" : "messages"}/reports/${encodeURIComponent(report.id)}`, {
        method: "PUT",
        headers: { ...inboxHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(refusal(body, t({ message: "That report could not be updated.", context: "admin garden, the Hall's report card: a refusal" })));
      setSaid(status === "resolved"
        ? t({ message: "Marked handled.", context: "admin garden, the Hall's report card: after Handled" })
        : t({ message: "Closed. Nothing was wrong here.", context: "admin garden, the Hall's report card: after Nothing wrong here" }));
      onDone();
    } catch (err) {
      setSaid(err instanceof Error ? err.message : t({ message: "That report could not be updated.", context: "admin garden, the Hall's report card: a refusal" }));
    }
    setBusy(false);
  };
  return (
    <InboxRow
      item={item}
      acts={<div data-hall-report={item.key}>
        <div className="kit-acts">
          <button type="button" className="kit-control" disabled={busy} onClick={() => void close("resolved")}>
            {t({ message: "Handled", context: "admin garden, the Hall's report card: button" })}
          </button>
          <button type="button" className="kit-control" disabled={busy} onClick={() => void close("dismissed")}>
            {t({ message: "Nothing wrong here", context: "admin garden, the Hall's report card: button" })}
          </button>
        </div>
        <p className="kit-oneline">
          {t({ message: "Either closes the report and leaves the post as it is. The person who reported it is told it was looked at. Hiding and locking are in the Reports room.", context: "admin garden, the Hall's report card: what closing does and who is told" })}
        </p>
        {said ? <p role="status" className="hall-order">{said}</p> : null}
      </div>}
    />
  );
}
