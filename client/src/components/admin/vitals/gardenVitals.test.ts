/**
 * THE GARDEN'S VITALS DECLARATION, held against the garden as it is (shared/gardenVitals.ts):
 *   - every vital is a door to a view its building declares;
 *   - its answers are its building's own: the Tower's connection state, the Nest's read limit, the Gate board's total;
 *   - an applicant number has two homes, named (Rye, 29 Nov 2026: the Gate's board, then the Sun Watchtower), and no
 *     other client file names an applicant vital or a home.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { hasView } from "@/components/admin/gardenMount/placeKit";
import { connectionState } from "@/components/admin/tower/towerState";
import { APPLICANT_COUNT_HOME, boardOf } from "@/components/admin/gate/boardModel";
import { comingInOf, type DeskApplication, type DeskMember } from "@/components/admin/gate/comingInModel";
import {
  AGENT_ACTS_READ_LIMIT,
  APPLICANT_TOTAL_HOMES,
  GARDEN_VITALS,
  SERVER_VITAL_IDS,
  VITAL_IDS,
  VITAL_OF,
  applicantsOf,
  mailKindOf,
  vitalsFor,
} from "@shared/gardenVitals";
import { heldFrom, readVitalsBody } from "./useGardenVitals";

describe("the vitals declaration", () => {
  it("declares each id once, in the declared order", () => {
    expect(GARDEN_VITALS.map((v) => v.id)).toEqual([...VITAL_IDS]);
    for (const id of VITAL_IDS) expect(VITAL_OF[id].id).toBe(id);
  });

  it("makes every vital a door to a view its building declares", () => {
    for (const v of GARDEN_VITALS) expect(hasView(v.door.place, v.door.view), `${v.id} opens ${v.door.place}/${v.door.view}`).toBe(true);
  });

  it("reads every vital the one read answers from at least one route, and says who may see each", () => {
    for (const v of GARDEN_VITALS) {
      expect(v.sees.length, v.id).toBeGreaterThan(0);
      if (v.answeredBy === "server") expect(v.reads.length, v.id).toBeGreaterThan(0);
      else expect(v.reads, v.id).toEqual([]);
    }
    // Only the Spring's verdict, a state its building works out from nine reads, is answered by its building.
    expect(GARDEN_VITALS.filter((v) => v.answeredBy === "building").map((v) => v.id)).toEqual(["spring.health"]);
    expect(SERVER_VITAL_IDS).not.toContain("spring.health");
  });

  it("reads the agent record as far back as the Nest does (nest/watchtowerLimit.test.ts holds the Nest's side)", () => {
    expect(AGENT_ACTS_READ_LIMIT).toBe(500);
    expect(VITAL_OF["nest.agents"].reads).toEqual(["agentActs"]);
  });

  it("says mail in the Tower's own states, in the Tower's order", () => {
    const base = { lifecycle: "members", checklist: [] as Array<{ key: string; required: boolean; done: boolean; label: string }>, settings: { paused: false }, sender: { line: "V <v@example.org>" }, key: { configured: true }, testEmail: null as null | { status: string; delivered: boolean; toEmail: string; createdAt: string } };
    const cases = [
      base,
      { ...base, checklist: [{ key: "sender", required: true, done: false, label: "Sender" }] },
      { ...base, testEmail: { status: "bounced", delivered: false, toEmail: "t@example.org", createdAt: "2026-11-20" } },
      { ...base, settings: { paused: true } },
      { ...base, lifecycle: "preview" },
      { ...base, lifecycle: "off" },
      { ...base, lifecycle: "public" },
    ];
    for (const s of cases) expect(mailKindOf(s as never), JSON.stringify(s)).toBe(connectionState(s as never, "").kind);
  });

  it("counts applicants exactly as the Gate's board totals them", () => {
    const desk = [
      { id: "op1", stage: { key: "review", who: "", next: "" }, name: "Ana", roles: [{ roleId: "r1", name: "Cook" }, { roleId: "r2", name: "Host" }], confirmedAt: "2026-11-20" },
      { id: "op2", stage: { key: "received", who: "", next: "" }, name: "Bo", roles: [], confirmedAt: "2026-11-21" },
      { id: "op3", stage: null, name: "Cy", roles: [], confirmedAt: "2026-11-22" },
    ] as DeskApplication[];
    const members = [
      { id: "sa-1", status: "voting", candidate: { name: "Dee" }, seats: [{ id: "r1", name: "Cook" }], createdAt: "2026-11-19" },
      { id: "sa-2", status: "withdrawn", candidate: { name: "Eli" }, seats: [], createdAt: "2026-11-19" },
      { id: "sa-3", status: "awaiting-holder", candidate: { name: "Fay" }, seats: [], createdAt: "2026-11-23" },
    ] as DeskMember[];
    const board = boardOf(comingInOf(desk, new Set(), members));
    expect(applicantsOf({ proposals: desk }, { applications: members })).toEqual({ count: board.total, atLeast: false });
    expect(board.total).toBe(4);
  });
});

describe("an applicant number has two homes, and only two", () => {
  it("names the Gate's board first and the Sun Watchtower second", () => {
    expect(APPLICANT_TOTAL_HOMES).toEqual([APPLICANT_COUNT_HOME, "watchtower.vitals"]);
  });

  it("hands an applicant vital to the two homes and to no building's own page", () => {
    const applicant = GARDEN_VITALS.filter((v) => v.applicant).map((v) => v.id);
    expect(applicant.length).toBeGreaterThan(0);
    for (const home of APPLICANT_TOTAL_HOMES) for (const id of applicant) expect(vitalsFor(home)).toContain(id);
    for (const id of applicant) expect(vitalsFor("building")).not.toContain(id);
    expect(vitalsFor("building")).toContain("store.purse");
  });

  it("no client file but the Watchtower's names an applicant vital or an applicant home", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const src = path.resolve(here, "..", "..", "..");
    const applicant = GARDEN_VITALS.filter((v) => v.applicant).map((v) => v.id);
    const names = [...applicant, ...APPLICANT_TOTAL_HOMES.filter((h) => h !== APPLICANT_COUNT_HOME), "APPLICANT_TOTAL_HOMES"];
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          const text = fs.readFileSync(p, "utf8");
          const named = names.some((n) => (n.includes(".") ? text.includes(`"${n}"`) || text.includes(`'${n}'`) : new RegExp(`\\b${n}\\b`).test(text)));
          if (named) found.push(path.relative(src, p).replace(/\\/g, "/"));
        }
      }
    };
    walk(src);
    expect(found.filter((f) => !f.startsWith("components/admin/watchtower/"))).toEqual([]);
  });
});

describe("the vitals read on the page", () => {
  it("says a failed read as not known for every vital it carried, and a refused one as closed", () => {
    expect(heldFrom(["store.purse", "ceiba.road"], { phase: "failed" })).toEqual({ "store.purse": { state: "unknown", at: null }, "ceiba.road": { state: "unknown", at: null } });
    expect(heldFrom(["store.purse"], { phase: "refused" })).toEqual({ "store.purse": { state: "refused", at: null } });
  });

  it("says a vital the server did not answer as not known, never zero, with when it was read", () => {
    const at = "2026-11-30T12:00:00.000Z";
    const held = heldFrom(["store.purse", "ceiba.road"], { phase: "ready", data: { at, vitals: { "ceiba.road": { state: "known", fact: { walked: 2, total: 14, blocking: null, carried: false } } } } });
    expect(held["ceiba.road"]).toEqual({ state: "known", fact: { walked: 2, total: 14, blocking: null, carried: false }, at });
    expect(held["store.purse"]).toEqual({ state: "unknown", at });
  });

  it("refuses a body that is not the one read's", () => {
    expect(readVitalsBody({})).toBeNull();
    expect(readVitalsBody({ at: "x", vitals: {} })).toEqual({ at: "x", vitals: {} });
  });
});
