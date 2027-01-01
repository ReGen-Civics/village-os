import { describe, expect, it } from "vitest";
import { DRAFT_PARTS, draftFill, resumeAt } from "./roleProposalProgress";

describe("draft fill", () => {
  it("starts empty", () => {
    expect(draftFill({ roleCount: 0, goalCount: 0 })).toEqual({ done: 0, total: DRAFT_PARTS });
  });

  it("counts a role, the member's own words, and a season", () => {
    expect(draftFill({ roleCount: 1, goalCount: 0 }).done).toBe(1);
    expect(draftFill({ roleCount: 1, love: "  baking  ", goalCount: 0 }).done).toBe(2);
    expect(draftFill({ roleCount: 2, why: "now", aim: "Feed the village", goalCount: 1 })).toEqual({ done: 3, total: 3 });
  });

  it("counts a season only with an aim and a goal, since it cannot be sent with one of them, and ignores blank words", () => {
    expect(draftFill({ roleCount: 1, aim: "Feed the village", goalCount: 0 }).done).toBe(1);
    expect(draftFill({ roleCount: 0, love: "   ", offer: "", goalCount: 1 }).done).toBe(0);
  });
});

describe("where a draft opens", () => {
  it("opens at the first part it cannot be sent without, and keeps a fresh draft's welcome", () => {
    expect(resumeAt({ roleCount: 0, goalCount: 0 })).toBeNull();
    // The three questions are optional: somebody who passed them over is not sent back to them.
    expect(resumeAt({ roleCount: 2, goalCount: 0 })).toEqual({ front: "steps", step: "season" });
    expect(resumeAt({ roleCount: 2, love: "soil", goalCount: 0 })).toEqual({ front: "steps", step: "season" });
    // Half a season is still the season's step: an aim alone cannot be sent.
    expect(resumeAt({ roleCount: 2, aim: "feed", goalCount: 0 })).toEqual({ front: "steps", step: "season" });
    expect(resumeAt({ roleCount: 0, aim: "feed", goalCount: 0 })).toEqual({ front: "steps", step: "roles" });
    expect(resumeAt({ roleCount: 0, love: "soil", aim: "feed", goalCount: 0 })).toEqual({ front: "steps", step: "roles" });
    expect(resumeAt({ roleCount: 1, love: "soil", aim: "feed", goalCount: 1 })).toEqual({ front: "steps", step: "terms" });
  });
});
