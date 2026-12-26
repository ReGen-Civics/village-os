import { describe, expect, it } from "vitest";
import { renewalQuestion, renewalRisk, type RenewalFacts, type RenewalMoon } from "./renewalPay";

/** An invented calendar: moons of thirty days, each invoice due two days before its moon ends. */
const moon = (firstDay: string, lastDay: string, dueOn: string, over: Partial<RenewalMoon> = {}): RenewalMoon => ({ firstDay, lastDay, dueOn, running: false, invoiceIn: false, ...over });
const FIRST = moon("2037-02-06", "2037-03-07", "2037-03-05", { invoiceIn: true });
const SECOND = moon("2037-03-08", "2037-04-06", "2037-04-04", { running: true });
const THIRD = moon("2037-04-07", "2037-05-06", "2037-05-04");
const PAST = { ...SECOND, running: false };
const OPEN = { ...THIRD, running: true };

const facts = (over: Partial<RenewalFacts> = {}): RenewalFacts => ({ name: "Ana", roles: ["Cook"], only: true, today: "2037-03-23", begins: null, heldFrom: "2036-10-01", moons: [FIRST, SECOND], ...over });
const lost = (over: Partial<RenewalFacts>) => {
  const r = renewalRisk(facts(over));
  return r && { days: r.days, endsOn: r.endsOn, acceptBy: r.acceptBy };
};

describe("what accepting a renewal would leave off an invoice (23 Dec 2026)", () => {
  it("counts the days of this moon before today, and names both edges of the time when none is lost", () => {
    expect(lost({})).toEqual({ days: 15, endsOn: "2037-03-23", acceptBy: "2037-04-07" });
    expect(lost({ today: "2037-04-06" })).toEqual({ days: 29, endsOn: "2037-04-06", acceptBy: "2037-04-07" });
    // The present agreement began inside this moon: only its own days can be lost, and none on its first day.
    expect(lost({ heldFrom: "2037-03-20" })?.days).toBe(3);
    expect(lost({ heldFrom: "2037-03-23" })).toBeNull();
  });

  it("NO DAY OF THE CALENDAR IS SAFE WHILE THE INVOICE IS MISSING: on the next moon's first day the whole moon is at stake", () => {
    expect(lost({ today: "2037-04-07", moons: [PAST, OPEN] })).toEqual({ days: 30, endsOn: "2037-04-07", acceptBy: "2037-04-07" });
    // Two days on, the moon now open loses days as well, so no single day makes it whole.
    expect(lost({ today: "2037-04-09", moons: [PAST, OPEN] })).toEqual({ days: 30, endsOn: "2037-04-09", acceptBy: null });
  });

  it("asks nothing once the invoice is in, and again only for days of the next moon", () => {
    expect(lost({ moons: [FIRST, { ...SECOND, invoiceIn: true }] })).toBeNull();
    const paid = { ...PAST, invoiceIn: true };
    expect(lost({ today: "2037-04-07", moons: [paid, OPEN] })).toBeNull();
    expect(lost({ today: "2037-04-09", moons: [paid, OPEN] })).toEqual({ days: 2, endsOn: "2037-04-09", acceptBy: "2037-05-07" });
  });

  it("accepted ahead of its first day: asked when the invoice is due that day or later, not when it is due before", () => {
    expect(lost({ begins: "2037-04-04" })).toEqual({ days: 27, endsOn: "2037-04-04", acceptBy: "2037-04-07" });
    expect(lost({ begins: "2037-04-05" })).toBeNull();
    expect(lost({ begins: "2037-04-07", moons: [SECOND, THIRD] })).toBeNull();
    // An invoice already overdue is not expected by itself: the moon before is asked about.
    expect(lost({ today: "2037-04-09", begins: "2037-04-12", moons: [PAST, OPEN] })?.days).toBe(30);
    // A first day gone by means today.
    expect(lost({ begins: "2037-03-01" })?.endsOn).toBe("2037-03-23");
  });
});

