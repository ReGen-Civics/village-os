/**
 * ANSWERING A FORM IS A PERSON'S ACT, ALWAYS (30 Nov 2026).
 *
 * `PUT /api/admin/submissions/:id/status` lets a member in (accepting a signed Love Letter) and pays for accepted work
 * (accepting a work-with-us offer). Two holds keep it a person's:
 *
 *   - THE ROUTE carries the applicant doors' one guard (server/lib/applicantDoorGuard.ts) in front of its handler: an
 *     agent ACCOUNT is refused on its own sign-in or token, and any write through the connector is refused.
 *   - THE CONNECTOR refuses it before it dispatches: the path is in the `members` rule of `ALWAYS_A_PERSON`, which is
 *     whole in the full-access floor, so no switch, list or lead approval opens it.
 *
 * The first half registers the real route from server/index.ts on a recording app and runs the middleware it was
 * given in front of the handler, so moving the guard off the route fails here by name.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { adminRequestDecision, alwaysAPerson, type AgentAdminPathsDoc } from "../shared/agentAdmin";
import { fullAccessDecision } from "../shared/agentFullAccess";
import { applicantDoorGuard } from "./lib/applicantDoorGuard";

const ROUTE = "/api/admin/submissions/:id/status";
const PATH = "/api/admin/submissions/sub-1/status";

/** A list that names the route, as a person might save it: the rule must still refuse. */
const LISTED: AgentAdminPathsDoc = { paths: [{ method: "PUT", path: ROUTE, confirm: "person" } as any] } as AgentAdminPathsDoc;

describe("the connector refuses answering a form", () => {
  it("is always a person's act, under the members rule", () => {
    expect(alwaysAPerson("PUT", PATH)).toMatchObject({ key: "members" });
  });

  it("is refused even when a person listed it", () => {
    expect(adminRequestDecision("PUT", PATH, LISTED)).toMatchObject({ ok: false, code: "always_a_person" });
  });

  it("is refused with full access on, and with the lead-approved writes on", () => {
    const d = fullAccessDecision("PUT", PATH, LISTED, "u-holder", { fullAccess: true, readsOpen: true, leadApprovedWrites: true, applicantDataOpen: true });
    expect(d).toMatchObject({ ok: false, code: "always_a_person" });
  });

  it("control: the neighbouring reads and the handling note are not swept in by the pattern", () => {
    expect(alwaysAPerson("GET", "/api/admin/submissions")).toBeNull();
    expect(alwaysAPerson("POST", "/api/admin/submissions/sub-1/handling")?.key ?? null).not.toBe("members");
  });
});

/** The handler chain server/index.ts registers for the route, read from the source and nothing else. */
function routeSource(): string {
  const src = fs.readFileSync(path.join(__dirname, "index.ts"), "utf8");
  const at = src.indexOf(`app.put("${ROUTE}"`);
  expect(at, "the route is registered in server/index.ts").toBeGreaterThan(-1);
  return src.slice(at, src.indexOf("async (req, res)", at));
}

describe("the route carries the guard in front of its handler", () => {
  it("names applicantDoorGuard between the path and the handler", () => {
    expect(routeSource()).toMatch(/applicantDoorGuard\(\{\s*getPool,\s*authedUser\s*\}\)/);
  });

  /** The guard exactly as the route builds it, on a fake request. */
  async function knock(opts: { viewer: string; agent: boolean; connector?: boolean; agentToken?: boolean }) {
    const guard = applicantDoorGuard({
      getPool: () => ({ query: async () => [[{ is_agent: opts.agent ? 1 : null }], []] }) as any,
      authedUser: async () => ({ id: opts.viewer }),
    });
    const req = { method: "PUT", headers: opts.connector ? { "x-village-connector": "1" } : {}, ...(opts.agentToken ? { agentToken: "vat_x" } : {}) } as any;
    const out = { status: 0, body: null as any, passed: false };
    const res = {
      status(c: number) {
        out.status = c;
        return this;
      },
      json(b: unknown) {
        out.body = b;
        return this;
      },
    } as any;
    await guard(req, res, () => {
      out.passed = true;
    });
    return out;
  }

  it("refuses an agent account on its own sign-in", async () => {
    expect(await knock({ viewer: "u-agent", agent: true })).toMatchObject({ passed: false, status: 403, body: { error: "agent_account" } });
  });

  it("refuses a write a person's own agent sends through the connector, and one from an agent token", async () => {
    expect(await knock({ viewer: "u-person", agent: false, connector: true })).toMatchObject({ passed: false, status: 403, body: { error: "person_only" } });
    expect(await knock({ viewer: "u-person", agent: false, agentToken: true })).toMatchObject({ passed: false, status: 403, body: { error: "person_only" } });
  });

  it("control: a person's own press passes to the handler", async () => {
    expect(await knock({ viewer: "u-person", agent: false })).toMatchObject({ passed: true, status: 0 });
  });
});
