/**
 * One list of requests, feedback, and Sera tasks, with the role applications
 * still waiting shown above it, open, whatever view is chosen (Rye, 16 Nov 2026).
 *
 * Each row opens the tab that already knows how to handle it. The kind of
 * list you were looking at stays in the address and on this device.
 *
 * A LIST THAT DID NOT LOAD IS NAMED. Each read that is refused or fails keeps
 * the rows the others brought, and the page says which list is missing, so it
 * never passes for an empty one.
 */
import { useCallback, useEffect, useState } from "react";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { storedText, writeStored } from "@/lib/safeStorage";
import { requestRow } from "./waitingWork";
import RoleApplicationsList from "./RoleApplicationsList";
import { fetchWaitingRoleApplications, NO_ROLE_APPLICATIONS_READ, type RoleApplicationsRead } from "./roleApplicationsWaiting";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export type InboxKind = "all" | "requests" | "feedback" | "sera";

export interface InboxItem {
  id: string;
  kind: Exclude<InboxKind, "all">;
  title: string;
  detail: string;
  next: string;
  tab: string;
  /** A page outside the admin panel that handles it (quest work: /review). Absent, the tab opens. */
  href?: string;
}

const NEXT: Record<InboxItem["kind"], MessageDescriptor> = {
  requests: msg({ message: "Open it and answer.", context: "admin inbox: what to do with a request" }),
  feedback: msg({ message: "Read it and say what you will do.", context: "admin inbox: what to do with a note of feedback" }),
  sera: msg({ message: "Open the Sera board and decide.", context: "admin inbox: what to do with a Sera task" }),
};

export function inboxItem(kind: InboxItem["kind"], id: string, title: string, tab: string, detail = ""): InboxItem {
  return { id: `${kind}:${id}`, kind, title: title.trim() || i18n._(msg({ message: "Untitled", context: "admin inbox: a row with no title" })), detail, next: i18n._(NEXT[kind]), tab };
}

const VIEW_KEY = "admin.inboxView";

export function inboxViewFrom(search: string): InboxKind {
  const value = new URLSearchParams(search).get("inbox");
  if (value === "requests" || value === "feedback" || value === "sera" || value === "all") return value;
  const stored = storedText("local", VIEW_KEY);
  if (stored === "requests" || stored === "feedback" || stored === "sera" || stored === "all") return stored;
  return "all";
}

export function rememberInboxView(kind: InboxKind): void {
  writeStored("local", VIEW_KEY, kind);
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  if (kind === "all") params.delete("inbox");
  else params.set("inbox", kind);
  const query = params.toString();
  window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
}

