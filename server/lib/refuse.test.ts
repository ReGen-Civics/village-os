import { describe, expect, it } from "vitest";
import { offRollSentence } from "./ballots";
import { fillWords, refusalWords, refuse, refuseWith } from "./refuse";
import { voteRefusal } from "./voteRefusalWords";

/** A response that records what was said, the way a route's `res.status(n).json(body)` is read. */
function fakeRes() {
  const sent: { status?: number; body?: unknown } = {};
  const res: any = {
    status(n: number) {
      sent.status = n;
      return res;
    },
    json(body: unknown) {
      sent.body = body;
      return res;
    },
  };
  return { res, sent };
}

describe("a refusal that carries a code (phase 2a of the no-hard-coded-English effort)", () => {
  it("keeps `error` as the finished English sentence and adds the code", () => {
    const { res, sent } = fakeRes();
    refuse(res, 401, "auth.login.invalid", "Invalid credentials");
    expect(sent).toEqual({ status: 401, body: { error: "Invalid credentials", code: "auth.login.invalid" } });
  });

  it("fills {name} into `error` and sends the values for the client's own message", () => {
    const { res, sent } = fakeRes();
    refuse(res, 403, "quest.claim.stage", "This quest opens at the {stage} stage.", { stage: "Member" }, { minStage: "member" });
    expect(sent.status).toBe(403);
    expect(sent.body).toEqual({ error: "This quest opens at the Member stage.", code: "quest.claim.stage", values: { stage: "Member" }, minStage: "member" });
  });

  it("leaves a {name} with no value as written, so a slip shows", () => {
    expect(fillWords("Only {left} left", { other: 1 })).toBe("Only {left} left");
    expect(fillWords("Only {left} left", { left: 0 })).toBe("Only 0 left");
    expect(refusalWords("a.b", "Plain")).toEqual({ error: "Plain", code: "a.b" });
  });

  it("never lets an `extra` replace the words: an extra holding `error` and `code` changes neither", () => {
    const { res, sent } = fakeRes();
    refuse(res, 409, "quest.claim.closed", "This quest is closed.", undefined, { error: "something else", code: "other.code", field: "name" });
    expect(sent.body).toEqual({ error: "This quest is closed.", code: "quest.claim.closed", field: "name" });
    const withValues = fakeRes();
    refuse(withValues.res, 409, "quest.claim.stage", "Opens at {stage}.", { stage: "Member" }, { error: "x", code: "y", values: { stage: "Other" } });
    expect(withValues.sent.body).toEqual({ error: "Opens at Member.", code: "quest.claim.stage", values: { stage: "Member" } });
  });

  it("refuseWith keeps the outcome's error and code against an `extra` that holds the same keys", () => {
    const coded = fakeRes();
    refuseWith(coded.res, 400, { error: "No such member", code: "appreciation.send.noMember", values: { n: 1 } }, { error: "x", code: "y", values: { n: 2 }, door: "open" });
    expect(coded.sent.body).toEqual({ error: "No such member", code: "appreciation.send.noMember", values: { n: 1 }, door: "open" });
    const bare = fakeRes();
    refuseWith(bare.res, 409, { error: "Something older" }, { error: "x", door: "open" });
    expect(bare.sent.body).toEqual({ error: "Something older", door: "open" });
  });

  it("answers an outcome a library returned with its code when it has one, and as before when it has none", () => {
    const coded = fakeRes();
    refuseWith(coded.res, 400, { error: "No such member", code: "appreciation.send.noMember" });
    expect(coded.sent.body).toEqual({ error: "No such member", code: "appreciation.send.noMember" });
    const bare = fakeRes();
    refuseWith(bare.res, 409, { error: "Something older" });
    expect(bare.sent.body).toEqual({ error: "Something older" });
  });
});

describe("the vote's refusals", () => {
  it("gives every sentence the ballot door can say about the roll its own code", () => {
    const sentences = [
      offRollSentence(undefined),
      offRollSentence({ mayVoteNow: false, deniedByWarning: true } as never),
      offRollSentence({ mayVoteNow: false, deniedByWarning: false } as never),
      offRollSentence({ mayVoteNow: true, deniedByWarning: false } as never),
    ];
    for (const error of sentences) expect(voteRefusal(error).code, error).toMatch(/^ballot\.vote\./);
  });

  it("sends a sentence it does not know as it always went, with no code", () => {
    expect(voteRefusal("This ballot is closed. Voting ended when it closed")).toEqual({ error: "This ballot is closed. Voting ended when it closed" });
  });
});
