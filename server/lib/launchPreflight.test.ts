/**
 * THE PRE-FLIGHT CARD, with no database.
 *
 * Each case is a set of facts and the card a founder would read. The first is
 * a village ready to open its vote. The rest take one condition away at a
 * time, so each line of the card is seen both ways, and so `canOpen` is held
 * to exactly the conditions the propose route itself refuses without.
 */
import { describe, expect, it } from "vitest";
import { launchPreflight, villageDay, type PreflightFacts, type PreflightId } from "./launchPreflight";
import type { CarryFacts } from "./launchCarryChanges";
import { seasonTurnAtLaunch } from "./launchSeasonTurn";

const NAMES: Record<string, string> = { ruth: "Ruth Fenn", wren: "Wren Ashby", ida: "Ida Kestrel", ana: "Ana Ruiz" };
const person = (id: string) => ({ id, name: NAMES[id] });
const SEASONS = [
  { id: "foundations", name: "Season of Foundations", startsOn: "2026-03-01", endsOn: "" },
  { id: "rooting", name: "Season of Rooting", startsOn: "2027-01-15", endsOn: "2027-04-15" },
];

function carry(over: Partial<CarryFacts> = {}): CarryFacts {
  return {
    kind: "ratifying",
    issuingSince: "2026-03-14T09:26:53Z",
    launchedAt: null,
    admins: [],
    holders: { pay: [], moduleSwitch: [], orgDecide: [], tokenMint: [], steward: [] },
    roll: { kind: "founders", yesNeeded: 3, onIt: [person("ida"), person("wren"), person("ruth")], notOnIt: [] },
    testFounders: [],
    slate: null,
    handover: ["Switch modules", "Decide the org chart"],
    season: seasonTurnAtLaunch(SEASONS, "2026-12-30"),
    stewardTerm: { endsOn: "2027-04-15", problem: null },
    tokenMint: { alreadyHeld: false, rolesWithSomebody: false, treasury: [] },
    adminSources: [],
    currency: "USD",
    moonSetByHand: false,
    nameOf: (id) => NAMES[id] ?? id,
    ...over,
  };
}

function ready(over: Partial<PreflightFacts> = {}): PreflightFacts {
  return {
    carry: carry(),
    openStones: [],
    carriedOpen: [],
    governanceOn: true,
    voteOpen: null,
    candidates: [person("ida"), person("wren"), person("ruth")],
    openers: [person("wren")],
    timeZone: "UTC",
    handoverChosen: { by: "Ruth Fenn", on: "2026-12-20" },
    ...over,
  };
}

const line = (card: ReturnType<typeof launchPreflight>, id: PreflightId) => {
  const c = card.conditions.find((x) => x.id === id);
  if (!c) throw new Error(`no condition ${id}`);
  return c;
};

describe("a village ready to open its vote", () => {
  const card = launchPreflight(ready());

  it("says so, and lists every condition once, in one order", () => {
    expect(card.canOpen).toBe(true);
    expect(card.heading).toBe("Every condition the vote needs is met. A founder can open it.");
    expect(card.headingBrief).toBe("Ready to open.");
    expect(card.conditions.map((c) => c.id)).toEqual(["door", "opener", "stones", "governance", "roll", "stewards", "season", "handover"]);
    for (const c of card.conditions) {
      expect(c.met, c.id).toBe(true);
      expect(c.fixAt, `${c.id}: a condition that holds has nothing to fix`).toBeNull();
      expect(c.title && c.proof && c.brief, c.id).toBeTruthy();
    }
  });

  it("shows the proof of each: the names, the dates, the count", () => {
    expect(line(card, "roll").proof).toBe("3 on the roll: Ida Kestrel, Wren Ashby and Ruth Fenn. The vote carries on 3 yeses, unless one of them says no.");
    expect(line(card, "roll").brief).toBe("3 on the roll. Needs 3 yeses.");
    expect(line(card, "season").proof).toBe("Season of Rooting begins the day the vote carries. A steward seated then holds the role until 2027-04-15.");
    expect(line(card, "stewards").proof).toBe(
      "The founder who opens the vote names who carries the steward role, from: Ida Kestrel, Wren Ashby and Ruth Fenn. Whoever is named and accepts holds it when the vote carries.",
    );
    expect(line(card, "handover").proof).toBe("2 powers cross to the village when the vote carries: Switch modules and Decide the org chart. Chosen by Ruth Fenn on 2026-12-20.");
    expect(line(card, "stones").proof).toBe("Every stone that blocks the vote reads done.");
  });

  it("marks which conditions the server itself refuses without", () => {
    expect(card.conditions.filter((c) => c.blocks).map((c) => c.id)).toEqual(["door", "opener", "stones", "governance", "roll"]);
  });
});

