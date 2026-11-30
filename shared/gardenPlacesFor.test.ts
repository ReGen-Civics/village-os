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
import { holdersOf, mayDoAct, placesFor, powersOf, type PlaceReader, type PowerHolding } from "./gardenPlacesFor";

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
    expect(holdersOf(place, holdings)).toEqual({ roles: [{ role: "Communications", people: ["Ana", "Rick"] }], byDefaultOnly: false });
  });

  it("says a place is held by default alone when only the stewards' default holds it", () => {
    const h = holdersOf(place, [{ power, role: "Steward", people: ["Rye"], byDefault: true }]);
    expect(h.byDefaultOnly).toBe(true);
    expect(h.roles).toEqual([{ role: "Steward", people: ["Rye"] }]);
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
