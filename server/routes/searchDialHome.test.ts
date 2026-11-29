/**
 * Ctrl K opens a dial where it is drawn (the Admin Garden overseer's Greenhouse design, D4, 28 Nov 2026).
 *
 * Game Mechanics lists only the dials no module owns (client/src/components/admin/VariablesTab.tsx), so a dial entry
 * that sent a module's dial there opened the tab at its top with the dial nowhere on it. A module's dial is drawn on
 * its card, `/modules/<id>#setting-<key>`, which focuses it; a core module's card draws no settings, so a dial only
 * core modules own opens on the village's dials, where it is proposed (`dialLink`). Both searches read the registry's
 * address: Find anything through `findEntryOf`, Admin search through `GET /api/admin/search-index`.
 */
import { describe, expect, it } from "vitest";
import { findEntryOf } from "./search";
import { register } from "./adminSearch";
import { actSearchEntry, adminAct } from "../../shared/adminActs";
import { adminSearchHref, type AdminSearchEntry } from "../../shared/adminSearch";
import { VARIABLES } from "../../shared/gameVariables";
import { MODULES_BY_ID, modulesOwning } from "../../shared/modules";
import { dialLink } from "../../shared/comms/memberView";

const findPath = (key: string) => findEntryOf(actSearchEntry(adminAct(`dial.${key}`)!)).path;
const gameMechanics = (key: string) => `/admin?tab=variables&variable=${encodeURIComponent(key)}`;

describe("a dial's entry in Find anything", () => {
  it("opens a module's dial on that module's card, at the dial", () => {
    expect(findPath("comms.retention_months")).toBe("/modules/comms#setting-comms.retention_months");
  });

  it("opens a dial only core modules own where the village proposes it, since no page draws an editor for it", () => {
    expect(findPath("gratitude.pool_per_cycle")).toBe(dialLink("gratitude.pool_per_cycle"));
    expect(findPath("cycle.mode")).toBe(dialLink("cycle.mode"));
  });

  it("keeps Game Mechanics for a dial no module owns, which is the one Game Mechanics draws", () => {
    expect(findPath("ledger.admin_mint_cycle_cap")).toBe(gameMechanics("ledger.admin_mint_cycle_cap"));
  });

  it("never sends any of the registry's dials to a page that does not draw it", () => {
    const wrong: string[] = [];
    for (const v of VARIABLES) {
      const owners = modulesOwning(v.key);
      const card = owners.find((id) => !MODULES_BY_ID[id]?.core);
      const want = owners.length === 0 ? gameMechanics(v.key) : card ? `/modules/${card}#setting-${encodeURIComponent(v.key)}` : dialLink(v.key);
      if (findPath(v.key) !== want) wrong.push(`${v.key}: ${findPath(v.key)}`);
    }
    expect(wrong).toEqual([]);
  });
});

describe("a dial's entry in Admin search", () => {
  async function indexFor(dials: Array<{ key: string; label: string; category?: string }>): Promise<AdminSearchEntry[]> {
    let body: { entries: AdminSearchEntry[] } | undefined;
    const handlers = new Map<string, (req: unknown, res: unknown) => unknown>();
    register({ get: (p: string, h: any) => handlers.set(p, h) } as any, {
      isAdmin: async () => true,
      mayStillSee: async () => true,
      dials: () => dials,
      lifecycle: () => "members",
      storyServed: () => false,
    });
    const res: any = { status: () => res, set: () => res, json: (b: any) => { body = b; return res; } };
    await handlers.get("/api/admin/search-index")!({}, res);
    return body!.entries;
  }
  const garden = (key: string) => `/admin?place=greenhouse&view=dials&variable=${encodeURIComponent(key)}`;

  it("lands a module's dial in the Greenhouse's Dials, open at that dial (QA pass 8, P8-5), never on the member's module page", async () => {
    const entries = await indexFor([
      { key: "comms.retention_months", label: "Keep sent mail", category: "Email and reminders" },
      { key: "ledger.admin_mint_cycle_cap", label: "Issuance cap", category: "Ledger" },
    ]);
    const href = (id: string) => adminSearchHref(entries.find((e) => e.id === id)!);
    expect(href("dial.comms.retention_months")).toBe(garden("comms.retention_months"));
    expect(href("dial.ledger.admin_mint_cycle_cap")).toBe(gameMechanics("ledger.admin_mint_cycle_cap"));
  });

  it("lands a dial only core modules own in the Dials too, never on /governance/how", async () => {
    const entries = await indexFor([
      { key: "gratitude.pool_per_cycle", label: "Gratitude pool" },
      { key: "cycle.mode", label: "Cycle mode" },
    ]);
    expect(entries.filter((e) => e.kind === "dial").map(adminSearchHref)).toEqual([garden("gratitude.pool_per_cycle"), garden("cycle.mode")]);
  });

  it("sends none of the registry's dials to a member page", async () => {
    const entries = (await indexFor(VARIABLES.map((v) => ({ key: v.key, label: v.label })))).filter((e) => e.kind === "dial");
    const away = entries.filter((e) => /^\/(modules|governance)/.test(adminSearchHref(e))).map((e) => `${e.id}: ${adminSearchHref(e)}`);
    expect(away).toEqual([]);
    expect(entries.length).toBe(VARIABLES.length);
  });
});