describe("a condition the server refuses without", () => {
  it("an open stone: named, counted, and linked to where it is fixed", () => {
    const card = launchPreflight(ready({ openStones: [
      { id: "purpose", title: "Say what the village is for", fixAt: "/admin?tab=purpose" },
      { id: "backups-drilled", title: "Rehearse a restore", fixAt: "/admin?tab=backups" },
    ] }));
    expect(card.canOpen).toBe(false);
    expect(card.heading).toBe("One condition stands between here and the vote.");
    expect(line(card, "stones")).toMatchObject({
      met: false, blocks: true, fixAt: "/admin?tab=purpose",
      proof: "2 are still open: Say what the village is for and Rehearse a restore.",
      brief: "2 open: Say what the village is for and Rehearse a restore.",
    });
  });

  it("a stone only the host can set rides on the vote, and is said to", () => {
    const card = launchPreflight(ready({ carriedOpen: ["Set the site address"] }));
    expect(card.canOpen).toBe(true);
    expect(line(card, "stones")).toMatchObject({ met: true, proof: "Every stone that blocks the vote reads done, except one only the host can set, which this vote carries open: Set the site address." });
  });

  it("governance off for members", () => {
    const card = launchPreflight(ready({ governanceOn: false }));
    expect(card.canOpen).toBe(false);
    expect(line(card, "governance")).toMatchObject({ met: false, blocks: true, fixAt: "/modules/governance", brief: "Off for members." });
  });

  it("a roll short of its number, with who holds the founder role and is not on it", () => {
    const card = launchPreflight(ready({ carry: carry({ roll: { kind: "founders", yesNeeded: 3, onIt: [person("wren"), person("ruth")], notOnIt: [{ ...person("ida"), reason: "not_signed_in" }] } }) }));
    expect(card.canOpen).toBe(false);
    expect(line(card, "roll").proof).toBe(
      "2 on the roll, and the vote needs 3: Wren Ashby and Ruth Fenn. Ida Kestrel holds the founder role and does not count as present here, so that account is not on the roll.",
    );
    expect(line(card, "roll").brief).toBe("2 of 3 on the roll.");
    // Two things short is said as a number, never as a sentence about effort.
    expect(launchPreflight(ready({ governanceOn: false, carry: carry({ roll: { kind: "founders", yesNeeded: 3, onIt: [], notOnIt: [] } }) })).heading).toBe(
      "2 conditions stand between here and the vote.",
    );
  });

  it("a vote already open: the card says where it stands, and offers nothing to open", () => {
    const card = launchPreflight(ready({
      voteOpen: { answered: 2, onTheRoll: 3, closesOn: "2027-01-06" },
      carry: carry({ slate: { named: [person("ruth")], accepted: ["ruth"], declined: [] } }),
    }));
    expect(card.canOpen).toBe(false);
    expect(card.heading).toBe("The launch vote is open.");
    expect(line(card, "door")).toMatchObject({ met: false, proof: "The vote is open now. 2 of 3 have answered, and its window ends on 2027-01-06." });
    expect(line(card, "stewards").proof).toBe("Named on the open vote: Ruth Fenn. Accepted so far: Ruth Fenn.");
  });

  it("a vote that has carried is held once", () => {
    const card = launchPreflight(ready({ carry: carry({ kind: "carried", launchedAt: "2026-12-30T21:14:09.000Z" }) }));
    expect(card.canOpen).toBe(false);
    expect(card.heading).toBe("The launch vote has carried.");
    expect(line(card, "door").proof).toBe("The vote carried on 2026-12-30. It is held once.");
  });
});

describe("a condition the vote opens without, and what that costs", () => {
  it("no next season: the vote can open, and the line says no steward may be seated", () => {
    const card = launchPreflight(ready({ carry: carry({ season: seasonTurnAtLaunch([SEASONS[0]], "2026-12-30"), stewardTerm: { endsOn: null, problem: "The running season has no end date." } }) }));
    expect(card.canOpen, "the server opens the vote without a next season").toBe(true);
    expect(line(card, "season")).toMatchObject({
      met: false, blocks: false, fixAt: "/admin?tab=season",
      proof: "No next season is on the calendar. The vote can open without one, and then the season does not turn and nobody may be seated as a steward.",
    });
  });

  it("a next season with no end date", () => {
    const seasons = [SEASONS[0], { ...SEASONS[1], endsOn: "" }];
    const card = launchPreflight(ready({ carry: carry({ season: seasonTurnAtLaunch(seasons, "2026-12-30"), stewardTerm: { endsOn: null, problem: "x" } }) }));
    expect(line(card, "season").proof).toBe(
      "Season of Rooting has no end date. The vote can open without one, and then nobody can be seated as a steward, because a steward role ends with its season.",
    );
  });

  it("nothing chosen to hand over, and a choice of nothing, are different facts", () => {
    const none = launchPreflight(ready({ handoverChosen: null, carry: carry({ handover: [] }) }));
    expect(line(none, "handover")).toMatchObject({ met: false, blocks: false, brief: "Not chosen." });
    const choseNone = launchPreflight(ready({ carry: carry({ handover: [] }) }));
    expect(line(choseNone, "handover")).toMatchObject({
      met: true,
      proof: "No power crosses to the village at the launch. Ruth Fenn chose that on 2026-12-20, and the stewards can hand each one over later.",
    });
  });

  it("nobody to name, and an open vote that names nobody", () => {
    expect(line(launchPreflight(ready({ candidates: [] })), "stewards")).toMatchObject({ met: false, blocks: false, brief: "Nobody to name." });
    const open = launchPreflight(ready({ voteOpen: { answered: 0, onTheRoll: 3, closesOn: "2027-01-06" }, carry: carry({ slate: { named: [], accepted: [], declined: [] } }) }));
    expect(line(open, "stewards").proof).toBe("The open vote names nobody. If it carries, nobody is seated and no power crosses.");
  });
});

