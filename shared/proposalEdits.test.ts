/**
 * THE RULES OF AN APPLICANT'S EDIT (shared/proposalEdits.ts), without a database. Each with a control.
 */
import { describe, expect, it } from "vitest";
import { canonical, changedKeys, changedSince, EDITS_MAX, EDIT_BEFORE_MAX, editEntry, editLock, keysAcross, readEdits, recordedAnswer, termsOf, withEdit } from "./proposalEdits";
import type { OpenProposalBody } from "./openProposals";

const body = (over: Partial<OpenProposalBody> = {}): OpenProposalBody => ({ roles: [{ roleId: "r-1", note: "I keep books." }], why: "Why.", aim: "Aim.", ...over });
const AT = new Date("2026-12-08T10:00:00Z");

describe("what changed", () => {
  it("the same value written in another order is the same", () => {
    expect(canonical({ a: 1, b: { c: 2, d: 3 } })).toBe(canonical({ b: { d: 3, c: 2 }, a: 1 }));
    // CONTROL: a different value is different.
    expect(canonical({ a: 1 })).not.toBe(canonical({ a: 2 }));
  });

  it("a file is the same file by its id, a voice note by its recordings", () => {
    const f = (id: string, name: string) => ({ id, kind: "pdf" as const, name, size: 1, sha256: "x" });
    expect(changedKeys(body({ files: [f("pf-1", "a.pdf")] }), body({ files: [f("pf-1", "renamed.pdf")] }))).toEqual([]);
    expect(changedKeys(body({ files: [f("pf-1", "a.pdf")] }), body({ files: [f("pf-2", "a.pdf")] }))).toEqual(["files"]);
    const v = (id: string) => ({ consent: true as const, notes: [{ id, kind: "webm" as const, seconds: 3, size: 1, sha256: "x" }], transcript: "" });
    expect(changedKeys(body({ voice: v("pv-1") }), body({ voice: v("pv-1") }))).toEqual([]);
    expect(changedKeys(body({ voice: v("pv-1") }), body({ voice: v("pv-2") }))).toEqual(["voice"]);
  });

  it("a role's early mark is the village's, not an answer: it is never a change", () => {
    expect(changedKeys(body(), body({ roles: [{ roleId: "r-1", note: "I keep books.", early: true }] }))).toEqual([]);
    expect(changedKeys(body(), body({ roles: [{ roleId: "r-1", note: "I teach books." }] }))).toEqual(["roles"]);
  });

  it("an entry names the changed answers in reading order, with what each said before", () => {
    const e = editEntry({ ...body(), name: "Ana" } as any, { ...body({ why: "New why.", selfKnowledge: "Projector." }), name: "Ana Lima" } as any, AT);
    expect(e).toEqual({ at: AT.toISOString(), keys: ["name", "why", "selfKnowledge"], before: { name: "Ana", why: "Why." } });
    // CONTROL: nothing changed, no entry.
    expect(editEntry(body(), body(), AT)).toBeNull();
  });

  it("the record keeps a file's name and the fact of a voice note: never bytes, a hash or a transcript", () => {
    expect(recordedAnswer("files", [{ id: "pf-1", kind: "pdf", name: "cv.pdf", size: 9, sha256: "abc" }])).toEqual([{ name: "cv.pdf" }]);
    expect(recordedAnswer("voice", { consent: true, notes: [], transcript: "my private words" })).toEqual({ voiceNote: true });
    expect(canonical(recordedAnswer("voice", { transcript: "my private words" }))).not.toContain("private");
  });

  it("an answer too long to keep is noted as long", () => {
    const e = editEntry(body({ why: "x".repeat(EDIT_BEFORE_MAX + 10) }), body({ why: "Short." }), AT);
    expect(e?.before.why).toEqual({ long: true });
  });
});

