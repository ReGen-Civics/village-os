/**
 * ROUND FOUR'S PURE PIECES: the record merges dial changes and module switches newest first, and a proposal carries the
 * dial and the value asked for exactly as the members' page sends it (`POST /api/game/mechanics/proposals`).
 */
import { describe, expect, it } from "vitest";
import { mergeChanges } from "./ChangesView";
import { proposalBody, tierOf } from "./ProposeSlip";

describe("the record of changes", () => {
  it("is one list, newest first, with dial changes and module events side by side", () => {
    const rows = mergeChanges(
      [
        { id: "1", key: "a.b", label: "A", from: "1", to: "2", withheld: false, by: "Rye", at: "2026-11-20T10:00:00.000Z", proposal: null },
        { id: "2", key: "c.d", label: "C", from: "3", to: "4", withheld: false, by: null, at: "2026-11-22T10:00:00.000Z", proposal: { id: "p", title: "Raise it", ballotId: null } },
      ],
      [{ id: "forum", name: "Forum", events: [{ kind: "lifecycle", from: "off", to: "members", at: "2026-11-21T10:00:00.000Z", by: "Rye" }] }],
    );
    expect(rows.map((r) => (r.kind === "dial" ? r.key : r.id))).toEqual(["c.d", "forum", "a.b"]);
    expect(rows[0]).toMatchObject({ kind: "dial", vote: "Raise it" });
  });
});

describe("a proposal to change one dial", () => {
  it("is the members' own body: a title, the reason, and one change of this dial to the value asked for", () => {
    expect(proposalBody({ key: "governance.quorum_fallback", label: "Quorum fallback" }, "false", "Because.", "Change Quorum fallback to false")).toEqual({
      title: "Change Quorum fallback to false",
      rationale: "Because.",
      changes: [{ key: "governance.quorum_fallback", to: "false" }],
    });
  });

  it("names the vote that decides it from the dial's criticality", () => {
    expect(tierOf({})).toBe("routine");
    expect(tierOf({ criticality: "structural" })).toBe("structural");
    expect(tierOf({ criticality: "constitutional" })).toBe("constitutional");
  });
});
