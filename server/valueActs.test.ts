/**
 * A VALUE-MOVING ROUTE NEVER HAS AN ACT THE GUIDE MAY PREPARE.
 *
 * shared/valueRoutes.ts names every route whose handler can reach a ledger posting, read off the handlers. The
 * connector's money rule (ALWAYS_A_PERSON, shared/agentAdmin.ts) names CLOSED_NOW, and the registry's class
 * (`actClass`, shared/adminActs.ts) reads that rule, so an act on one of those routes is a person's alone with no
 * change to the registry. This file holds that, and says plainly what it does not hold yet:
 *
 *   - every act whose route CLOSED_NOW names is "person-only";
 *   - the five routes a dated ruling opened (OPENED_BY_RULING) are the only value routes decided apart, and the test
 *     names them exactly, so a sixth fails by name;
 *   - an act on a route in AWAITING_INSTRUCTION_CHECK that computes "prepare" is printed and counted, never changed:
 *     those wait for the recorded-instruction design;
 *   - no act calls a value route that none of the three lists holds.
 *
 * The registry describes and is never a gate: nothing here changes what an agent or the guide may do.
 *
 * Reads files and needs no database.
 */
import { describe, expect, it } from "vitest";
import { ADMIN_ACTS, PERSON_ONLY_LISTS, actClass, type PersonOnlyLists } from "../shared/adminActs";
import { AWAITING_INSTRUCTION_CHECK, CLOSED_NOW, OPENED_BY_RULING, valueRoutesFound } from "../shared/valueRoutes";

const keyOf = (a: (typeof ADMIN_ACTS)[number]) => (a.route ? `${a.route.method} ${a.route.path}` : "");

/** The acts on a route in `routes` that the class makes one the guide may prepare, by id. */
function preparedOn(routes: readonly string[], lists: PersonOnlyLists = PERSON_ONLY_LISTS): string[] {
  const named = new Set(routes);
  return ADMIN_ACTS.filter((a) => named.has(keyOf(a)) && actClass(a, lists) === "prepare").map((a) => a.id).sort();
}

describe("a value-moving route never has an act the guide may prepare", () => {
  it("a value-moving route never has an act the guide may prepare", () => {
    const onClosed = ADMIN_ACTS.filter((a) => (CLOSED_NOW as readonly string[]).includes(keyOf(a)));
    // A floor, so a list that names no act cannot pass: the six admin routes CLOSED_NOW names each have an act.
    expect(onClosed.length).toBeGreaterThanOrEqual(6);
    expect(preparedOn(CLOSED_NOW)).toEqual([]);
  });

  it("the routes a ruling opened are the only ones decided apart, named exactly", () => {
    expect(OPENED_BY_RULING.map((o) => o.route).sort()).toEqual([
      "DELETE /api/admin/events/:id",
      "POST /api/admin/seasons/roll",
      "POST /api/org/role-edit/:id",
      "PUT /api/admin/circles/:id",
      "PUT /api/admin/events/:id",
    ]);
  });

  it("no act calls a value route that none of the three lists holds", () => {
    const held = new Set([...CLOSED_NOW, ...AWAITING_INSTRUCTION_CHECK, ...OPENED_BY_RULING.map((o) => o.route)]);
    const found = new Set(valueRoutesFound());
    expect(found.size).toBeGreaterThan(20);
    const loose = ADMIN_ACTS.filter((a) => found.has(keyOf(a)) && !held.has(keyOf(a))).map((a) => `${a.id}: ${keyOf(a)}`);
    expect(loose, loose.join("\n")).toEqual([]);
  });

  it("prints every act on a route awaiting the instruction check that computes prepare, and changes nothing", () => {
    const waiting = preparedOn(AWAITING_INSTRUCTION_CHECK);
    console.log(`\nActs on a value route awaiting the recorded-instruction check that compute "prepare" (${waiting.length}):\n  ${waiting.join("\n  ") || "none"}\n`);
    // Every one of them is on that list by name, so none slipped past the money rule unseen.
    for (const id of waiting) expect(AWAITING_INSTRUCTION_CHECK as readonly string[], id).toContain(keyOf(ADMIN_ACTS.find((a) => a.id === id)!));
  });

  it("CONTROL: with one route taken out of the money rule's reach, the named check fails for that act", () => {
    const dropped = "POST /api/admin/library/adjust";
    // The lists as the platform holds them, with the connector's rules blind to that one route.
    const blind: PersonOnlyLists = {
      ...PERSON_ONLY_LISTS,
      always: PERSON_ONLY_LISTS.always.map((r) => ({ ...r, test: (m: string, p: string) => (`${m} ${p}` === dropped.replace(/:[A-Za-z]+/g, "x") ? false : r.test(m, p)) })),
    };
    expect(preparedOn(CLOSED_NOW)).toEqual([]);
    expect(preparedOn(CLOSED_NOW, blind)).toEqual(["greenhouse.library.adjust-credits"]);
  });
});
