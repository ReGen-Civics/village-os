/**
 * The Store's "Find a person" offers people, never an agent account (applications drive, 30 Nov 2026). The roster
 * (`GET /api/treasury/mint-options`) still names the agent, so the record can say who a line is about and who may
 * receive a mint is unchanged.
 */
import { describe, expect, it } from "vitest";
import { peopleToFind } from "./RecordView";

describe("peopleToFind", () => {
  it("leaves out an account the roster marks as an agent's, and keeps everyone else in order", () => {
    const roster = { members: [{ id: "u1", name: "Ana" }, { id: "u2", name: "Ledger Bot", agent: true }, { id: "u3", name: "Ben", agent: false }] };
    expect(peopleToFind(roster).map((m) => m.id)).toEqual(["u1", "u3"]);
  });

  it("is empty for a roster that did not load", () => {
    expect(peopleToFind(null)).toEqual([]);
    expect(peopleToFind({})).toEqual([]);
  });
});
