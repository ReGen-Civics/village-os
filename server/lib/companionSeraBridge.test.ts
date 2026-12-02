/**
 * The poll, the outcome return and the chat, with the repositories replaced by
 * a small in-memory village. Ids are made up.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SeraCompanionItemRecord, SeraCompanionLink, SeraOutcomeUpsert } from "./companionSera";

const state = vi.hoisted(() => ({
  cursor: null as string | null,
  items: [] as any[],
  companions: [] as any[],
  decided: [] as any[],
  links: {} as Record<string, string>,
  roles: new Set<string>(),
}));

vi.mock("../repos/companions", () => ({
  itemsByExternalRef: async (_p: unknown, _o: string, ref: string) => state.items.filter((i) => i.externalRef === ref),
  activeScopeCompanionsOutside: async (_p: unknown, _s: string, id: string) => state.companions.filter((c) => c.scope === "role" && c.scopeId === id),
  decideItem: async (_p: unknown, id: string, from: string[], to: string) => {
    const it = state.items.find((i) => i.id === id);
    if (!it || !from.includes(it.status)) return false;
    it.status = to;
    return true;
  },
  recentlyDecidedItems: async () => state.decided,
  updateCompanion: async (_p: unknown, id: string, patch: { name?: string }) => {
    const c = state.companions.find((x) => x.id === id);
    if (c && patch.name) c.name = patch.name;
  },
}));
vi.mock("../repos/memberTaskFeedback", () => ({
  companionPollCursor: async () => state.cursor,
  setCompanionPollCursor: async (_p: unknown, iso: string) => {
    state.cursor = iso;
  },
}));
vi.mock("../repos/companionSeraStore", () => ({
  roleLinks: async () => state.links,
  ourRoleIds: async () => state.roles,
  roleNames: async () => new Map([["village-role", "Water Steward"]]),
  seraRoleIdFor: async (_p: unknown, id: string) => (id === "village-role" ? "11111111-2222-3333-4444-555555555555" : null),
}));

import { chatViaSera, forgetToldForTest, outcomeOf, runCompanionPoll, sendOutcomes, syncCompanionNames } from "./companionSeraBridge";

const ROLE_PAGE = "11111111-2222-3333-4444-555555555555";
const T = (n: number) => `2026-12-01T10:0${n}:00Z`;

const rec = (over: Partial<SeraCompanionItemRecord> = {}): SeraCompanionItemRecord => ({
  id: "rec-1",
  updated_at: T(1),
  status: "Open",
  item_type: "Question",
  scope: "Role",
  scope_ref: ROLE_PAGE,
  title: "Will you take this on?",
  source_quote: "It was said in the circle.",
  source_ref: "task-9",
  ...over,
});

function linkOf(records: SeraCompanionItemRecord[], outcomes: SeraOutcomeUpsert[] = []): SeraCompanionLink {
  return {
    connected: true,
    listItems: async () => records,
    upsertOutcome: async (o) => {
      outcomes.push(o);
      return { ok: true };
    },
    chat: async () => null,
  };
}

/** A land double that stores like landItem does: one item per dedupe key. */
const fakeLand = vi.fn(async (_env: any, c: any, input: any) => {
  const dup = state.items.find((i) => i.dedupeKey === input.dedupeKey);
  if (dup) return { ok: true as const, outcome: "duplicate" as const, item: dup };
  const item = { id: `i${state.items.length + 1}`, companionId: c.id, externalRef: input.externalRef, dedupeKey: input.dedupeKey, status: "open", origin: input.origin };
  state.items.push(item);
  return { ok: true as const, outcome: "stored" as const, item };
});

const env: any = { pool: {} };
const poll = (link: SeraCompanionLink, now = "2026-12-02T00:00:00Z") => runCompanionPoll({ env, link, land: fakeLand as any, now: () => new Date(now) });

beforeEach(() => {
  Object.assign(state, { cursor: null, items: [], decided: [], links: {}, roles: new Set(["village-role"]) });
  state.links = { [ROLE_PAGE.replace(/-/g, "")]: "village-role" };
  state.companions = [
    { id: "c-sera", scope: "role", scopeId: "village-role", provider: "saberra", status: "active" },
    { id: "c-guide", scope: "role", scopeId: "village-role", provider: "village", status: "active" },
    { id: "c-rest", scope: "role", scopeId: "village-role", provider: "saberra", status: "resting" },
  ];
  fakeLand.mockClear();
  forgetToldForTest();
});

