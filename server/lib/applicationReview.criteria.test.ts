/**
 * THE SCORECARD ASKS WHAT THE SAVE NEEDS. A role that names no interviewers stores no criteria, and the save checks
 * a score against FALLBACK_CRITERIA. The read served the empty list, so the page drew a scorecard with no rows, sent
 * no entries, and was refused with "Every criterion needs a level and a line of evidence." every time: the final
 * conversation could never be written up. Both now read `criteriaOf`. The end-to-end drive is
 * server/applicationsAdmin.e2e.test.ts.
 */
import { describe, expect, it } from "vitest";
import { criteriaOf } from "./applicationReview";
import { FALLBACK_CRITERIA, parseScoreInput } from "../../shared/applicationReview";

const entriesFor = (criteria: ReadonlyArray<{ id: string }>) => ({ entries: criteria.map((c) => ({ criterionId: c.id, level: "solid", evidence: "Heard it." })) });

describe("criteriaOf: the one list the scorecard is drawn from and checked against", () => {
  it("serves the fallback when the role stored none, and a form drawn from it saves", () => {
    const served = criteriaOf([]);
    expect(served).toEqual([...FALLBACK_CRITERIA]);
    expect(parseScoreInput(entriesFor(served), criteriaOf([]))).toMatchObject({ ok: true });
  });

  it("CONTROL: a form drawn from the empty list, as the read served before, is refused by the save", () => {
    expect(parseScoreInput(entriesFor([]), criteriaOf([]))).toMatchObject({ ok: false, field: "c1" });
  });

  it("keeps a role's own criteria as they are, and never adds the fallback beside them", () => {
    const own = [{ id: "c1", text: "Listens" }, { id: "c2", text: "Follows through" }];
    expect(criteriaOf(own)).toEqual(own);
    expect(criteriaOf(own)).not.toBe(own);
  });
});
