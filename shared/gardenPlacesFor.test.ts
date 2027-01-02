/**
 * Which places open for a person and who holds each (shared/gardenPlacesFor.ts), and the lanterns (shared/gardenLanterns.ts).
 *
 * The power holders' cases are the "gate wider than the page" list (command-centre-rework, ROUTE-HOMES.md): a power
 * whose route's only control sits on an Admin tab. Each such holder must reach a place for what the API already lets
 * them do. Two of the list's powers have no act yet (forum.moderate, proposal.open); they are named here, and the
 * route homes import gives them acts.
 */
import { describe, expect, it } from "vitest";
import { ADMIN_ACTS } from "./adminActs";
import { ADMIN_PLACES } from "./adminTabs";
import { fireCount, lanternOf, lanterns } from "./gardenLanterns";
import { holdersByPlace, holdersOf, mayDoAct, placesFor, powersOf, type PlaceReader, type PowerHolding } from "./gardenPlacesFor";

const holder = (...powers: string[]): PlaceReader => ({ isAdmin: false, isFounder: false, passes: (p) => powers.includes(p) });
const MEMBER = holder();
const ADMIN: PlaceReader = { isAdmin: true, isFounder: false, passes: () => false };

describe("the places a person may act in", () => {
  it("opens no place for a plain member, and every place with an act for an admin", () => {
    expect(placesFor(MEMBER)).toEqual([]);
    const withActs = ADMIN_PLACES.filter((p) => ADMIN_ACTS.some((a) => a.place === p && a.power !== "member" && a.power !== "signed-in" && a.power !== "anyone" && a.power !== "founder"));
    expect(placesFor(ADMIN)).toEqual(withActs);
  });

  /** The gate-wider-than-page list: each holder reaches a place for what the API lets them do. */
  const WIDER: Array<[string, string]> = [
    ["intake.moderate", "hall"],
    // The placing power opens the Hall since the regroup (Rye, 29 Nov 2026: the new Hall is seen by holders of the placing power).
    ["org.seat", "hall"],
    ["story.tell", "library"],
    ["event.manage", "tower"],
    ["operator.config", "store"],
    ["comms.manage", "tower"],
    ["role.pay", "store"],
    ["org.declare", "gate"],
  ];
  for (const [power, place] of WIDER) {
    it(`opens the ${place} for a holder of ${power} who is not an admin`, () => {
      expect(placesFor(holder(power))).toContain(place);
    });
  }

  it("names the powers of the list that have no act yet, so they cannot be forgotten", () => {
    const noAct = ["forum.moderate", "proposal.open"].filter((p) => placesFor(holder(p)).length === 0);
    expect(noAct).toEqual(["forum.moderate", "proposal.open"]);
  });

  it("never opens a founder's act for anyone but a founder, admins included", () => {
    const founderOnly = ADMIN_ACTS.find((a) => a.power === "founder");
    if (!founderOnly) return;
    expect(mayDoAct(founderOnly, ADMIN)).toBe(false);
    expect(mayDoAct(founderOnly, { ...ADMIN, isFounder: true })).toBe(true);
  });

  it("is a data change when who holds a power changes: the same reader with one more power opens more", () => {
    expect(placesFor(holder("org.seat")).length).toBeLessThan(placesFor(holder("org.seat", "comms.manage")).length);
  });
});

describe("who holds a place", () => {
  const place = "tower" as const;
  const power = powersOf(place)[0]!;

  it("names the roles first with their people, each once", () => {
    const holdings: PowerHolding[] = [
      { power, role: "Communications", people: ["Ana", "Rick"], byDefault: false },
      { power, role: "Communications", people: ["Rick"], byDefault: false },
    ];
    expect(holdersOf(place, holdings)).toEqual({ roles: [{ role: "Communications", people: ["Ana", "Rick"], byDefault: false }], byDefaultOnly: false });
  });

  it("says a place is held by default alone when only the stewards' default holds it", () => {
    const h = holdersOf(place, [{ power, role: "Steward", people: ["Rye"], byDefault: true }]);
    expect(h.byDefaultOnly).toBe(true);
    expect(h.roles).toEqual([{ role: "Steward", people: ["Rye"], byDefault: true }]);
  });

  it("puts a role that holds it by name before the founding ones, and says a role by name when it holds any of it by name", () => {
    const [first, second] = powersOf("store");
    expect(second, "the Store asks for more than one power").toBeTruthy();
    const h = holdersOf("store", [
      { power: first, role: "Steward Circle", people: ["Sam"], byDefault: true },
      { power: second, role: "Treasury", people: ["Rick"], byDefault: false },
    ]);
    expect(h).toEqual({ roles: [{ role: "Treasury", people: ["Rick"], byDefault: false }, { role: "Steward Circle", people: ["Sam"], byDefault: true }], byDefaultOnly: false });
    expect(holdersOf("store", [{ power: first, role: "Ops", people: ["Rye"], byDefault: true }, { power: second, role: "Ops", people: ["Rye"], byDefault: false }]).roles).toEqual([{ role: "Ops", people: ["Rye"], byDefault: false }]);
  });

  it("folds the platform's own rows by place: every place answers, and a reader who may not read names gets the roles alone", () => {
    const rows = [{ capability: "cash.pay", holders: [{ role: "Treasury", people: ["Rick"], byDefault: false }] }, { capability: "comms.manage", holders: [{ role: "Steward Circle", people: ["Sam"], byDefault: true }] }, { capability: "forum.post" }];
    const named = holdersByPlace(rows, true);
    expect(Object.keys(named).sort()).toEqual([...ADMIN_PLACES].sort());
    expect(named.store).toEqual({ roles: [{ role: "Treasury", people: ["Rick"], byDefault: false }], byDefaultOnly: false });
    expect(named.tower).toEqual({ roles: [{ role: "Steward Circle", people: ["Sam"], byDefault: true }], byDefaultOnly: true });
    const bare = holdersByPlace(rows, false);
    expect(bare.store.roles).toEqual([{ role: "Treasury", people: [], byDefault: false }]);
    expect(JSON.stringify(bare)).not.toMatch(/Rick|Sam/);
  });

  it("ignores holdings of powers the place does not use", () => {
    expect(holdersOf(place, [{ power: "zz.not-a-power", role: "Nobody", people: ["X"], byDefault: false }]).roles).toEqual([]);
  });
});

describe("the lanterns and the Fire's count read one function", () => {
  it("is lit when anything waits, dark when nothing does, unknown when the read failed", () => {
    expect(lanternOf({ known: true, waiting: ["application"] })).toBe("lit");
    expect(lanternOf({ known: true, waiting: [] })).toBe("dark");
    expect(lanternOf({ known: false })).toBe("unknown");
    expect(lanternOf(undefined)).toBe("unknown");
  });

  it("never lets the Fire disagree with a lantern", () => {
    const by = { gate: { known: true as const, waiting: ["ask", "application"] }, tower: { known: true as const, waiting: [] }, hall: { known: false as const } };
    const l = lanterns(by, ADMIN_PLACES);
    const f = fireCount(by, ADMIN_PLACES);
    expect(f.lit).toEqual(ADMIN_PLACES.filter((p) => l[p] === "lit"));
    expect(f.waiting).toBe(2);
    expect(f.unknown).toContain("hall");
    expect(f.unknown).toContain("fire");
    expect(l.tower).toBe("dark");
  });
});