describe("the poll", () => {
  it("does nothing when not connected", async () => {
    const r = await poll({ connected: false, listItems: async () => { throw new Error("no"); }, upsertOutcome: async () => ({ ok: false }), chat: async () => null });
    expect(r.status).toBe("not connected");
    expect(fakeLand).not.toHaveBeenCalled();
  });

  it("lands an Open record on the active saberra companion only, with origin sera and the record id as externalRef", async () => {
    const r = await poll(linkOf([rec()]));
    expect(r.landed).toBe(1);
    expect(fakeLand).toHaveBeenCalledTimes(1);
    const [, c, input] = fakeLand.mock.calls[0];
    expect(c.id).toBe("c-sera");
    expect(input).toMatchObject({ origin: "sera", externalRef: "rec-1", type: "question" });
    expect(state.cursor).toBe(T(1));
  });

  it("is idempotent: the same record twice lands once", async () => {
    await poll(linkOf([rec()]));
    const again = await poll(linkOf([rec()]));
    expect(again.landed).toBe(0);
    expect(again.already).toBe(1);
    expect(state.items).toHaveLength(1);
  });

  it("withdraws what a Withdrawn record landed while it is undecided, and leaves a decided one alone", async () => {
    await poll(linkOf([rec()]));
    const w = await poll(linkOf([rec({ status: "Withdrawn", updated_at: T(2) })]));
    expect(w.withdrawn).toBe(1);
    expect(state.items[0].status).toBe("withdrawn");

    state.items = [{ id: "d1", externalRef: "rec-2", status: "confirmed" }];
    const sup = await poll(linkOf([rec({ id: "rec-2", status: "Superseded", updated_at: T(3) })]));
    expect(sup.withdrawn).toBe(0);
    expect(state.items[0].status).toBe("confirmed");
  });

  it("refuses a record with no source, and moves the cursor past it", async () => {
    const r = await poll(linkOf([rec({ source_quote: null })]));
    expect(r.refused).toBe(1);
    expect(fakeLand).not.toHaveBeenCalled();
    expect(state.cursor).toBe(T(1));
  });

  it("skips a role with no saberra companion, and holds the cursor back for a retry", async () => {
    state.companions = [{ id: "c-guide", scope: "role", scopeId: "village-role", provider: "village", status: "active" }];
    const r = await poll(linkOf([rec({ updated_at: T(1) }), rec({ id: "rec-2", status: "Withdrawn", updated_at: T(5) })]));
    expect(r.landed).toBe(0);
    expect(r.held).toBe(1);
    expect(state.cursor).toBe(T(1));
  });

  it("holds a record naming a role the village cannot place, but only for a week", async () => {
    const odd = rec({ scope_ref: "99999999-aaaa-bbbb-cccc-dddddddddddd" });
    await poll(linkOf([odd]));
    expect(state.cursor).toBe(T(1));
    state.cursor = "2026-11-01T00:00:00Z";
    await poll(linkOf([{ ...odd, updated_at: "2026-11-05T00:00:00Z" }]), "2026-12-20T00:00:00Z");
    expect(state.cursor).toBe("2026-11-05T00:00:00Z");
  });
});

describe("placing by the Hub card's External Ref", () => {
  it("lands a record whose page id no one linked when its scope_external_ref is one of our role ids", async () => {
    state.links = {};
    const r = rec({ scope_ref: "99999999-aaaa-bbbb-cccc-dddddddddddd", scope_external_ref: "village-role" });
    await poll(linkOf([r]));
    expect(state.items.map((i) => i.companionId)).toEqual(["c-sera"]);
  });

  it("still holds a record whose External Ref is not one of ours", async () => {
    state.links = {};
    await poll(linkOf([rec({ scope_ref: "99999999-aaaa-bbbb-cccc-dddddddddddd", scope_external_ref: "someone-elses-role" })]));
    expect(state.items).toHaveLength(0);
  });
});

describe("the outcome return", () => {
  const decided = (over: any = {}) => ({ id: "i1", origin: "sera", externalRef: "rec-1", status: "declined", answer: null, editedFields: null, outcomeRef: null, ...over });

  it("maps each decided status and carries the record id, never a member id", () => {
    expect(outcomeOf(decided())).toEqual({ companion_item_id: "rec-1", outcome: "declined" });
    expect(outcomeOf(decided({ status: "answered", answer: "Yes, Thursday." }))).toEqual({ companion_item_id: "rec-1", outcome: "answered", answer: "Yes, Thursday." });
    expect(outcomeOf(decided({ status: "confirmed", outcomeRef: "wallet_transfer:t1" }))).toEqual({ companion_item_id: "rec-1", outcome: "confirmed", outcome_kind: "wallet_transfer" });
    expect(outcomeOf(decided({ status: "confirmed", editedFields: ["subject"] }))?.outcome).toBe("edited_then_confirmed");
    expect(outcomeOf(decided({ status: "expired" }))?.outcome).toBe("expired");
    expect(outcomeOf(decided({ origin: "maia" }))).toBeNull();
    expect(outcomeOf(decided({ status: "withdrawn" }))).toBeNull();
  });

  it("sends decided items once per process, and retries one the service did not take", async () => {
    state.decided = [decided()];
    const sent: SeraOutcomeUpsert[] = [];
    expect(await sendOutcomes({} as any, linkOf([], sent))).toBe(1);
    expect(await sendOutcomes({} as any, linkOf([], sent))).toBe(0);
    expect(sent).toHaveLength(1);

    forgetToldForTest();
    const refusing = { ...linkOf([]), upsertOutcome: async () => ({ ok: false }) };
    expect(await sendOutcomes({} as any, refusing)).toBe(0);
    expect(await sendOutcomes({} as any, linkOf([], sent))).toBe(1);
  });

  it("the poll sends outcomes after it lands", async () => {
    state.decided = [decided()];
    const sent: SeraOutcomeUpsert[] = [];
    const r = await poll(linkOf([], sent));
    expect(r.outcomes).toBe(1);
    expect(sent[0]).toMatchObject({ companion_item_id: "rec-1", outcome: "declined" });
  });
});

