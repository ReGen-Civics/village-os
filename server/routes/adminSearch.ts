/**
 * GET /api/admin/search-index: what THIS person can find in Admin search.
 *
 * The entries are the registry of acts (shared/adminActs.ts): every control,
 * every act on a page that does not land on a control yet, and the steward
 * pages outside /admin, plus every dial by its label. Nothing here acts: the
 * response is words and addresses. The tabs themselves are not in it, because
 * the client already holds them for the menu (adminAreas.ts) and filters them
 * by module the same way the menu does.
 *
 * THE REGISTRY IS READ FOR WORDS ONLY. It names the key each act's own door
 * asks for, and this route asks the one gate about that key before it offers
 * the act. It never decides access from the registry: a route's own door is
 * the only thing that lets a person through it.
 *
 * WHO SEES WHAT. One gate, asked here and nowhere else. Admin is the door
 * (`isAdmin`, which also satisfies the default-deny under /api/admin). An
 * entry that names a capability is kept only when `mayStillSee` says this
 * person holds it, which reads shared/capabilities.ts: an admin is refused a
 * key the village holds, exactly as the route behind the control would refuse
 * them. An entry that names a module is kept only while that module is not off.
 * So the search never offers a control whose page would refuse the person.
 */
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import type { Capability } from "../../shared/capabilities";
import { dialEntry, dialGardenHref, type AdminSearchEntry } from "../../shared/adminSearch";
import { ADMIN_ACT_ENTRIES } from "../../shared/adminActs";
import { dialHome } from "../../shared/adminActs/derived";
import { storyServed } from "../lib/brochurePages";
import { refuse } from "../lib/refuse";

/**
 * A live dial as an entry. An admin searching for a dial wants to set it, so a dial a module owns lands in the
 * Greenhouse's Dials with that dial open (QA pass 8, P8-5), never on the member page of its module or on How we work
 * together. A dial no module owns keeps the Game Mechanics address, which the garden opens as the same Dials view.
 * Find anything, for members, keeps `dialHome`.
 */
export function dialSearchEntry(d: { key: string; label: string; description?: string; category?: string }): AdminSearchEntry {
  return { ...dialEntry(d), ...(dialHome(d.key) ? { path: dialGardenHref(d.key) } : {}) };
}

/** The Org Chart's address for a circle, and for a role inside it (`readOrgPath`: roles with no circle open under `none`). */
export const orgChartHref = (circle: string | null | undefined, role?: string): string => {
  const q = new URLSearchParams({ tab: "org-chart", circle: circle || "none" });
  if (role) q.set("role", role);
  return `/admin?${q.toString()}`;
};

/** A role as an entry: where an admin acts on it, its page in the Org Chart. Words only: never who holds it. */
export function roleSearchEntry(r: { id: string; name: string; circleId?: string | null; aim?: string | null }): AdminSearchEntry {
  return { id: `role.${r.id}`, kind: "outside", tab: "org-chart", path: orgChartHref(r.circleId, r.id), title: r.name, help: `Role, in the Org Chart${r.aim ? `: ${String(r.aim).replace(/\s+/g, " ").trim().slice(0, 140)}` : ""}`, synonyms: ["role", "seat"] };
}

/** A circle as an entry: its page in the Org Chart. */
export function circleSearchEntry(c: { id: string; name: string; purpose?: string | null; aliases?: readonly string[] }): AdminSearchEntry {
  return { id: `circle.${c.id}`, kind: "outside", tab: "org-chart", path: orgChartHref(c.id), title: c.name, help: `Circle, in the Org Chart${c.purpose ? `: ${String(c.purpose).replace(/\s+/g, " ").trim().slice(0, 140)}` : ""}`, synonyms: ["circle", ...(c.aliases ?? [])] };
}

/** The registry's entries this route serves: everything but the tabs (the menu's) and the dials (read live below). */
export const SERVED_ACT_ENTRIES: readonly AdminSearchEntry[] = ADMIN_ACT_ENTRIES.filter((e) => e.kind !== "page" && e.kind !== "dial");

export interface AdminSearchDeps extends Pick<AppDeps, "isAdmin" | "mayStillSee"> {
  /** Every dial's key, label, description and category (`allVariables()`). Values are never read. */
  dials(): Array<{ key: string; label: string; description?: string; category?: string }>;
  /** A module's effective lifecycle (`effectiveLifecycle`). */
  lifecycle(id: string): string;
  /** Whether this village serves a story page to an admin. Absent: `storyServed` (server/lib/brochurePages.ts), as Find anything reads it. */
  storyServed?(path: string): boolean;
  /** The roles an admin may find (the listing rule, as an admin reads it). Absent: none are offered. */
  roles?(): Promise<Array<{ id: string; name: string; circleId?: string | null; aim?: string | null }>>;
  /** The circles an admin may find. Absent: none are offered. */
  circles?(): Promise<Array<{ id: string; name: string; purpose?: string | null; aliases?: readonly string[] }>>;
}

/**
 * Keep the entries this person may use. Each capability is asked once. An entry on a story page is kept only while
 * `served` says the village serves that page; with no answer it is left out, never a link to the not-found page.
 */
export async function visibleEntries(
  entries: readonly AdminSearchEntry[],
  may: (cap: Capability) => Promise<boolean>,
  lifecycle: (id: string) => string,
  served: (path: string) => boolean = () => false,
): Promise<AdminSearchEntry[]> {
  const asked = new Map<Capability, boolean>();
  const out: AdminSearchEntry[] = [];
  for (const e of entries) {
    if (e.module && lifecycle(e.module) === "off") continue;
    if (e.modulesAny && e.modulesAny.every((id) => lifecycle(id) === "off")) continue;
    if (e.brochure && !served(e.brochure)) continue;
    if (e.capability) {
      if (!asked.has(e.capability)) asked.set(e.capability, await may(e.capability));
      if (!asked.get(e.capability)) continue;
    }
    out.push(e);
  }
  return out;
}

export function register(app: Express, deps: AdminSearchDeps): void {
  app.get("/api/admin/search-index", async (req, res) => {
    if (!(await deps.isAdmin(req))) return refuse(res, 401, "admin.signAdminSearchAdmin", "Sign in as an admin to search Admin.");
    // Roles and circles land in the Org Chart, where an admin acts on them. A read that fails leaves them out, never the rest.
    const orgEntries = await Promise.all([deps.roles?.() ?? [], deps.circles?.() ?? []])
      .then(([roles, circles]) => [...circles.map(circleSearchEntry), ...roles.map(roleSearchEntry)])
      .catch(() => [] as AdminSearchEntry[]);
    const entries = await visibleEntries(
      [...SERVED_ACT_ENTRIES, ...deps.dials().map(dialSearchEntry), ...orgEntries],
      (cap) => deps.mayStillSee(req, cap),
      deps.lifecycle,
      deps.storyServed ?? ((path) => storyServed(path, true)),
    );
    res.set("Cache-Control", "private, no-store");
    res.json({ entries });
  });
}
