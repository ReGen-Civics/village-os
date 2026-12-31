/**
 * ROLE APPLICATIONS THAT ARE WAITING, for Admin's Today and Inbox.
 *
 * Two doors bring a role application in, and both must show on the first
 * screen an admin sees (Rye, 16 Nov 2026: "I should see role applications here
 * in admin"). An application from somebody with no account sat only in a
 * collapsed panel on the form list, and was missed.
 *
 * - People with no account: `GET /api/admin/open-proposals`. Its `proposals`
 *   are the confirmed ones, which is every one still waiting for an answer.
 * - Members: `GET /api/governance/role-applications`, where `awaiting-holder`
 *   and `voting` are still open (OPEN_STATUSES, shared/seatApplications.ts).
 *
 * Each row names the applicant, the role, when, and links straight to the
 * application's own page. Reading only: nothing here decides anything. A read
 * that fails or is refused never throws, so Today still loads, and it is never
 * an empty list either: `unread` says how many of the two doors did not answer,
 * and the list says so (RoleApplicationsList.tsx).
 */
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { i18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { OPEN_STATUSES, STATUS_WORDS, type ApplicationStatus } from "@shared/seatApplications";

export interface RoleApplicationRow {
  id: string;
  kind: "no-account" | "member";
  who: string;
  role: string;
  /** ISO time it reached the village, or null when not recorded. */
  at: string | null;
  when: string;
  status: string;
  href: string;
}

interface OpenDeskShape {
  proposals?: Array<{
    id?: string;
    name?: string | null;
    roles?: Array<{ name?: string | null }>;
    createdAt?: string | null;
    confirmedAt?: string | null;
    /** Adopted and in its first week: the desk keeps it under Start, and it waits on nobody's decision. */
    adopted?: boolean;
  }>;
}

interface MemberListShape {
  applications?: Array<{
    id?: string;
    href?: string;
    status?: string;
    candidate?: { name?: string | null } | null;
    seats?: Array<{ name?: string | null }>;
    createdAt?: string | null;
  }>;
}

export function whenLabel(iso: string | null | undefined): string {
  const at = new Date(iso ?? "");
  if (!iso || Number.isNaN(at.getTime())) return i18n._(msg({ message: "Date not recorded", context: "admin, a role application whose date was not saved" }));
  return at.toLocaleString([], { month: "short", day: "numeric", year: "numeric" });
}

function roleNames(names: Array<string | null | undefined>, missing: string): string {
  const list = names.map((n) => String(n ?? "").trim()).filter(Boolean);
  return list.length ? list.join(", ") : missing;
}

const isOpen = (status: string | undefined): status is ApplicationStatus =>
  typeof status === "string" && (OPEN_STATUSES as readonly string[]).includes(status);

/** Both lists as one, oldest first: the person who has waited longest is at the top. */
export function roleApplicationRows(desk: OpenDeskShape | null | undefined, members: MemberListShape | null | undefined): RoleApplicationRow[] {
  const open: RoleApplicationRow[] = (Array.isArray(desk?.proposals) ? desk!.proposals! : [])
    .filter((p) => typeof p?.id === "string" && p.id && !p.adopted)
    .map((p) => {
      const at = p.confirmedAt || p.createdAt || null;
      return {
        id: `open:${p.id}`,
        kind: "no-account",
        who: String(p.name ?? "").trim() || i18n._(msg({ message: "Name taken off", context: "admin, a role application from someone whose name was removed" })),
        role: roleNames((p.roles ?? []).map((r) => r?.name), i18n._(msg({ message: "A role no longer offered", context: "admin, a role application for a role that is gone" }))),
        at,
        when: whenLabel(at),
        status: "No account yet",
        href: `/open-proposals/${encodeURIComponent(String(p.id))}`,
      };
    });
  const mine: RoleApplicationRow[] = (Array.isArray(members?.applications) ? members!.applications! : [])
    .filter((a) => typeof a?.id === "string" && a.id && isOpen(a.status))
    .map((a) => ({
      id: `member:${a.id}`,
      kind: "member",
      who: String(a.candidate?.name ?? "").trim() || i18n._(msg({ message: "A member", context: "admin, a role application from a member with no name saved" })),
      role: roleNames((a.seats ?? []).map((s) => s?.name), i18n._(msg({ message: "A role", context: "admin, a role application with no role name saved" }))),
      at: a.createdAt ?? null,
      when: whenLabel(a.createdAt),
      status: STATUS_WORDS[a.status as ApplicationStatus],
      href: a.href || `/role-applications/${encodeURIComponent(String(a.id))}`,
    }));
  const time = (row: RoleApplicationRow) => {
    const t = new Date(row.at ?? "").getTime();
    return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
  };
  return [...open, ...mine].sort((x, y) => time(x) - time(y));
}

export function roleApplicationsSentence(count: number): string {
  if (count === 0) return i18n._(msg({ message: "No role application is waiting.", context: "admin, home, the count of role applications waiting" }));
  return i18n._(msg({ message: plural(count, { one: "# role application is waiting.", other: "# role applications are waiting." }), context: "admin, home, the count of role applications waiting" }));
}

/** What both doors answered: the rows that loaded, and how many of the two reads did not load. */
export interface RoleApplicationsRead {
  rows: RoleApplicationRow[];
  unread: 0 | 1 | 2;
}

/** Both doors unread: what a page holds when the whole read was given up. */
export const NO_ROLE_APPLICATIONS_READ: RoleApplicationsRead = { rows: [], unread: 2 };

/** Reads both doors. A refusal, a failure, or an answer with no list in it is counted as unread, never as nothing waiting. */
export async function fetchWaitingRoleApplications(password: string, signal?: AbortSignal): Promise<RoleApplicationsRead> {
  const read = (url: string) =>
    fetch(url, { headers: authHeaders(password), signal })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  const [desk, members] = await Promise.all([
    read(`${API_BASE}/admin/open-proposals`),
    read(`${API_BASE}/governance/role-applications`),
  ]);
  const lost = Number(!Array.isArray(desk?.proposals)) + Number(!Array.isArray(members?.applications));
  return { rows: roleApplicationRows(desk, members), unread: lost as RoleApplicationsRead["unread"] };
}
