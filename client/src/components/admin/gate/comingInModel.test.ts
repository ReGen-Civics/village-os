import { readdirSync, readFileSync } from "node:fs";
import { i18n } from "@lingui/core";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TRACK, type TrackStage } from "@shared/applicantOnboarding";
import { PLACING_POWER_WORDS } from "@shared/applicantOnboarding";
import { arrivedOn, comingInOf, memberYoursOf, shortWho, waitingChipsOf, whoOnCard, yoursOf, type DeskApplication, type DeskMember } from "./comingInModel";

i18n.loadAndActivate({ locale: "en", messages: {} });

const stage = (key: TrackStage, who = "Ops", next = "Read it.") => ({ key, who, next });
const app = (id: string, name: string | null, day: string | null, roles: Array<[string, string]>, st = stage("received"), more: Partial<DeskApplication> = {}): DeskApplication => ({
  id, name, confirmedAt: day, roles: roles.map(([roleId, n]) => ({ roleId, name: n })), stage: st, ...more,
});

describe("Coming in, laid out from the desk", () => {
  const desk = [
    app("c", "Cy Late", "2026-11-25T10:00:00Z", [["r-ops", "Operations Steward"]]),
    app("a", "Ana Early", "2026-11-18T10:00:00Z", [["r-ops", "Operations Steward"], ["r-com", "Community Steward"]], stage("review", "Community")),
    app("b", "Ben Middle", "2026-11-20T10:00:00Z", [["r-com", "Community Steward"]], stage("review", "Ops")),
    app("t", "Tess Talk", "2026-11-22T10:00:00Z", [], stage("received"), { kind: "conversation" }),
  ];
  const result = comingInOf(desk, new Set(["b", "c"]));

  it("makes one band per role, in the order the first application to each arrived", () => {
    expect(result.bands.map((b) => b.role)).toEqual(["Operations Steward", "Community Steward"]);
  });

  it("puts each application under its stone, oldest first, and under each role it names", () => {
    const [ops, com] = result.bands;
    expect(ops.byStage.received.map((c) => c.id)).toEqual(["c"]);
    expect(ops.byStage.review.map((c) => c.id)).toEqual(["a"]);
    expect(com.byStage.review.map((c) => c.id)).toEqual(["a", "b"]);
    expect(Object.keys(com.byStage)).toEqual([...TRACK]);
  });

  it("keeps an application that names no role, in the same order", () => {
    expect(result.withoutRole.map((c) => [c.id, c.conversation])).toEqual([["t", true]]);
  });

  it("answers 'your move' with the oldest application whose next act is the reader's, and says who is oldest", () => {
    expect(result.yourTurn?.id).toBe("b");
    expect(result.oldest?.id).toBe("a");
    expect(comingInOf(desk).yourTurn).toBeNull();
  });

  it("reads each chip's words from the walkthrough, never typing them again", () => {
    const a = result.bands[0].byStage.review[0];
    expect(a).toMatchObject({ ref: "a", firstName: "Ana", who: "Community", whoShort: "Community", next: "Read it.", yours: false });
  });

  it("orders by the day of arrival only: an application with no day goes last, and ties never move between reads", () => {
    const tied = [app("z", "Zed", "2026-11-20", [["r", "R"]]), app("y", "Yan", "2026-11-20", [["r", "R"]]), app("n", "No Day", null, [["r", "R"]])];
    expect(comingInOf(tied).bands[0].byStage.received.map((c) => c.id)).toEqual(["y", "z", "n"]);
    expect(comingInOf([...tied].reverse()).bands[0].byStage.received.map((c) => c.id)).toEqual(["y", "z", "n"]);
  });

  it("skips a row it cannot place, and names an unnamed person without a blank", () => {
    const odd = [app("x", null, "2026-11-21", [["r", "R"]]), { id: "w", name: "No Stage", confirmedAt: null, roles: [] } as DeskApplication, { id: "", name: "No Id", confirmedAt: null, stage: stage("received") } as DeskApplication];
    const r = comingInOf(odd);
    expect(r.bands[0].byStage.received[0].name).toBe("Someone");
    expect(r.withoutRole).toEqual([]);
  });

  it("holds no number about applicants: nothing in the result is a count, and nothing sums, averages or ranks", () => {
    const leaves: unknown[] = [];
    const walk = (v: unknown) => {
      if (v && typeof v === "object") Object.values(v as object).forEach(walk);
      else leaves.push(v);
    };
    walk(result);
    expect(leaves.filter((v) => typeof v === "number")).toEqual([]);
    expect(Object.keys(result).sort()).toEqual(["bands", "membersWithoutRole", "oldest", "waiting", "withoutRole", "yourTurn"]);
    expect(Object.keys(result.bands[0]).sort()).toEqual(["byStage", "members", "role", "roleId"]);
  });
});

