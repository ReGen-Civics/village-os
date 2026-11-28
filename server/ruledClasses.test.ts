/**
 * NO ACT THAT TOUCHES A VOTE, A PLACE IN A ROLE, AN ADMISSION OR A SIGNATURE IS ONE THE GUIDE MAY PREPARE, unless a
 * ruling says it may or it is named below as waiting for one.
 *
 * The four classes are defined by WHAT THE ROUTE DOES, read off the method and the path, never by an act's id, so a
 * new act on such a route is caught the day it arrives:
 *
 *   votes        closing, withdrawing or answering a ballot, a veto, an objection, the steward slate; a forum
 *                decision; the quorum failsafe; carrying a mechanics change to its vote and applying it; putting
 *                anything to the village or to a vote; the funding pots and rounds the village votes in
 *   seats        a seating, a role's holders, a claim to a seat, unseating, a role's card (PUT /api/admin/roles/:id),
 *                role renewals, carrying a person to a role on a new chart
 *   admissions   answering a person at the door, a request to join, an invitation, a vouch
 *   signatures   a signature or a co-signature
 *
 * An act in a class may compute "prepare" only when it is named in a ruled list: OPENED_BY_RULING (shared/valueRoutes.ts)
 * by its route, or the registry's own (shared/adminActs/ruled.ts, which makes it a person's alone in any case), or the
 * list EXISTING_PREPARE below: acts that shipped on main before this import, left as they are, awaiting Rye's word in the
 * coordinator's session.
 *
 * Reads files and needs no database.
 */
import { describe, expect, it } from "vitest";
import { ADMIN_ACTS, PERSON_ONLY_LISTS, actClass, actReason, type PersonOnlyLists } from "../shared/adminActs";
import { ARRIVES_PERSON_ONLY, RULED_PERSON_ONLY, ruledReason } from "../shared/adminActs/ruled";
import { OPENED_BY_RULING } from "../shared/valueRoutes";

type ActClassName = "vote" | "seat" | "admission" | "signature";

const WRITE = "(?:POST|PUT|PATCH|DELETE) ";

/** The four classes, by what the route does. */
export const CLASSES: ReadonlyArray<[ActClassName, RegExp]> = [
  [
    "vote",
    new RegExp(
      `^${WRITE}(?:/api/governance/(?:ballots|vetoes|objections|quorum-fallback)/|/api/forum/threads/:id/decide$|/api/admin/mechanics/proposals/:id/apply$|/api/game/mechanics/proposals/:id/(?:passed|to-hypha)$|/api/funding-rounds/(?:pots|rounds)(?:/|$)|.*/(?:put-to-village|to-the-village|send-to-vote)$)`,
    ),
  ],
  ["seat", new RegExp(`^${WRITE}(?:.*/(?:seatings?|seats?|unseat|seat-claims)(?:/|$)|.*/roles/:id/holders$|/api/admin/roles/:id$|.*/role-renewals(?:/|$)|.*/carry/move$)`)],
  ["admission", new RegExp(`^${WRITE}.*(?:/door-requests/:id/(?:accept|decline)|/join-requests/|/invitations?(?:/|$)|(?<!time-poll)/invite$|/not-invited$|/vouch$|/super-vouch$)`)],
  ["signature", new RegExp(`^${WRITE}.*/(?:sign|cosign|co-sign)$`)],
];

/**
 * Acts that shipped on main before the route-homes import, sit in one of the four classes and compute "prepare" today.
 * Left as they are, awaiting Rye's word in the coordinator's session (28 Nov 2026). Read by running this file's classes
 * over the acts whose ids main's shared/adminActs/frozenIds.ts already held. None is an admission.
 */
export const EXISTING_PREPARE: readonly string[] = [
  // signature: POST /api/admin/planting-requests/:id/cosign. "Prepare" would fill the second signature a production
  // key waits for: the guide presses nothing, and a second admin signed in as themselves presses Co-sign.
  "hall.keys.cosign",
];

