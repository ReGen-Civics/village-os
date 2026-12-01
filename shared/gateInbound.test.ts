import { describe, expect, it } from "vitest";
import { acceptedOnItsPage, adminsOnly, formIdOf, formRefOf, inboundTabOf, INBOUND_TABS, INBOUND_TYPES, nextInboundStep, onBoard } from "./gateInbound";
import { kindOfRef } from "./applicationReview";

describe("the Gate's inbound tabs (the lead, 30 Nov 2026)", () => {
  it("puts each form in one tab, Investors for admins and founders only", () => {
    const all = INBOUND_TABS.flatMap((t) => INBOUND_TYPES[t]);
    expect(new Set(all).size).toBe(all.length);
    expect(INBOUND_TYPES.questions).toEqual(["prosperity-packet", "contact", "partner", "visit-inquiry"]);
    expect(inboundTabOf("membership-508")).toBe("joining");
    expect(inboundTabOf("investor-interest")).toBe("investors");
    expect(inboundTabOf("work-with-us")).toBeNull();
    expect(INBOUND_TABS.filter(adminsOnly)).toEqual(["investors"]);
  });

  it("moves one step at a time, and an acceptance that admits a member or opens the investor page stays on the form's page", () => {
    expect(nextInboundStep("contact", "new")).toBe("reviewing");
    expect(nextInboundStep("contact", "reviewing")).toBe("in-conversation");
    expect(nextInboundStep("contact", "in-conversation")).toBe("accepted");
    expect(nextInboundStep("contact", "accepted")).toBeNull();
    expect(nextInboundStep("contact", "declined")).toBeNull();
    for (const t of ["membership-508", "membership-request", "investor-interest", "investor"]) {
      expect(acceptedOnItsPage(t)).toBe(true);
      expect(nextInboundStep(t, "in-conversation")).toBeNull();
      expect(nextInboundStep(t, "new")).toBe("reviewing");
    }
  });

  it("keeps only forms still waiting on the board", () => {
    expect(["new", "reviewing", "in-conversation", "accepted", "declined", ""].map(onBoard)).toEqual([true, true, true, false, false, false]);
  });

  it("names a form's card `sub-<id>`, which is never an application ref", () => {
    const ref = formRefOf("1764500000000-ab12c");
    expect(ref).toBe("sub-1764500000000-ab12c");
    expect(formIdOf(ref)).toBe("1764500000000-ab12c");
    expect(kindOfRef(ref)).toBeNull();
    for (const bad of ["op-x1234", "sa-abcd", "sub-", "sub-a b", 7, null]) expect(formIdOf(bad)).toBeNull();
  });
});
