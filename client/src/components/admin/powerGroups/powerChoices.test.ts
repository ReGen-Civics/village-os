import { describe, expect, it } from "vitest";
import { ALL_CAPABILITIES } from "@shared/capabilities";
import { groupedChoices, matches, powerChange, powerChoices, saysMore } from "./powerChoices";

const all = powerChoices(() => true);

describe("powerChoices", () => {
  it("lists every power the gate knows, none left out", () => {
    expect(all.map((c) => c.capability).sort()).toEqual([...ALL_CAPABILITIES].sort());
  });

  it("keeps the steward's veto in the list, marked as the seat's alone", () => {
    expect(all.find((c) => c.capability === "steward.veto")?.state).toBe("seat-only");
  });

  it("marks a power the person does not hold, and leaves it in the list", () => {
    const mine = powerChoices((c) => c === "comms.manage");
    expect(mine.find((c) => c.capability === "comms.manage")?.state).toBe("open");
    expect(mine.find((c) => c.capability === "intake.moderate")?.state).toBe("not-yours");
    expect(mine).toHaveLength(ALL_CAPABILITIES.length);
  });
});

describe("search", () => {
  it("finds the email power by 'email' and the forms power by 'forms', each in its family", () => {
    const email = groupedChoices(all, "email");
    expect(email.flatMap((g) => g.choices.map((c) => c.capability))).toContain("comms.manage");
    expect(email.find((g) => g.choices.some((c) => c.capability === "comms.manage"))?.title).toBe("Voice and communication");
    const forms = groupedChoices(all, "forms");
    expect(forms.flatMap((g) => g.choices.map((c) => c.capability))).toContain("intake.moderate");
    expect(forms.find((g) => g.choices.some((c) => c.capability === "intake.moderate"))?.title).toBe("Membership");
  });

  it("control: a word nothing carries finds nothing, and an empty search finds everything", () => {
    expect(groupedChoices(all, "zzzz")).toEqual([]);
    expect(groupedChoices(all, "").flatMap((g) => g.choices)).toHaveLength(ALL_CAPABILITIES.length);
    expect(matches(all[0], "   ")).toBe(true);
  });
});

describe("powerChange", () => {
  it("says what a change adds and takes away", () => {
    expect(powerChange(["cash.pay"], ["cash.pay", "comms.manage", "intake.moderate"])).toEqual({ added: ["intake.moderate", "comms.manage"], removed: [] });
    expect(powerChange(["cash.pay"], [])).toEqual({ added: [], removed: ["cash.pay"] });
  });
});

describe("saysMore (admin phone pass, 7 Dec 2026)", () => {
  it("hides a does line that only repeats the name, whatever its case or full stop", () => {
    expect(saysMore({ label: "Run the forum", does: "run the forum." })).toBe(false);
    expect(saysMore({ label: "Run the forum", does: "" })).toBe(false);
  });
  it("control: keeps a does line that says something more", () => {
    expect(saysMore({ label: "Run the forum", does: "Pin, close and move any thread." })).toBe(true);
  });
});
