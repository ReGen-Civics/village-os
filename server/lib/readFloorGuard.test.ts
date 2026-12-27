/**
 * THE READ FLOOR KEEPS WHAT A HANDLER READS (shared/agentAdmin.ts `READ_FLOOR`; the pattern is the admin live view's,
 * server/lib/liveViewAdmin.test.ts).
 *
 * The floor decides by a path's words, and a path's words are chosen by whoever names the route. So this reads every
 * admin GET handler the server registers for what it CALLS, kind by kind, and fails when a handler that reads one of
 * the kept kinds sits under a path the floor does not keep and nobody has waived it with a written reason. It also
 * holds the floor to the applicant doors' own list, so a door added there is kept on the day it lands.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { READ_FLOOR, READ_FLOOR_MONEY_AREAS, readFloor } from "../../shared/agentAdmin";
import { fullAccessDecision, fullAccessFloor } from "../../shared/agentFullAccess";
import { APPLICANT_DOOR_PREFIXES } from "./applicantDoorGuard";
import { READ_WITHOUT_APPROVAL } from "../routes/reviewInbox";

const SERVER = path.join(__dirname, "..");
const SELF = "u-ops";

function serverFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" ? [] : serverFiles(p);
    return e.name.endsWith(".ts") && !e.name.includes(".test.") ? [p] : [];
  });
}

/** Comments out, so a word in a comment is not a call. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

/** Every admin GET handler with its body, up to the next registration in the same file. */
function adminGetHandlers(): Array<{ path: string; body: string }> {
  const out: Array<{ path: string; body: string }> = [];
  for (const f of serverFiles(SERVER)) {
    const src = code(fs.readFileSync(f, "utf8"));
    const starts = [...src.matchAll(/app\.(get|post|put|patch|delete|use|all)\(/g)].map((m) => m.index ?? 0);
    for (const m of src.matchAll(/app\.get\(\s*\[?\s*[`"]([^`"]+)[`"]/g)) {
      if (!m[1]!.startsWith("/api/admin/")) continue;
      const at = m.index ?? 0;
      const next = starts.find((x) => x > at) ?? src.length;
      out.push({ path: m[1]!, body: src.slice(at, next) });
    }
  }
  return out;
}

/** A route pattern as a request names it: each `:param` a plain id that reads as nothing. */
const concrete = (pattern: string) => pattern.replace(/:[A-Za-z][A-Za-z0-9]*/g, "x1");

/** What a handler calls when it reads one of the kinds the floor keeps for a person, by the floor's own category. */
const KIND_READS: Record<string, RegExp> = {
  messages: /FROM message_reports|listMessages\(|messageDetail\(/,
  audit: /recentEvents\([^\n;]*"admin"/,
  secrets: /listAccess\(/,
  money: /balanceOf\(|_purchases\b|library_loans|checkLedgerInvariants\(|budgetTreasuries\(|listBudgets\(|listOrgAccountViews\(|orgAccountView\(|moneyIn|offersOfCampaign\(|stewardView\(|deliveriesOfCampaign\(/,
  people: /entriesFor\(|allExits\(|waitingRequests\(|listWaitlist\(|FROM forum_reports/,
};

/** A handler one of the patterns matches that does not answer with that kind, each with the reason in words. */
const WAIVED: Readonly<Record<string, string>> = {
  "/api/admin/client-crashes": "only the lines of one kind, a page that crashed in a browser: the route it crashed on and the error's text",
  "/api/admin/roles/waitlist-letters": "only the lines that say a waitlist letter went out, with how many it reached; the waiting list itself is a different read, and it is kept",
  "/api/admin/crowdpool/status": "each campaign's link to the hub: when it last synced and its last error; the money-in wiring that follows it in the same file is not this read",
};

describe("the read floor, held to what the handlers read", () => {
  const handlers = adminGetHandlers();
  const kept = (pattern: string) => readFloor(concrete(pattern)) ?? fullAccessFloor("GET", concrete(pattern), SELF);

  it("reads a real set of handlers, and each kind's pattern finds some", () => {
    expect(handlers.length).toBeGreaterThan(150);
    for (const [kind, re] of Object.entries(KIND_READS)) expect(handlers.some((h) => re.test(h.body)), kind).toBe(true);
    for (const kind of Object.keys(KIND_READS)) expect(READ_FLOOR.some((r) => r.key === kind), kind).toBe(true);
  });

  for (const [kind, re] of Object.entries(KIND_READS)) {
    it(`keeps every admin read whose handler reads ${kind}, or waives it with a reason`, () => {
      const unkept = handlers.filter((h) => re.test(h.body) && !kept(h.path) && !(h.path in WAIVED)).map((h) => h.path);
      expect(unkept).toEqual([]);
    });
  }

  it("refuses each of those reads to the full-access role's agent, with reads open and with reads closed", () => {
    let refused = 0;
    for (const h of handlers) {
      if (h.path in WAIVED || !Object.values(KIND_READS).some((re) => re.test(h.body))) continue;
      for (const readsOpen of [false, true]) {
        expect(fullAccessDecision("GET", concrete(h.path), { paths: [] }, SELF, { fullAccess: true, readsOpen }), `${h.path} reads ${readsOpen ? "open" : "closed"}`).toMatchObject({ ok: false });
      }
      refused++;
    }
    expect(refused).toBeGreaterThan(20);
  });

  it("waives only paths the server still registers, none the floor keeps anyway, and each with a reason in words", () => {
    const paths = new Set(handlers.map((h) => h.path));
    for (const [p, why] of Object.entries(WAIVED)) {
      expect([p, paths.has(p)]).toEqual([p, true]);
      expect([p, kept(p) === null]).toEqual([p, true]);
      expect([p, why.trim().length > 20]).toEqual([p, true]);
    }
  });

  it("keeps every applicant door until the Anchor's approval of AI agents, apart from the forms queue ruled readable", () => {
    const doors = Array.from(new Set(Object.values(APPLICANT_DOOR_PREFIXES).flat()));
    expect(doors.length).toBeGreaterThan(8);
    for (const door of doors) {
      if (READ_WITHOUT_APPROVAL.includes(door)) continue;
      for (const p of [door, `${door}/x1`]) expect([p, kept(p) !== null]).toEqual([p, true]);
    }
    for (const door of READ_WITHOUT_APPROVAL) expect([door, readFloor(door)]).toEqual([door, null]);
  });

  it("names only admin areas the server serves as money areas", () => {
    for (const area of READ_FLOOR_MONEY_AREAS) expect([area, handlers.some((h) => h.path === `/api/admin/${area}` || h.path.startsWith(`/api/admin/${area}/`))]).toEqual([area, true]);
  });
});
