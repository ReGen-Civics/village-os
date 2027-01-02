/**
 * The applicant's offer trail (shared/offerTrail.ts, the lead's 59a): newest first, who is "you" or "us", replies saved
 * together are one entry, and what waits on whom comes from where each changed setting stands.
 */
import { describe, expect, it } from "vitest";
import { offerTrailOf, type TrailInput } from "./offerTrail";
import type { CounterOffer } from "./counterOffer";

const base = (co: CounterOffer | null, states: TrailInput["states"] = []): TrailInput => ({
  sentAt: "2026-12-01T10:00:00.000Z",
  proposed: [{ label: "Commitment for Ops", to: "40%" }],
  asNow: false,
  co,
  label: (key, roleId) => (roleId ? `${key} for ${roleId}` : String(key)),
  value: (key, _roleId, raw) => (raw == null ? null : key === "commitment" ? `${raw}%` : raw),
  states,
  open: true,
});

describe("the applicant's offer trail", () => {
  it("before any counter-offer: their proposal alone, waiting on nobody's reply", () => {
    const t = offerTrailOf(base(null));
    expect(t.items).toEqual([{ at: "2026-12-01T10:00:00.000Z", who: "you", kind: "proposed", lines: [{ label: "Commitment for Ops", to: "40%" }] }]);
    expect(t).toMatchObject({ countered: false, agreed: false, onYou: [], onUs: [] });
    expect(offerTrailOf({ ...base(null), asNow: true }).items[0].asNow).toBe(true);
  });

  it("our offers and their replies, newest first; replies saved together are one entry; no person anywhere", () => {
    const co: CounterOffer = {
      revisions: [{ n: 1, at: "2026-12-02T10:00:00.000Z", byId: "u-x", by: "TEST Decider", changes: [{ key: "rhythm", from: "weekly", to: "monthly" }, { key: "commitment", from: "40", to: "60" }] }],
      replies: {
        rhythm: { choice: "talk", note: "TEST fortnightly?", rev: 1, at: "2026-12-03T10:00:00.000Z" },
        commitment: { choice: "accept", note: "", rev: 1, at: "2026-12-03T10:00:00.000Z" },
      },
      roles: {
        revisions: [{ n: 1, at: "2026-12-02T12:00:00.000Z", byId: "u-x", by: "TEST Decider", changes: [{ roleId: "ops", key: "price", from: null, to: "5000" }] }],
        replies: { "ops:price": { choice: "accept", note: "", rev: 1, at: "2026-12-04T10:00:00.000Z" } },
      },
    };
    const t = offerTrailOf(base(co, [{ label: "rhythm", state: "talk" }, { label: "commitment", state: "accept" }, { label: "price for ops", state: "accept" }]));
    expect(t.items.map((i) => [i.who, i.kind, i.at])).toEqual([
      ["you", "answered", "2026-12-04T10:00:00.000Z"],
      ["you", "answered", "2026-12-03T10:00:00.000Z"],
      ["us", "offered", "2026-12-02T12:00:00.000Z"],
      ["us", "offered", "2026-12-02T10:00:00.000Z"],
      ["you", "proposed", "2026-12-01T10:00:00.000Z"],
    ]);
    // In the settings' own order, as the applicant's page lists them.
    expect(t.items[1].lines).toEqual([{ label: "rhythm", choice: "talk", note: "TEST fortnightly?" }, { label: "commitment", choice: "accept", note: "" }]);
    expect(t.items[3].lines).toEqual([{ label: "rhythm", from: "weekly", to: "monthly" }, { label: "commitment", from: "40%", to: "60%" }]);
    expect(t.items[0].lines).toEqual([{ label: "price for ops", choice: "accept", note: "" }]);
    expect(JSON.stringify(t)).not.toContain("TEST Decider");
    expect(JSON.stringify(t)).not.toContain("u-x");
    expect(t).toMatchObject({ countered: true, agreed: false, onYou: [], onUs: ["rhythm"] });
  });

  it("agreed only when we offered and nothing waits on either side", () => {
    const co: CounterOffer = { revisions: [{ n: 1, at: "2026-12-02T10:00:00.000Z", byId: "u-x", by: "x", changes: [{ key: "term", from: null, to: "One season" }] }], replies: {} };
    expect(offerTrailOf(base(co, [{ label: "term", state: "waiting" }]))).toMatchObject({ agreed: false, onYou: ["term"] });
    expect(offerTrailOf(base(co, [{ label: "term", state: "accept" }]))).toMatchObject({ agreed: true, onYou: [], onUs: [] });
  });
});
