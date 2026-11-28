/**
 * THE THREE SHELVES (shelves.ts) match the code's own lists, once each, and say what the connector does TODAY.
 */
import { describe, expect, it } from "vitest";
import { ALWAYS_A_PERSON, DEFAULT_AGENT_ADMIN_PATHS } from "@shared/agentAdmin";
import { AWAITING_INSTRUCTION_CHECK, CLOSED_NOW, OPENED_BY_RULING } from "@shared/valueRoutes";
import { fullAccessDecision } from "@shared/agentFullAccess";
import { buildShelves, refusedOnOpenShelf, routeToday } from "./shelves";

const shelves = buildShelves(DEFAULT_AGENT_ADMIN_PATHS, { leadApprovedWrites: true });

describe("the shelves", () => {
  it("carry every rule and every listed route once, on its own shelf", () => {
    expect(shelves.personAlone.rules.map((r) => r.key)).toEqual(ALWAYS_A_PERSON.map((r) => r.key));
    expect(shelves.personAlone.closedNow.map((r) => r.route)).toEqual([...CLOSED_NOW]);
    const middle = shelves.openMarked.flatMap((g) => g.routes.map((r) => r.route));
    expect(middle.slice().sort()).toEqual([...AWAITING_INSTRUCTION_CHECK].sort());
    expect(new Set(middle).size).toBe(middle.length);
    expect(shelves.byRuling.map((r) => r.route)).toEqual(OPENED_BY_RULING.map((o) => o.route));
  });

  it("refuse every closed route to every agent today", () => {
    for (const r of shelves.personAlone.closedNow) {
      expect(r.listed, r.route).toBe("refused");
      const [m, p] = r.route.split(" ");
      expect(fullAccessDecision(m, p.replace(/:[A-Za-z0-9]+/g, "x"), DEFAULT_AGENT_ADMIN_PATHS, null, { fullAccess: true }).ok, r.route).toBe(false);
    }
  });

  it("read today from the connector's own decision, never from the shelf's name", () => {
    // A route the agents' list opens is open to a listed agent.
    expect(routeToday("PUT /api/admin/member-tasks/access/:userId", DEFAULT_AGENT_ADMIN_PATHS, { leadApprovedWrites: true }).listed).toBe("open");
    // A middle-shelf route the path pattern names is refused today, whatever the shelf is called.
    expect(routeToday("POST /api/admin/tokens/:slug/mint", DEFAULT_AGENT_ADMIN_PATHS, { leadApprovedWrites: true }).listed).toBe("refused");
    const d = refusedOnOpenShelf(shelves);
    expect(d.total).toBe(AWAITING_INSTRUCTION_CHECK.length);
    expect(d.listed).toBeGreaterThan(0);
  });
});