describe("what waits on the reader, for a reader the desk refuses", () => {
  const row = (id: string, proposer: string, day: string | null, ask = "adopt", roles = ["Seed Librarian"]) => ({ id, proposer, ask, roles, confirmedOn: day });

  it("makes a chip of each row, by the proposer's first name, in the order the proposals were confirmed", () => {
    const chips = waitingChipsOf({ openProposals: [row("op-b", "Ben", "2026-11-20"), row("op-a", "Ana", "2026-11-18", "consent")] });
    expect(chips.map((c) => [c.id, c.name, c.ask, c.arrived, c.yours, c.kind])).toEqual([
      ["op-a", "Ana", "consent", "2026-11-18", true, "waiting"],
      ["op-b", "Ben", "adopt", "2026-11-20", true, "waiting"],
    ]);
    expect(chips[0].roles).toEqual(["Seed Librarian"]);
  });

  it("skips the ids the desk carried, and every row that is not shaped as a row, and names an unnamed proposer without a blank", () => {
    expect(waitingChipsOf({ openProposals: [row("op-a", "Ana", "2026-11-18")] }, new Set(["op-a"]))).toEqual([]);
    for (const bad of [null, undefined, "x", {}, { openProposals: "no" }, { openProposals: [null, {}, { id: 5 }, { id: "" }] }]) expect(waitingChipsOf(bad), String(bad)).toEqual([]);
    expect(waitingChipsOf({ openProposals: [{ id: "op-z" }] })[0]).toMatchObject({ name: "Someone", ask: "adopt", arrived: null });
  });

  it("is the model's own list when the desk is empty, and the card and the oldest read across it", () => {
    const body = { openProposals: [row("op-a", "Ana", "2026-11-18")] };
    const r = comingInOf([], new Set(), [], new Set(), body);
    expect(r.waiting.map((c) => c.id)).toEqual(["op-a"]);
    expect(r.yourTurn?.id).toBe("op-a");
    expect(r.oldest?.id).toBe("op-a");
    // With the desk carrying it, the desk's chip is the one drawn.
    const withDesk = comingInOf([app("op-a", "Ana Early", "2026-11-18T10:00:00Z", [["r", "R"]])], new Set(["op-a"]), [], new Set(), body);
    expect(withDesk.waiting).toEqual([]);
    expect(withDesk.yourTurn?.kind).toBe("outside");
  });

  it("holds no number: nothing in a waiting chip is a count", () => {
    const leaves: unknown[] = [];
    const walk = (v: unknown) => { if (v && typeof v === "object") Object.values(v as object).forEach(walk); else leaves.push(v); };
    walk(waitingChipsOf({ openProposals: [row("op-a", "Ana", "2026-11-18")] }));
    expect(leaves.filter((v) => typeof v === "number")).toEqual([]);
  });
});

describe("members' applications", () => {
  const member = (id: string, name: string, day: string | null, seats: Array<[string, string]>, status = "awaiting-holder"): DeskMember => ({
    id, status, statusWords: status === "voting" ? "The village is voting" : "Waiting for a role holder", candidate: { id: "u-" + id, name }, seats: seats.map(([sid, n]) => ({ id: sid, name: n })), createdAt: day,
  });
  const desk = [app("op-a", "Ana Early", "2026-11-18T10:00:00Z", [["r-com", "Community Steward"]], stage("review", "Ops"))];

  it("puts an open application under the role it is for, in the same band as the people from outside", () => {
    const r = comingInOf(desk, new Set(), [member("m1", "Cal Admin", "2026-11-23T10:00:00Z", [["r-com", "Community Steward"]])]);
    expect(r.bands).toHaveLength(1);
    expect(r.bands[0].members.map((c) => [c.ref, c.name, c.statusWords, c.who])).toEqual([["sa-m1", "Cal Admin", "Waiting for a role holder", "a role holder"]]);
    expect(r.bands[0].byStage.review.map((c) => c.id)).toEqual(["op-a"]);
  });

  it("makes a band for a role only members applied for, and keeps a member with no seat in its own list", () => {
    const r = comingInOf([], new Set(), [member("m1", "Cal", "2026-11-23", [["r-x", "Gardener"]]), member("m2", "Eve", "2026-11-24", [])]);
    expect(r.bands.map((b) => b.role)).toEqual(["Gardener"]);
    expect(r.membersWithoutRole.map((c) => c.id)).toEqual(["m2"]);
  });

  it("draws only open applications: an adopted, withdrawn or not adopted one is over", () => {
    const rows = ["awaiting-holder", "voting", "adopted", "not-adopted", "withdrawn", "held-full", "nonsense"].map((s, i) => member("m" + i, "P" + i, "2026-11-2" + i, [["r", "R"]], s));
    expect(comingInOf([], new Set(), rows).bands[0].members.map((c) => c.id)).toEqual(["m0", "m1"]);
  });

  it("answers 'your move' and 'oldest' across both kinds, by the day they arrived", () => {
    const m = [member("m1", "Cal", "2026-11-10T10:00:00Z", [["r-com", "Community Steward"]])];
    const both = comingInOf(desk, new Set(["op-a"]), m, new Set(["m1"]));
    expect(both.oldest?.id).toBe("m1");
    expect(both.yourTurn?.id).toBe("m1");
    expect(both.yourTurn?.kind).toBe("member");
    expect(comingInOf(desk, new Set(["op-a"]), m).yourTurn?.id).toBe("op-a");
  });

  it("reads which member applications wait on this reader from waiting-on-me, and nothing from another shape", () => {
    expect(Array.from(memberYoursOf({ applications: [{ id: "m1" }, { id: 9 }, {}, null] }))).toEqual(["m1"]);
    for (const bad of [null, undefined, "x", {}, { applications: "no" }]) expect(memberYoursOf(bad).size).toBe(0);
  });

  it("holds no count of members: nothing in the result is a number", () => {
    const leaves: unknown[] = [];
    const walk = (v: unknown) => { if (v && typeof v === "object") Object.values(v as object).forEach(walk); else leaves.push(v); };
    walk(comingInOf(desk, new Set(), [member("m1", "Cal", "2026-11-23", [["r-com", "Community Steward"]])]));
    expect(leaves.filter((v) => typeof v === "number")).toEqual([]);
  });
});

