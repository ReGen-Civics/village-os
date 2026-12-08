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
