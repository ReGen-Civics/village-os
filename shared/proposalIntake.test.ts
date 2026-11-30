import { describe, expect, it } from "vitest";
import { INTAKE_FORM_TYPES, intakeKindOf, intakeOf, isIntakeType, stampIntake } from "./proposalIntake";

describe("the intake fact on a business proposal", () => {
  it("names what each door proposes", () => {
    expect(intakeKindOf("work-with-us", { kind: "venture" })).toBe("venture");
    expect(intakeKindOf("work-with-us", { work: "a kiln" })).toBe("offer");
    expect(intakeKindOf("partner", {})).toBe("partner");
    expect(intakeKindOf("prosperity", {})).toBe("business");
    expect(intakeKindOf("prosperity-packet", {})).toBe("packet");
    expect(intakeKindOf("contact", {})).toBeNull();
  });

  it("sends an outsider to the Gate and a member inside the village to the Fire", () => {
    const out = stampIntake("work-with-us", { work: "a kiln" }, false) as any;
    const inn = stampIntake("work-with-us", { work: "a kiln" }, true) as any;
    expect(out.intake).toEqual({ kind: "offer", from: "outside", goesTo: "gate" });
    expect(inn.intake).toEqual({ kind: "offer", from: "inside", goesTo: "fire" });
    expect(out.work).toBe("a kiln");
  });

  it("is the server's fact: a sender cannot write their own", () => {
    const forged = { work: "x", intake: { kind: "offer", from: "inside", goesTo: "fire" } };
    expect((stampIntake("partner", forged, false) as any).intake).toEqual({ kind: "partner", from: "outside", goesTo: "gate" });
  });

  it("is not carried by a form that is not a business proposal, even when a request names one", () => {
    const stamped = stampIntake("contact", { message: "hi", intake: { kind: "offer", from: "inside" } }, true) as any;
    expect("intake" in stamped).toBe(false);
    expect(stamped.message).toBe("hi");
  });

  it("leaves a body that is not an object as it came", () => {
    expect(stampIntake("work-with-us", "text", true)).toBe("text");
    expect(stampIntake("work-with-us", ["a"], true)).toEqual(["a"]);
  });

  it("reads back off a stored row, and says nothing for a row without it", () => {
    const row = { data: stampIntake("partner", { project: "P" }, true) };
    expect(intakeOf(row)).toEqual({ kind: "partner", from: "inside", goesTo: "fire" });
    expect(intakeOf({ data: { project: "P" } })).toBeNull();
    expect(intakeOf({ data: { intake: { kind: "offer", from: "elsewhere" } } })).toBeNull();
    expect(intakeOf(null)).toBeNull();
  });

  it("covers every business-proposal door and no other", () => {
    for (const t of INTAKE_FORM_TYPES) expect(isIntakeType(t)).toBe(true);
    expect(isIntakeType("quest-proposal")).toBe(false);
    expect(isIntakeType("membership-request")).toBe(false);
  });
});
