/**
 * The crowdpool's letters (tasks.md ENGINE-7): one stable key per letter, a retried send is a duplicate, the
 * shortlist letter names the preference, every letter carries the disclaimer.
 *
 * The fake post office below keeps the one property of the real one these tests lean on: a second row under a key
 * it already holds answers `duplicate` and sends nothing (server/lib/comms/postOffice.ts, `ledgerKey` and the
 * unique index on `comms_messages`). Everything else about the post office is its own suite's.
 */
import { describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import {
  CROWDPOOL_LETTERS,
  DEFAULT_CROWDPOOL_DISCLAIMER,
  crowdpoolLetter,
  crowdpoolMailKey,
  sendCrowdpoolLetter,
  villageMoment,
  type CrowdpoolLetterInput,
  type LetterDetails,
} from "./crowdpoolMail";

function fakePostOffice() {
  const sent: OutgoingEmail[] = [];
  const keys = new Set<string>();
  return {
    sent,
    async postEmail(e: OutgoingEmail): Promise<PostResult> {
      if (keys.has(e.idempotencyKey)) return { status: "duplicate", messageId: null };
      keys.add(e.idempotencyKey);
      sent.push(e);
      return { status: "sent", messageId: `m-${sent.length}` };
    },
  };
}

const CONFIRM_BY = new Date("2027-03-15T20:00:00Z");

const base = (details: LetterDetails, over: Partial<CrowdpoolLetterInput> = {}): CrowdpoolLetterInput => ({
  scope: "off-1",
  details,
  to: { email: "someone@examples.invalid", name: "Ada Person" },
  villageName: "Test Village",
  campaignTitle: "Founding",
  link: "https://village.example/crowdpool/offer/off-1",
  timeZone: "America/Costa_Rica",
  disclaimer: { text: "Crowdpooling here is for co-founders. Investors use the investor route.", investorUrl: "https://village.example/invest" },
  ...over,
});

const EVERY: LetterDetails[] = [
  { event: "receipt", editableUntil: "2027-02-01" },
  { event: "shortlisted", lotLabel: "C1", preferenceRank: 2 },
  { event: "waitlisted", position: 3, reason: "Two offers ranked this lot first." },
  { event: "declined", reason: "The role is already filled.", alternative: "Offer the kitchen role instead." },
  { event: "accepted", confirmBy: CONFIRM_BY },
  { event: "reminder", mark: "7", confirmBy: CONFIRM_BY },
  { event: "lapsed", closedAt: CONFIRM_BY },
  { event: "place-offered", confirmBy: CONFIRM_BY },
  { event: "reconfirm", changes: ["Your lot's minimum changed."] },
  { event: "behind", deliveryId: "dl-9", partLabel: "The tractor", dueOn: "2027-04-01" },
  { event: "offers-open", emailKey: "ek-1" },
];

describe("a crowdpool letter's key", () => {
  it("is cp:<offer>:<event>, with the mark after when one offer can hold more than one", () => {
    expect(crowdpoolMailKey("off-1", "accepted")).toBe("cp:off-1:accepted");
    expect(crowdpoolMailKey("off-1", "reminder", "12")).toBe("cp:off-1:reminder:12");
    expect(crowdpoolLetter(base({ event: "behind", deliveryId: "dl-9", partLabel: "x", dueOn: "2027-04-01" })).idempotencyKey).toBe("cp:off-1:behind:dl-9");
  });

  it("refuses an id that could forge another key, so no two letters can share one by accident", () => {
    expect(() => crowdpoolMailKey("off:1", "accepted")).toThrow();
    expect(() => crowdpoolMailKey("off-1", "reminder", "7:x")).toThrow();
    expect(() => crowdpoolMailKey("", "accepted")).toThrow();
  });

  it("is the same for the same facts and different for every event, so each letter sends once and only once", () => {
    const keys = EVERY.map((d) => crowdpoolLetter(base(d)).idempotencyKey);
    expect(new Set(keys).size).toBe(EVERY.length);
    // Built again from the same facts, at another moment: the same keys.
    expect(EVERY.map((d) => crowdpoolLetter(base(d)).idempotencyKey)).toEqual(keys);
    // Every event the module knows is covered by this table.
    expect(new Set(EVERY.map((d) => d.event))).toEqual(new Set(CROWDPOOL_LETTERS));
  });

  it("tells the three reminders apart", () => {
    const k = (mark: "7" | "12" | "last") => crowdpoolLetter(base({ event: "reminder", mark, confirmBy: CONFIRM_BY })).idempotencyKey;
    expect(new Set([k("7"), k("12"), k("last")]).size).toBe(3);
  });
});

describe("sending a letter", () => {
  it("sends once: a retried send is the post office's duplicate and nothing goes twice", async () => {
    const po = fakePostOffice();
    const first = await sendCrowdpoolLetter(po, base({ event: "accepted", confirmBy: CONFIRM_BY }));
    const again = await sendCrowdpoolLetter(po, base({ event: "accepted", confirmBy: CONFIRM_BY }));
    expect(first.status).toBe("sent");
    expect(again.status).toBe("duplicate");
    expect(po.sent).toHaveLength(1);
  });

  it("sends nothing to a blank address and says so", async () => {
    const po = fakePostOffice();
    const r = await sendCrowdpoolLetter(po, base({ event: "accepted", confirmBy: CONFIRM_BY }, { to: { email: "   " } }));
    expect(r.status).toBe("skipped");
    expect(po.sent).toHaveLength(0);
  });

  it("is essential mail about the person's own offer, with the crowdpool as its origin", () => {
    const e = crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" }));
    expect(e.kind).toBe("essential");
    expect(e.origin).toBe("crowdpool.receipt");
  });
});

describe("what a letter says", () => {
  it("carries the village's disclaimer and its investor route at the foot of every letter", () => {
    for (const d of EVERY) {
      const e = crowdpoolLetter(base(d));
      const paras = e.text.split("\n\n");
      expect(paras[paras.length - 1], d.event).toContain("Crowdpooling here is for co-founders. Investors use the investor route.");
      expect(paras[paras.length - 1], d.event).toContain("https://village.example/invest");
      expect(e.html, d.event).toContain("Crowdpooling here is for co-founders.");
    }
  });

  it("falls back to the platform's neutral words when the village wrote none, so no letter goes without it", () => {
    for (const d of EVERY) {
      const e = crowdpoolLetter(base(d, { disclaimer: { text: "  ", investorUrl: null } }));
      expect(e.text.endsWith(DEFAULT_CROWDPOOL_DISCLAIMER), d.event).toBe(true);
    }
  });

  it("never links an investor route that is not https", () => {
    const e = crowdpoolLetter(base({ event: "accepted", confirmBy: CONFIRM_BY }, { disclaimer: { text: null, investorUrl: "javascript:alert(1)" } }));
    expect(e.text).not.toContain("javascript:");
  });

  it("names the preference rank the shortlisted lot answers", () => {
    expect(crowdpoolLetter(base({ event: "shortlisted", lotLabel: "C1", preferenceRank: 2 })).text).toContain("It holds C1, your second choice.");
    expect(crowdpoolLetter(base({ event: "shortlisted", lotLabel: "C1", preferenceRank: 1 })).text).toContain("your first choice");
    // No rank (a seat, or a steward's assignment off the list): the lot alone, and no invented rank.
    const none = crowdpoolLetter(base({ event: "shortlisted", lotLabel: "C1", preferenceRank: null })).text;
    expect(none).toContain("It holds C1.");
    expect(none).not.toContain("choice");
  });

  it("names the confirm-by moment in the village's zone, with the zone said", () => {
    const e = crowdpoolLetter(base({ event: "accepted", confirmBy: CONFIRM_BY }));
    // 20:00 UTC is 14:00 in Costa Rica (UTC-6, no daylight time).
    expect(e.text).toContain("15 March 2027");
    expect(e.text).toContain("14:00");
    expect(e.text).toContain("(America/Costa_Rica)");
    expect(villageMoment(CONFIRM_BY, "Not/AZone")).toContain("(UTC)");
  });

  it("gives the waitlist position and the steward's reason, and a decline its reason and one alternative", () => {
    const w = crowdpoolLetter(base({ event: "waitlisted", position: 3, reason: "Two offers ranked this lot first." })).text;
    expect(w).toContain("number 3 in line");
    expect(w).toContain("Two offers ranked this lot first.");
    const d = crowdpoolLetter(base({ event: "declined", reason: "The role is already filled.", alternative: "Offer the kitchen role instead." })).text;
    expect(d).toContain("The role is already filled.");
    expect(d).toContain("Offer the kitchen role instead.");
  });

  it("escapes what a person or steward typed, so nothing they wrote becomes markup", () => {
    const e = crowdpoolLetter(base({ event: "declined", reason: "<script>x</script>", alternative: "<b>y</b>" }));
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;");
  });

  it("greets by the first name, and never by an address", () => {
    expect(crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" })).text.startsWith("Hello Ada,")).toBe(true);
    expect(crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" }, { to: { email: "a@b.c", name: "a@b.c" } })).text.startsWith("Hello,")).toBe(true);
  });

  it("says place, never seat, in every letter (constitution III.1)", () => {
    for (const d of EVERY) expect(crowdpoolLetter(base(d)).text.toLowerCase(), d.event).not.toMatch(/\bseats?\b/);
  });
});