describe("in Spanish, and in the quiet setting", () => {
  it("every line has its Spanish, and none is left in English", () => {
    const en = launchPreflight(ready());
    const es = launchPreflight(ready(), "es");
    expect(es.heading).toBe("Se cumplen todas las condiciones que la votación necesita. Una persona fundadora puede abrirla.");
    for (let i = 0; i < en.conditions.length; i++) {
      for (const field of ["title", "proof", "brief"] as const) {
        expect(es.conditions[i][field], `${en.conditions[i].id}.${field}`).not.toBe(en.conditions[i][field]);
      }
    }
  });

  it("the brief form is shorter than the full one, and never loses a figure or a date", () => {
    const card = launchPreflight(ready({ voteOpen: { answered: 2, onTheRoll: 3, closesOn: "2027-01-06" } }));
    for (const c of card.conditions) expect(c.brief.length, c.id).toBeLessThan(c.proof.length);
    expect(line(card, "door").brief).toBe("Open: 2 of 3. Ends 2027-01-06.");
    expect(line(card, "season").brief).toBe("Season of Rooting begins. Stewards until 2027-04-15.");
  });
});

describe("the heading counts what the card lists", () => {
  it("an open condition that does not hold the vote back is counted after the ones that do", () => {
    // No handover chosen and nobody to name as steward: two open lines that do not block, beside one that does.
    const card = launchPreflight(ready({ governanceOn: false, handoverChosen: null, candidates: [] }));
    const open = card.conditions.filter((c) => !c.met && c.id !== "door");
    const blocking = open.filter((c) => c.blocks).length;
    const besides = open.length - blocking;
    expect(blocking).toBe(1);
    expect(besides).toBeGreaterThanOrEqual(2);
    expect(card.heading).toBe(`One condition stands between here and the vote. ${besides} more are open, and they do not hold the vote back.`);
    expect(card.headingBrief).toBe(`1 to go. ${besides} open, not blocking.`);
  });

  it("a card that can open still says what is open beside it", () => {
    const card = launchPreflight(ready({ handoverChosen: null }));
    expect(card.canOpen).toBe(true);
    expect(card.heading).toBe("Every condition the vote needs is met. A founder can open it. One is still open, and it does not hold the vote back.");
  });

  it("a card with nothing open says only the first sentence", () => {
    expect(launchPreflight(ready()).heading).toBe("Every condition the vote needs is met. A founder can open it.");
  });
});

describe("the review's findings on what the card says (29 Nov 2026)", () => {
  it("NOBODY CAN OPEN IT: with no founder present who is a person, the card does not say a founder can open it", () => {
    const card = launchPreflight(ready({ openers: [] }));
    expect(card.canOpen).toBe(false);
    expect(line(card, "opener")).toMatchObject({ met: false, blocks: true, brief: "Nobody can open it.", fixAt: "/admin?tab=players" });
    expect(card.heading).toBe("One condition stands between here and the vote.");
    expect(card.heading).not.toContain("A founder can open it");
  });

  it("names who can open it, and asks nothing about it once the vote is open", () => {
    expect(line(launchPreflight(ready()), "opener")).toMatchObject({ met: true, brief: "Opened by a founder: Wren Ashby." });
    const open = launchPreflight(ready({ voteOpen: { answered: 1, onTheRoll: 3, closesOn: "2027-01-06" } }));
    expect(open.conditions.some((c) => c.id === "opener")).toBe(false);
  });

  it("every day on the card is the village's day: a vote closing at 03:00 UTC closes the day before west of UTC", () => {
    expect(villageDay("2027-01-06T03:00:00Z", "America/Costa_Rica")).toBe("2027-01-05");
    expect(villageDay("2027-01-06T03:00:00Z", "UTC")).toBe("2027-01-06");
    expect(villageDay(null, "UTC")).toBe("");
    expect(villageDay("not a day", "UTC")).toBe("");
  });

  it("says only what the presence rule knows of an account off the roll, and promises no fix", () => {
    const card = launchPreflight(ready({ carry: carry({ roll: { kind: "founders", yesNeeded: 3, onIt: [person("wren")], notOnIt: [{ ...person("ida"), reason: "not_signed_in" }] } }) }));
    expect(line(card, "roll").proof).toContain("Ida Kestrel holds the founder role and does not count as present here");
    expect(line(card, "roll").proof).not.toMatch(/never signed in|Signing in once|signing in once/);
  });
});
