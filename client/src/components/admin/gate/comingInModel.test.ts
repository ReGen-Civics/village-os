import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TRACK, type TrackStage } from "@shared/applicantOnboarding";
import { PLACING_POWER_WORDS } from "@shared/applicantOnboarding";
import { arrivedOn, comingInOf, shortWho, yoursOf, type DeskApplication } from "./comingInModel";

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
    expect(Object.keys(result).sort()).toEqual(["bands", "oldest", "withoutRole", "yourTurn"]);
    expect(Object.keys(result.bands[0]).sort()).toEqual(["byStage", "role", "roleId"]);
  });
});

describe("whose move, in few words", () => {
  it("shortens the placing power's phrase and a decided application's, and leaves a role's own name alone", () => {
    expect(shortWho(PLACING_POWER_WORDS)).toBe("the placing power's holders");
    expect(shortWho("Nobody. The decision is made.")).toBe("nobody");
    expect(shortWho("Ops Steward")).toBe("Ops Steward");
    expect(shortWho("the applicant")).toBe("the applicant");
    expect(shortWho("")).toBe("");
    const long = shortWho("A circle with a very long name that would wrap to three lines on a phone");
    expect(long).toMatch(/…$/);
    expect(long.length).toBeLessThanOrEqual(31);
  });

  it("keeps the walkthrough's whole phrase on the chip for the path to say", () => {
    const [chip] = comingInOf([app("op-x", "Xan", "2026-11-20", [["r", "R"]], stage("review", PLACING_POWER_WORDS))]).bands[0].byStage.review;
    expect(chip.who).toBe(PLACING_POWER_WORDS);
    expect(chip.whoShort).toBe("the placing power's holders");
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