describe("the chat", () => {
  const role = { scope: "role" as const, scopeId: "village-role", provider: "saberra" as const };
  const talk = (reply: string | null): SeraCompanionLink => ({ ...linkOf([]), chat: async () => (reply === null ? null : { reply_text: reply, proposed_items: [] }) });

  it("answers through the service for a saberra role companion, scoped by the service role id", async () => {
    const seen: any[] = [];
    const link = {
      ...linkOf([]),
      chat: async (req: any) => {
        seen.push(req);
        return { reply_text: "  It holds the budget.  ", proposed_items: [] };
      },
    };
    expect(await chatViaSera({} as any, link, role, "what do you hold", [])).toBe("It holds the budget.");
    expect(seen[0]).toMatchObject({ scope: "Role", scope_ref: ROLE_PAGE });
  });

  it("names a role with no page id on record by our own id, for the service to place by the Hub card's External Ref", async () => {
    const seen: any[] = [];
    const link = { ...linkOf([]), chat: async (req: any) => { seen.push(req); return null; } };
    expect(await chatViaSera({} as any, link, { ...role, scopeId: "untied" }, "hi", [])).toBeNull();
    expect(seen[0]).toMatchObject({ scope: "Role", scope_ref: "untied" });
  });

  it("answers null, so the village guide answers, when the service is silent, or the companion is not a saberra role companion", async () => {
    expect(await chatViaSera({} as any, talk(null), role, "hi", [])).toBeNull();
    expect(await chatViaSera({} as any, talk("x"), { ...role, provider: "village" }, "hi", [])).toBeNull();
    expect(await chatViaSera({} as any, talk("x"), { ...role, scope: "personal" as any }, "hi", [])).toBeNull();
    expect(await chatViaSera({} as any, { ...talk("x"), connected: false }, role, "hi", [])).toBeNull();
  });
});

describe("naming a role companion after its card's companion", () => {
  const withIds = (ids: { id: string; externalRef: string | null; agentName: string | null }[]): SeraCompanionLink => ({ ...linkOf([]), roleIdentities: async () => ids });
  it("names a saberra companion that still carries its role's name, and leaves the rest", async () => {
    state.companions = [
      { id: "c-sera", scope: "role", scopeId: "village-role", provider: "saberra", status: "active", name: "Water Steward" },
      { id: "c-guide", scope: "role", scopeId: "village-role", provider: "village", status: "active", name: "Water Steward" },
      { id: "c-mine", scope: "role", scopeId: "village-role", provider: "saberra", status: "active", name: "Rivulet" },
    ];
    const n = await syncCompanionNames({} as any, withIds([{ id: ROLE_PAGE, externalRef: null, agentName: "Mesa" }]));
    expect(n).toBe(1);
    expect(state.companions.map((c) => c.name)).toEqual(["Mesa", "Water Steward", "Rivulet"]);
  });
  it("places a card by its External Ref, skips a placeholder name, and is quiet without the method", async () => {
    state.links = {};
    state.companions = [{ id: "c-sera", scope: "role", scopeId: "village-role", provider: "saberra", status: "active", name: "Water Steward" }];
    expect(await syncCompanionNames({} as any, withIds([{ id: "99999999-aaaa-bbbb-cccc-dddddddddddd", externalRef: "village-role", agentName: "Draft" }]))).toBe(0);
    expect(await syncCompanionNames({} as any, withIds([{ id: "99999999-aaaa-bbbb-cccc-dddddddddddd", externalRef: "village-role", agentName: "Ceiba" }]))).toBe(1);
    expect(state.companions[0].name).toBe("Ceiba");
    expect(await syncCompanionNames({} as any, linkOf([]))).toBe(0);
  });
});