describe("an invoice sent and not approved yet can still be sent back (24 Dec 2026)", () => {
  const sent = (m: RenewalMoon): RenewalMoon => ({ ...m, sent: true });
  const at = (over: Partial<RenewalFacts>) => {
    const r = renewalRisk(facts(over));
    return r && { moon: r.moon.firstDay, sent: r.sent, days: r.days, acceptBy: r.acceptBy, also: r.also };
  };

  it("is asked about until it is approved, with the same days and the same last day", () => {
    expect(at({ moons: [FIRST, sent(SECOND)] })).toEqual({ moon: "2037-03-08", sent: true, days: 15, acceptBy: "2037-04-07", also: undefined });
    // On the next moon's first day, the one day that is safe by the calendar, the whole of the last moon is at stake.
    expect(at({ today: "2037-04-07", moons: [sent(PAST), OPEN] })).toEqual({ moon: "2037-03-08", sent: true, days: 30, acceptBy: "2037-04-07", also: undefined });
    // CONTROL: approved, and nothing is asked.
    expect(at({ today: "2037-04-07", moons: [{ ...PAST, invoiceIn: true }, OPEN] })).toBeNull();
    // Not sent says nothing of the kind.
    expect(renewalRisk(facts())).not.toHaveProperty("sent");
  });

  it("two days later this moon's days are lost for certain, and the last moon's stand beside them", () => {
    const both = { today: "2037-04-09", moons: [sent(PAST), OPEN] as const };
    expect(at(both)).toEqual({ moon: "2037-04-07", sent: undefined, days: 2, acceptBy: "2037-05-07", also: { running: false, days: 30 } });
    // Somebody who sent this moon's and not the last one's.
    expect(at({ today: "2037-05-06", moons: [PAST, sent(OPEN)] })).toEqual({ moon: "2037-03-08", sent: undefined, days: 30, acceptBy: "2037-05-07", also: { running: true, days: 29 } });
    expect(at({ today: "2037-05-06", moons: [sent(PAST), sent(OPEN)] })).toEqual({ moon: "2037-04-07", sent: true, days: 29, acceptBy: "2037-05-07", also: { running: false, days: 30 } });
    // CONTROL: with last moon's approved, this moon's question is what it always was.
    expect(at({ ...both, moons: [{ ...PAST, invoiceIn: true }, OPEN] })).toEqual({ moon: "2037-04-07", sent: undefined, days: 2, acceptBy: "2037-05-07", also: undefined });
  });

  it("accepted ahead of its first day: an approval due before that day is expected by then, and one overdue is not", () => {
    const ahead = (approvalDue: string) => at({ today: "2037-03-28", begins: "2037-04-04", moons: [FIRST, { ...sent(SECOND), dueOn: approvalDue }] });
    expect(ahead("2037-04-03")).toBeNull();
    expect(ahead("2037-04-04")).toMatchObject({ sent: true, days: 27, acceptBy: "2037-04-07" });
    expect(ahead("2037-03-27")).toMatchObject({ sent: true, days: 27 });
  });

  const says = (over: Partial<RenewalFacts>) => renewalQuestion(renewalRisk(facts(over))!);
  it("in words of its own: today, on the next moon's first day, ahead of its first day, and before a vote", () => {
    expect(says({ moons: [FIRST, sent(SECOND)] })).toBe(
      "Ana holds this role now. Ana's invoice for this moon is sent and not approved yet. Accepting ends the present agreement today, and if that invoice is sent back, the 15 days before today could not be on it again. " +
        "Wait until it is approved, then accept by 7 April, and no day is lost.",
    );
    expect(says({ today: "2037-04-07", moons: [sent(PAST), OPEN] })).toBe(
      "Ana holds this role now. Ana's invoice for the moon from 8 March to 6 April is sent and not approved yet. Accepting ends the present agreement today, and if that invoice is sent back, none of those days could be on it again. " +
        "Wait until it is approved, then accept by 7 April, and no day is lost.",
    );
    expect(says({ begins: "2037-04-04", moons: [FIRST, sent(SECOND)] })).toBe(
      "Ana holds this role now. Ana's invoice for the moon from 8 March to 6 April is sent and not approved yet. Accepting ends the present agreement on 4 April. If that invoice is not approved before then and is sent back, the 27 days before 4 April could not be on it again. " +
        "Wait until it is approved, then accept by 7 April, and no day is lost.",
    );
    expect(says({ begins: "2037-04-02", vote: true, moons: [FIRST, sent(SECOND)] })).toBe(
      "Ana holds this role now. Ana's invoice for the moon from 8 March to 6 April is sent and not approved yet. If the village says yes, the present agreement ends on 2 April at the earliest. If that invoice is not approved before then and is sent back, the 25 days before 2 April could not be on it again. " +
        "Wait until it is approved.",
    );
  });

  it("beside another, both said in one question, and one thing to wait for", () => {
    const both = " Wait until both are approved, then accept by 7 May, and no day is lost.";
    expect(says({ today: "2037-04-09", moons: [sent(PAST), OPEN] })).toBe(
      "Ana holds this role now. Accepting ends the present agreement today, and Ana's invoice for this moon has not been sent, so the 2 days before today would not be on it. " +
        `Last moon's is sent and not approved yet: if it is sent back, 30 days could not be on it again.${both}`,
    );
    expect(says({ today: "2037-05-06", moons: [PAST, sent(OPEN)] })).toMatch(new RegExp(`has not been sent, so none of those days would be on it\\. This moon's is sent and not approved yet: if it is sent back, 29 days could not be on it again\\.${both}$`));
    expect(says({ today: "2037-04-09", heldFrom: "2037-04-06", moons: [sent(PAST), OPEN] })).toContain("if it is sent back, one day could not be on it again.");
    // Before a vote no last day is named.
    expect(says({ today: "2037-04-09", begins: "2037-04-19", vote: true, moons: [{ ...sent(PAST), dueOn: "2037-04-20" }, OPEN] })).toMatch(/ Last moon's is sent and not approved yet: if it is sent back, 30 days could not be on it again\. Wait until both are approved\.$/);
  });
});

describe("the question, in words", () => {
  const says = (over: Partial<RenewalFacts>) => renewalQuestion(renewalRisk(facts(over))!);

  it("today, in this moon", () => {
    expect(says({})).toBe(
      "Ana holds this role now. Accepting ends the present agreement today, and Ana's invoice for this moon has not been sent, so the 15 days before today would not be on it. " +
        "Wait until that invoice is in and approved (due by 4 April), then accept by 7 April, when the next moon begins, and no day is lost.",
    );
  });

  it("ahead of its first day, before a vote, and with last moon's invoice missing", () => {
    expect(says({ begins: "2037-04-04" })).toMatch(/on 4 April, and Ana's invoice for the moon from 8 March to 6 April has not been sent\. If it is not in before then, the 27 days before 4 April would not be on it\./);
    expect(says({ begins: "2037-04-02", vote: true })).toMatch(/^Ana holds this role now\. If the village says yes, the present agreement ends on 2 April at the earliest, .* Wait until that invoice is in and approved \(due by 4 April\)\.$/);
    expect(says({ today: "2037-04-09", moons: [PAST, OPEN] })).toMatch(/for the moon from 8 March to 6 April has not been sent, so none of those days would be on it\. Wait until that invoice is in and approved \(due by 4 April\)\.$/);
  });

  it("names the roles when the application names more than the one they hold, and says one day as one", () => {
    expect(says({ roles: ["Cook", "Baker"], only: false })).toMatch(/^Ana holds Cook and Baker now\./);
    expect(says({ heldFrom: "2037-03-22" })).toContain("so the day before today would not be on it");
  });
});