export default function UnifiedInbox({ password, onOpen }: { password: string; onOpen: (tab: string) => void }) {
  const { t } = useLingui();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [kind, setKind] = useState<InboxKind>(() => inboxViewFrom(window.location.search));
  // The kinds with a list that did not load.
  const [unread, setUnread] = useState<InboxItem["kind"][]>([]);
  const [roleApps, setRoleApps] = useState<RoleApplicationsRead>({ rows: [], unread: 0 });
  const [turn, setTurn] = useState(0);
  const again = useCallback(() => setTurn((n) => n + 1), []);

  useEffect(() => {
    let gone = false;
    fetchWaitingRoleApplications(password).catch(() => NO_ROLE_APPLICATIONS_READ).then((read) => { if (!gone) setRoleApps(read); });
    return () => { gone = true; };
  }, [password, turn]);

  useEffect(() => {
    let gone = false;
    // One list, or null when it was refused, failed, or came back with no list in it.
    const read = (path: string, listIn: (body: any) => unknown): Promise<any[] | null> =>
      fetch(`${API_BASE}${path}`, { headers: authHeaders(password) })
        .then((r) => (r.ok ? r.json() : null))
        .then((body) => { const list = listIn(body); return Array.isArray(list) ? list : null; })
        .catch(() => null);
    Promise.all([
      read("/admin/submissions", (b) => b),
      read("/admin/feedback", (b) => b?.items),
      read("/admin/member-tasks/bridge", (b) => b?.review),
      // Quest work turned in and waiting for a check (the lead, 27 Nov 2026), from the consent queue itself.
      read("/admin/quest-claims", (b) => b),
    ]).then(([subs, feedback, bridge, claims]) => {
      if (gone) return;
      const lost: InboxItem["kind"][] = [];
      if (!subs || !claims) lost.push("requests");
      if (!feedback) lost.push("feedback");
      if (!bridge) lost.push("sera");
      setUnread(lost);
      const requests = (subs ?? []).slice(0, 30).map((s: { id?: string; type?: string; status?: string; submittedAt?: string; data?: { name?: string } }) => {
        const row = requestRow({ id: s.id, name: s.data?.name, type: s.type, status: s.status, submittedAt: s.submittedAt });
        return { ...inboxItem("requests", row.id, row.title, "submissions"), detail: row.detail, next: row.next };
      });
      // A feedback row carries `title` (server/routes/feedback.ts); reading `body` showed "A note" for every one.
      const notes = (feedback ?? []).slice(0, 30).map((f: { id?: string; title?: string; body?: string; message?: string }) =>
        inboxItem("feedback", String(f.id ?? ""), String(f.title || f.body || f.message || t({ message: "A note", context: "admin inbox: a feedback row with no words" })), "feedback"));
      const tasks = (bridge ?? []).slice(0, 30).map((task: { feedbackId?: string; title?: string }) =>
        inboxItem("sera", String(task.feedbackId ?? ""), String(task.title || t({ message: "A Sera task", context: "admin inbox: a Sera task row with no title" })), "modules"));
      // Only work waiting on a check shows; a quest still in somebody's hands asks nothing of an admin.
      const work = (claims ?? [])
        .filter((c: { status?: string }) => c.status === "submitted")
        .slice(0, 30)
        .map((c: { id?: string; questTitle?: string; userName?: string }) => ({
          ...inboxItem("requests", `quest-${String(c.id ?? "")}`, String(c.questTitle || t({ message: "A quest", context: "admin inbox: quest work with no title" })), "review"),
          detail: c.userName ? t({ message: `Turned in by ${String(c.userName)}`, context: "admin inbox: who turned in quest work" }) : "",
          next: t({ message: "Read the work and consent on the review page.", context: "admin inbox: what to do with quest work" }),
          href: "/review",
        }));
      setItems([...work, ...requests, ...notes, ...tasks]);
    });
    return () => { gone = true; };
  }, [password, turn]);

  const shown = items.filter((item) => kind === "all" || item.kind === kind);
  const missing = unread.filter((k) => kind === "all" || k === kind);
  const chip = (value: InboxKind) =>
    value === "all" ? t({ message: "All", context: "admin inbox, filter chip: every kind" }) : value === "requests" ? t({ message: "Requests", context: "admin inbox, filter chip: requests only" }) : value === "feedback" ? t({ message: "Feedback", context: "admin inbox, filter chip: feedback only" }) : t({ message: "Sera tasks", context: "admin inbox, filter chip: Sera tasks only" });
  const missingNames = missing.map(chip).join(", ");
  const choose = (next: InboxKind) => {
    setKind(next);
    rememberInboxView(next);
  };

  return (
    <section aria-label={t({ message: "Inbox", context: "UnifiedInbox, aria-label" })} className="mt-4">
      <div className="mb-4"><RoleApplicationsList rows={roleApps.rows} unread={roleApps.unread} onRetry={again} /></div>
      <div className="flex flex-wrap gap-2">
        {(["all", "requests", "feedback", "sera"] as InboxKind[]).map((value) => (
          <button key={value} type="button" aria-pressed={kind === value} onClick={() => choose(value)} className="inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900">
            {chip(value)}
          </button>
        ))}
      </div>
      {missing.length > 0 && (
        <div role="alert" className="mt-2" data-inbox-unread={missing.join(" ")}>
          <p className="text-sm text-foreground"><Trans context="admin inbox: the lists that did not load, named">Did not load: {missingNames}. More may be waiting there.</Trans></p>
          <button type="button" onClick={again} className="mt-2 inline-flex min-h-[44px] items-center rounded-lg border border-border bg-card px-3 text-sm text-foreground"><Trans context="admin inbox: read the lists again">Try again</Trans></button>
        </div>
      )}
      <ul className="mt-3 space-y-2">
        {shown.length === 0 ? missing.length > 0 ? null : <li className="text-sm text-gray-700"><Trans context="UnifiedInbox, li">Nothing in this view.</Trans></li> : shown.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => item.href ? window.location.assign(item.href) : item.kind === "sera" ? window.location.assign("/modules/saberra") : onOpen(item.tab)} className="flex min-h-[44px] w-full flex-col items-start rounded-xl border border-gray-200 bg-white px-3 py-2 text-left">
              <span className="text-base font-medium text-gray-900">{item.title}</span>
              {item.detail ? <span className="text-sm text-gray-700">{item.detail}</span> : null}
              <span className="text-sm text-gray-700">{item.next}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
