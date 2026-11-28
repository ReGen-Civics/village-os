/**
 * AN ACT IS OFFERED ONLY WHERE ITS PAGE IS. Admin search and Find anything hand an admin the registry of acts
 * (shared/adminActs.ts) beside the pages Find anything offers (shared/findPages.ts). An act that lands on a page beside
 * Admin opens that page, so offering the act where the page is not served (its module off, its story page off, or a
 * power the page asks for missing) sends the admin to the not-found page or past the page's own door.
 *
 * One test holds the whole class: for every act on a page, in every state of that page's switches, the act is not
 * offered unless FIND_PAGES would offer the page to the same reader. The act's switch is read off the page's entry
 * (`pageOfPath`), never typed on the act, so the two cannot drift.
 *
 * Reads files and needs no database.
 */
import { describe, expect, it } from "vitest";
import { ADMIN_ACT_ENTRIES, actModule, adminAct, pageOfPath } from "../shared/adminActs";
import type { AdminSearchEntry } from "../shared/adminSearch";
import type { Capability } from "../shared/capabilities";
import { audienceAdmits, lifecycleAdmits, type FindPage, type FindReader } from "../shared/findPages";
import { visibleEntries } from "./routes/adminSearch";

const ADMIN: FindReader = { signedIn: true, member: true, admin: true };

/** An act on a page beside Admin: it names a path and no tab. */
const onAPage = ADMIN_ACT_ENTRIES.filter((e) => e.path && !e.tab);

/** Whether Find anything's page loop (server/routes/search.ts, `buildFindIndex`) offers this page to an admin. */
async function pageOffered(p: FindPage, lifecycle: (id: string) => string, served: (path: string) => boolean, may: (cap: Capability) => Promise<boolean>): Promise<boolean> {
  if (!audienceAdmits(p.audience, ADMIN)) return false;
  if (p.module && !lifecycleAdmits(lifecycle(p.module), ADMIN)) return false;
  if (p.unlessModule && lifecycleAdmits(lifecycle(p.unlessModule), ADMIN)) return false;
  if (p.brochure && !served(p.brochure)) return false;
  if (p.anyOf) {
    let open = false;
    for (const cap of p.anyOf) if ((open = await may(cap))) break;
    if (!open) return false;
  }
  return true;
}

/** Every state of one page's switches an admin can meet: each module it names off or public, its story page served or not, its powers held or not. */
function worlds(p: FindPage, e: AdminSearchEntry) {
  const modules = [p.module, p.unlessModule, e.module, ...(e.modulesAny ?? [])].filter((m): m is string => !!m);
  const out: Array<{ lifecycle: (id: string) => string; served: (path: string) => boolean; may: (cap: Capability) => Promise<boolean>; says: string }> = [];
  for (let mask = 0; mask < 1 << modules.length; mask++) {
    const off = new Set(modules.filter((_, i) => mask & (1 << i)));
    for (const storyOn of [true, false]) {
      for (const holds of ["all", "the act's own key", "none"] as const) {
        out.push({
          lifecycle: (id) => (off.has(id) ? "off" : "public"),
          served: () => storyOn,
          may: async (cap) => holds === "all" || (holds === "the act's own key" && cap === e.capability),
          says: `modules off: ${[...off].join(", ") || "none"}; story pages ${storyOn ? "on" : "off"}; powers held: ${holds}`,
        });
      }
    }
  }
  return out;
}

describe("an act is offered only where Find anything would offer its page", () => {
  it("reads acts on pages at all (a floor, so an empty list cannot pass)", () => {
    expect(onAPage.length).toBeGreaterThan(100);
  });

  it("no act is offered whose page FIND_PAGES would not offer to the same reader", async () => {
    const leaks: string[] = [];
    for (const e of onAPage) {
      const page = pageOfPath(e.path);
      if (!page) continue;
      for (const w of worlds(page, e)) {
        const act = (await visibleEntries([e], w.may, w.lifecycle, w.served)).length > 0;
        if (act && !(await pageOffered(page, w.lifecycle, w.served, w.may))) leaks.push(`${e.id} (${e.path}, page ${page.path}): ${w.says}`);
      }
    }
    expect(leaks, leaks.join("\n")).toEqual([]);
  });

  it("the three steward pages follow their page's own module, read off FIND_PAGES", () => {
    const entry = (id: string) => ADMIN_ACT_ENTRIES.find((e) => e.id === id)!;
    expect(entry("page.network").module).toBe(pageOfPath("/network")!.module);
    expect(entry("page.network").module).toBe("network");
    expect(entry("page.changes").module).toBe("governance");
    expect(entry("page.decisions").module).toBe("governance");
    // The act keeps its own words and address: only the switch is added.
    expect(entry("page.decisions").path).toBe("/decisions");
    expect(actModule(adminAct("hall.ballots.veto")!)).toBe("governance");
  });

  it("the pages with no entry in FIND_PAGES are exactly the ones read by hand, each from the router", () => {
    // Each was read in client/src/App.tsx, 28 Nov 2026: none of these routes sits behind a module or a story page.
    //   /admin/...       an Admin page (lines 487-496), held by the admin door of every route it calls
    //   /setup-game      line 383, the founder's setup game
    //   /claim           line 388, claiming a village that has no founder yet
    // /review is not here: line 451 redirects it to /governance/work, which FIND_PAGES names.
    const none = Array.from(new Set(onAPage.filter((e) => !pageOfPath(e.path)).map((e) => e.path!.replace(/[?#].*$/, "")))).sort();
    expect(none).toEqual(["/admin/mint", "/admin/proposals", "/admin/review", "/admin/role-progress", "/claim", "/setup-game"]);
    expect(pageOfPath("/review")!.path).toBe("/governance/work");
  });
});