describe("the record", () => {
  it("reads tolerantly, drops what it cannot read, and keeps the last EDITS_MAX", () => {
    expect(readEdits(null)).toEqual([]);
    expect(readEdits([{ at: "nonsense", keys: ["why"] }, { at: AT.toISOString(), keys: ["why", "notAKey"], before: {} }])).toEqual([{ at: AT.toISOString(), keys: ["why"], before: {} }]);
    let rec: ReturnType<typeof readEdits> = [];
    for (let i = 0; i < EDITS_MAX + 5; i++) rec = withEdit(rec, { at: new Date(AT.getTime() + i * 1000).toISOString(), keys: ["why"], before: {} });
    expect(rec).toHaveLength(EDITS_MAX);
    expect(rec[0].at).toBe(new Date(AT.getTime() + 5 * 1000).toISOString());
  });

  it("marks for a reader only what changed after their last read; nothing for a first read", () => {
    const rec = [
      { at: "2026-12-01T00:00:00.000Z", keys: ["why" as const], before: {} },
      { at: "2026-12-05T00:00:00.000Z", keys: ["links" as const, "aim" as const], before: {} },
    ];
    expect(changedSince(rec, null)).toEqual([]);
    expect(keysAcross(changedSince(rec, new Date("2026-12-03T00:00:00Z")))).toEqual(["aim", "links"]);
    expect(keysAcross(changedSince(rec, new Date("2026-11-01T00:00:00Z")))).toEqual(["why", "aim", "links"]);
  });
});

describe("the roles applied for (lane C3)", () => {
  it("a role change is its own line, and the record keeps the roles before by name", () => {
    const e = editEntry(body(), body({ roles: [{ roleId: "r-2", note: "" }] }), new Date("2026-12-09T00:00:00Z"), (id) => (id === "r-1" ? "Lead Steward" : null));
    expect(e?.keys).toEqual(["appliedFor", "roles"]);
    expect(e?.before.appliedFor).toEqual(["Lead Steward"]);
    // A note changed on the same role is not a change of roles.
    expect(changedKeys(body(), body({ roles: [{ roleId: "r-1", note: "Other words." }] }))).toEqual(["roles"]);
    // A role no name is known for keeps its id.
    expect(editEntry(body(), body({ roles: [{ roleId: "r-2", note: "" }] }), new Date())?.before.appliedFor).toEqual(["r-1"]);
  });
});

describe("the locks", () => {
  it("the address and a full proposal's kind are held; the roles may change (lane C3)", () => {
    expect(editLock(body(), body({ roles: [{ roleId: "r-2", note: "" }] }), "a@example.test", "a@example.test")).toBeNull();
    expect(editLock(body(), body(), "b@example.test", "a@example.test")).toBe("address_fixed");
    expect(editLock(body(), body({ kind: "conversation" }), "a@example.test", "a@example.test")).toBe("kind_fixed");
    // A conversation may become the full proposal.
    expect(editLock(body({ kind: "conversation" }), body(), "a@example.test", "A@Example.test")).toBeNull();
  });

  it("terms change only through a counter-offer once one exists", () => {
    const offer = { revisions: [{ n: 1, at: "2026-12-01", byId: "u", by: "U", changes: [{ key: "rhythm" as const, from: "a", to: "b" }] }], replies: {} };
    expect(editLock(body({ counterOffer: offer }), body({ counterOffer: offer, rampUp: true }), "a@x.test", "a@x.test")).toBe("terms_in_offer");
    expect(editLock(body({ counterOffer: offer }), body({ counterOffer: offer, why: "Other words." }), "a@x.test", "a@x.test")).toBeNull();
    // CONTROL: with no counter-offer the same terms change freely.
    expect(editLock(body(), body({ rampUp: true }), "a@x.test", "a@x.test")).toBeNull();
    expect(termsOf(body())).not.toBe(termsOf(body({ rampUp: true })));
    // The roles are terms in a counter-offer: a swap on the same terms is still a change there (lane C3).
    expect(editLock(body({ counterOffer: offer }), body({ counterOffer: offer, roles: [{ roleId: "r-2", note: "" }] }), "a@x.test", "a@x.test")).toBe("terms_in_offer");
  });
});
