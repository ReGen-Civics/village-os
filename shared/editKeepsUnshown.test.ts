/**
 * AN EDIT KEEPS THE ANSWERS THE FORM DOESN'T SHOW (shared/editKeepsUnshown.ts): a card sent through an older form, and
 * what today's form sends back for it.
 */
import { describe, expect, it } from "vitest";
import { keepCardUnshown, keepRoleNotes } from "./editKeepsUnshown";
import type { OpenProposalCard } from "./openProposalCard";

const older: OpenProposalCard = {
  roles: [
    { roleId: "gate", moves: [{ text: "Open the books", target: "every week" }], firstMoon: [{ quest: "Balance the books", doneWhen: "they balance", moves: "Open the books", serves: "g1", date: "2026-12-20" }] },
    { roleId: "seed", moves: [], firstMoon: [{ quest: "Sort the seed bank", doneWhen: "it is sorted", serves: "g1" }] },
  ],
  serves: [
    { goalId: "g1", how: "In my own words: the books, every week.", goal: "Every page loads", roleId: "gate" },
    { goalId: "g1", how: "Sorting the seed", goal: "Every page loads", roleId: "seed" },
  ],
  hours: "ten a week",
  commitmentPct: 60,
  agreed: { loveLetter: true, nda: true },
  timeZone: "America/Costa_Rica",
  windows: ["weekday-mornings"],
  terms: { choice: "talk", note: "About the pay." },
};

/** What today's form sends back for the older card when nothing is changed (fireflyPath/applyEdit.ts, ProposeARole's send). */
const sentBack: OpenProposalCard = {
  roles: [{ roleId: "gate", moves: [], firstMoon: [{ quest: "Balance the books", doneWhen: "they balance", serves: "g1" }] }],
  serves: [{ goalId: "g1", how: "Balance the books", goal: "Every page loads", roleId: "gate" }],
  hours: "",
  commitmentPct: 60,
  agreed: { loveLetter: false, nda: true },
  timeZone: "America/Costa_Rica",
  windows: ["weekday-mornings"],
  terms: { choice: "accept", note: "" },
};

const both = new Set(["gate", "seed"]);

describe("the card an edit stores", () => {
  it("keeps the older card word for word when nothing the form shows changed", () => {
    expect(keepCardUnshown(older, sentBack, both)).toBe(older);
  });

  it("a changed card carries every part the form does not show", () => {
    const changed = { ...sentBack, roles: [{ ...sentBack.roles[0], firstMoon: [...sentBack.roles[0].firstMoon, { quest: "Write the budget", doneWhen: "it is one page" }] }] };
    const kept = keepCardUnshown(older, changed, both);
    expect(kept.hours).toBe("ten a week");
    expect(kept.agreed).toEqual({ loveLetter: true, nda: true });
    expect(kept.terms).toEqual({ choice: "talk", note: "About the pay." });
    expect(kept.roles[0].moves).toEqual([{ text: "Open the books", target: "every week" }]);
    expect(kept.roles[0].firstMoon).toEqual([
      { quest: "Balance the books", doneWhen: "they balance", moves: "Open the books", serves: "g1", date: "2026-12-20" },
      { quest: "Write the budget", doneWhen: "it is one page" },
    ]);
    // The second role's card and goals, which the form never sends, stay while the role is on the application.
    expect(kept.roles[1]).toEqual(older.roles[1]);
    expect(kept.serves.filter((s) => s.roleId === "seed")).toEqual([older.serves[1]]);
    // ...and go with the role.
    expect(keepCardUnshown(older, changed, new Set(["gate"])).roles.map((r) => r.roleId)).toEqual(["gate"]);
  });

  it("what the form shows is the applicant's to change", () => {
    const answered = { ...sentBack, timeZone: "Europe/Madrid", terms: { choice: "accept" as const, note: "", answers: { term: { choice: "accept" as const, note: "" } } } };
    const kept = keepCardUnshown(older, answered, both);
    expect(kept.timeZone).toBe("Europe/Madrid");
    // Settings answered on today's form are the terms now.
    expect(kept.terms).toEqual(answered.terms);
  });

  it("a card with nothing before it is the card sent", () => {
    expect(keepCardUnshown(undefined, sentBack, both)).toBe(sentBack);
  });
});

describe("each role's note", () => {
  const was = [{ roleId: "gate", note: "I keep books." }, { roleId: "seed", note: "" }];
  it("a note sent empty keeps the note the role had; one sent with words stands", () => {
    expect(keepRoleNotes(was, [{ roleId: "gate", note: "" }, { roleId: "seed", note: "" }])).toEqual(was);
    expect(keepRoleNotes(was, [{ roleId: "gate", note: "I keep books, and I teach it." }])).toEqual([{ roleId: "gate", note: "I keep books, and I teach it." }]);
    expect(keepRoleNotes(was, [{ roleId: "other", note: "" }])).toEqual([{ roleId: "other", note: "" }]);
  });
});