describe("whose move, in few words", () => {
  it("shortens the placing power's phrase and a decided application's, and leaves a role's own name alone", () => {
    expect(shortWho(PLACING_POWER_WORDS)).toBe("no role named yet");
    expect(shortWho("Operations or Stewards")).toBe("Operations or Stewards");
    expect(shortWho("Nobody. The decision is made.")).toBe("nobody");
    expect(shortWho("Ops Steward")).toBe("Ops Steward");
    expect(shortWho("the applicant")).toBe("the applicant");
    expect(shortWho("")).toBe("");
    const long = shortWho("A circle with a very long name that would wrap to three lines on a phone");
    expect(long).toMatch(/…$/);
    expect(long.length).toBeLessThanOrEqual(31);
  });

  it("a card's own line says the first clause whole, never cut, so it wraps on a phone (the admin phone pass)", () => {
    const long = "Founders Circle or Steward Circle members. They decide together.";
    expect(whoOnCard(long)).toBe("Founders Circle or Steward Circle members");
    // The control: the chip's short form cuts the same words.
    expect(shortWho(long)).toMatch(/…$/);
    expect(whoOnCard(PLACING_POWER_WORDS)).toBe("no role named yet");
    expect(whoOnCard("Nobody. The decision is made.")).toBe("nobody");
    expect(whoOnCard("")).toBe("");
  });

  it("keeps the walkthrough's whole phrase on the chip for the path to say", () => {
    const [chip] = comingInOf([app("op-x", "Xan", "2026-11-20", [["r", "R"]], stage("review", PLACING_POWER_WORDS))]).bands[0].byStage.review;
    expect(chip.who).toBe(PLACING_POWER_WORDS);
    expect(chip.whoShort).toBe("no role named yet");
  });
});

describe("what waits on this reader", () => {
  it("reads the ids of the outside proposals whose next act is theirs, and nothing from any other shape", () => {
    expect(Array.from(yoursOf({ openProposals: [{ id: "a" }, { id: "b" }, { id: 7 }, {}, null] }))).toEqual(["a", "b"]);
    for (const bad of [null, undefined, "x", 5, {}, { openProposals: "no" }, { openProposals: null }]) expect(yoursOf(bad).size).toBe(0);
  });
});

describe("the day it arrived", () => {
  it("is a day and a month, or nothing", () => {
    expect(arrivedOn("2026-11-20T10:00:00Z", "en")).toMatch(/Nov/);
    expect(arrivedOn(null)).toBe("");
    expect(arrivedOn("not a date")).toBe("");
  });
});

describe("the Gate reads no score, level or total (GATE.md 2.4)", () => {
  const dir = __dirname;
  const files = readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f));
  it("imports nothing from the review panel's score rules in its page files", () => {
    for (const f of files) {
      const src = readFileSync(path.join(dir, f), "utf8");
      expect(src, f).not.toMatch(/from\s+["']@shared\/applicationReview["']/);
      expect(src, f).not.toMatch(/\b(average|totalScore|sumOf|rankBy|sortByLevel)\b/);
    }
  });
});
