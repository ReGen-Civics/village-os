import { describe, expect, it } from "vitest";
import { atOnceEvaluation, launchQuorumPct, SUBJECT_THRESHOLDS, VILLAGE_LAUNCH } from "./ballotSubjects";
import { evaluateBallot, type VoteChoice } from "./governanceEngine";
import { launchVotePress } from "./launchVotePress";

const ANSWERS = ["yes", "no", "abstain", null] as const;
type Answer = VoteChoice | null;

const countsOf = (all: readonly Answer[]) => ({
  yes: all.filter((a) => a === "yes").length,
  no: all.filter((a) => a === "no").length,
  abstain: all.filter((a) => a === "abstain").length,
});

/** Whether the close would carry this ballot now, as `closeBallot` asks the engine. */
function carries(all: readonly Answer[], needed: number): boolean {
  const n = countsOf(all);
  const quorumPct = launchQuorumPct(needed, all.length);
  const rule = atOnceEvaluation(VILLAGE_LAUNCH, { quorumPct, electorateCount: all.length })!;
  return (
    evaluateBallot({
      method: "custom",
      unityPct: 100,
      quorumPct: rule.quorumPct,
      totalWeight: all.length,
      tallies: { yesW: n.yes, noW: n.no, abstainW: n.abstain },
      minYesHeads: rule.minYesHeads,
      heads: { yesHeads: n.yes, noHeads: n.no, abstainHeads: n.abstain, electorateCount: all.length },
    } as any) === "passed"
  );
}

const pressOf = (all: readonly Answer[], needed: number) => {
  const n = countsOf(all);
  return launchVotePress({ subjectType: VILLAGE_LAUNCH, quorumPct: launchQuorumPct(needed, all.length), electorateCount: all.length, tallies: { yesW: n.yes, noW: n.no }, mine: all[0] })!;
};

describe("what the next press on the launch vote does", () => {
  it("agrees with the engine for every answer on every roll of three to five", () => {
    let checked = 0;
    for (const size of [3, 4, 5]) {
      for (let needed = 3; needed <= size; needed++) {
        for (let i = 0; i < ANSWERS.length ** size; i++) {
          const all: Answer[] = [];
          for (let k = 0, x = i; k < size; k++, x = Math.floor(x / ANSWERS.length)) all.push(ANSWERS[x % ANSWERS.length]);
          // A ballot whose rule is already met is closed, so no reader meets it.
          if (carries(all, needed)) continue;
          const say = pressOf(all, needed);
          const after = (mine: Answer) => carries([mine, ...all.slice(1)], needed);
          const where = `${JSON.stringify(all)} needing ${needed}`;
          expect(say.yes, where).toBe(countsOf(all).yes);
          expect(say.needed, where).toBe(needed);
          expect(after("yes"), where).toBe(say.next === "yes" || say.next === "lift");
          expect(after("abstain"), where).toBe(say.next === "lift");
          expect(after("no"), where).toBe(false);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(2000);
  });

  it("says nothing of any other ballot", () => {
    const others = Object.keys(SUBJECT_THRESHOLDS).filter((s) => s !== VILLAGE_LAUNCH);
    expect(others.length).toBeGreaterThan(3);
    for (const subjectType of [...others, "mechanics"]) {
      expect(launchVotePress({ subjectType, quorumPct: 60, electorateCount: 5, tallies: { yesW: 2, noW: 0 }, mine: null }), subjectType).toBeNull();
    }
  });
});