const keyOf = (a: (typeof ADMIN_ACTS)[number]) => (a.route ? `${a.route.method} ${a.route.path}` : "");
const classOf = (key: string): ActClassName | null => CLASSES.find(([, re]) => re.test(key))?.[0] ?? null;
const opened = new Set(OPENED_BY_RULING.map((o) => o.route));

/** Every act in a class that computes "prepare" and no ruled list names, as `class id route`. */
function unruled(lists: PersonOnlyLists = PERSON_ONLY_LISTS, existing: readonly string[] = EXISTING_PREPARE): string[] {
  return ADMIN_ACTS.filter((a) => {
    const cls = classOf(keyOf(a));
    return cls && actClass(a, lists) === "prepare" && !opened.has(keyOf(a)) && !existing.includes(a.id);
  }).map((a) => `${classOf(keyOf(a))} ${a.id} ${keyOf(a)}`);
}

describe("a vote, a place in a role, an admission or a signature is never one the guide may prepare unruled", () => {
  it("the classes catch the acts they are about (a floor, so an empty match cannot pass)", () => {
    const by = (c: ActClassName) => ADMIN_ACTS.filter((a) => classOf(keyOf(a)) === c).length;
    expect(by("vote")).toBeGreaterThanOrEqual(15);
    expect(by("seat")).toBeGreaterThanOrEqual(8);
    expect(by("admission")).toBeGreaterThanOrEqual(8);
    expect(by("signature")).toBeGreaterThanOrEqual(2);
    // The time poll's invite asks members to answer a poll, which lets nobody in.
    expect(classOf("POST /api/events/:id/time-poll/invite")).toBeNull();
  });

  it("no act in the four classes computes prepare unless a ruled list names it", () => {
    const loose = unruled();
    expect(loose, loose.join("\n")).toEqual([]);
  });

  it("every act the registry rules on is in one of the classes, and comes out a person's alone by that ruling", () => {
    for (const id of [...ARRIVES_PERSON_ONLY, ...Object.keys(RULED_PERSON_ONLY)]) {
      const a = ADMIN_ACTS.find((x) => x.id === id);
      expect(a, id).toBeTruthy();
      expect(classOf(keyOf(a!)), id).not.toBeNull();
      expect(actClass(a!), id).toBe("person-only");
      expect(actReason(a!)?.list, id).toBe("registry_ruling");
    }
  });

  it("an admission is ruled for good, in the words of the ruling", () => {
    expect(actReason(ADMIN_ACTS.find((a) => a.id === "gate.door.accept")!)?.words).toContain("No AI selects, ranks, scores or recommends applicants");
    expect(actReason(ADMIN_ACTS.find((a) => a.id === "gate.door.decline")!)?.key).toBe("no_ai_on_applicants");
  });

  it("the acts that shipped before and wait for Rye are exactly these, each still in its class and still prepare", () => {
    for (const id of EXISTING_PREPARE) {
      const a = ADMIN_ACTS.find((x) => x.id === id)!;
      expect(classOf(keyOf(a)), id).not.toBeNull();
      expect(classOf(keyOf(a)), id).not.toBe("admission");
      expect(actClass(a), id).toBe("prepare");
    }
  });

  it("CONTROL: drop one name from the registry's list and the class test fails for that act, by name", () => {
    const dropped = "hall.ballots.close";
    const without: PersonOnlyLists = { ...PERSON_ONLY_LISTS, ruled: (id) => ruledReason(id, ARRIVES_PERSON_ONLY.filter((x) => x !== dropped)) };
    expect(unruled(without)).toEqual(["vote hall.ballots.close POST /api/governance/ballots/:id/close"]);
    // And the existing list is held the same way: without it, the act that shipped before is named.
    expect(unruled(PERSON_ONLY_LISTS, [])).toEqual(["signature hall.keys.cosign POST /api/admin/planting-requests/:id/cosign"]);
  });
});
