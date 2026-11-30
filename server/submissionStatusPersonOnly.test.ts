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
 * This file holds the connector's half. The route's half runs through the built server, with an agent account, a
 * connector write and a person's press, in server/canvasRevisit.routes.e2e.test.ts ("answering a form is a person's act").
 */
import { describe, expect, it } from "vitest";
import { adminRequestDecision, alwaysAPerson, type AgentAdminPathsDoc } from "../shared/agentAdmin";
import { fullAccessDecision } from "../shared/agentFullAccess";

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
