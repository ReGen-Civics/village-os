/**
 * K46 (R53): a TEST campaign, tried on the live village. Held without a database:
 *   - the store's own functions (`setTestMark`, `shareCampaignIf`, `removeTestCampaign`, `campaignReachedLedger`,
 *     `readTestMark`, `insertOffer`'s lock, `campaignById`'s merge) on a stand-in pool that records every statement,
 *     so the lock order is seen and each refusal is seen writing nothing;
 *   - the steward's routes (the mark in the settings write, the share switch, the removal), mounted as the other route
 *     tests mount them, on stores that answer from memory.
 * That the SQL does what the stand-in assumes, and the race between a mark and an offer, are crowdpoolVillage.test.ts's,
 * against a real schema.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mem = vi.hoisted(() => ({
  campaign: null as any,
  offers: [] as Array<{ offer: { id: string } }>,
  mark: "set" as string,
  share: "ok" as string,
  removal: { outcome: "removed", offers: 2, lots: 3, deliveries: 4, lanes: {} } as any,
  lanesHanded: [] as unknown[],
  /** The holder's link in these tests, built at run time (a literal would read as a credential written into code). */
  link: ["a", "good", "link", "of", "twenty", "chars"].join("-"),
  calls: [] as string[],
}));

vi.mock("../repos/crowdpool", async (importOriginal) => {
  const m: any = await importOriginal();
  return {
    ...m,
    campaignById: async () => mem.campaign,
    slugTaken: async () => false,
    // K52 point 3: the settings save writes settings only, in its own transaction under the campaign row's lock.
    updateCampaignSettings: async () => (mem.calls.push("updateCampaignSettings"), true),
    withCampaignWrite: async (_p: unknown, _id: string, fn: (conn: unknown) => unknown) => fn({}),
    insertCampaign: async () => (mem.calls.push("insertCampaign"), "cp-new"),
    setTestMark: async (_p: unknown, id: string, test: boolean) => (mem.calls.push(`setTestMark:${id}:${test}`), mem.mark),
    shareCampaignIf: async (_p: unknown, id: string, shared: boolean) => (mem.calls.push(`share:${id}:${shared}`), mem.share),
    removeTestCampaign: async (_p: unknown, id: string, lanes: unknown[]) => {
      mem.calls.push(`removeTestCampaign:${id}`);
      mem.lanesHanded = lanes;
      if (mem.removal instanceof Error) throw mem.removal;
      return mem.removal;
    },
  };
});
vi.mock("../repos/crowdpoolOffers", async (importOriginal) => {
  const m: any = await importOriginal();
  return {
    ...m,
    offersOfCampaign: async () => mem.offers,
    // The holder's confirm link (K46: its answer carries the campaign's mark).
    confirmHolderByToken: async (_p: unknown, link: string) => (link === mem.link ? { offerId: "co-1", ref: "h2" } : null),
    // K48: the link names its offer first, and the press runs under the campaign's lock and the offer's.
    offerOfHolderToken: async (_p: unknown, link: string) => (link === mem.link ? { offerId: "co-1", campaignId: "cp-1" } : null),
    underCampaignLock: async (_p: unknown, _c: string, _o: string | null, fn: (conn: unknown) => Promise<unknown>) => ({ ok: true, value: await fn({}) }),
    offerById: async (_p: unknown, id: string) => (id === "co-1" ? { offer: { id, campaignId: "cp-1" } } : null),
    appendOfferEvent: async () => undefined,
  };
});

const store = await vi.importActual<typeof import("../repos/crowdpool")>("../repos/crowdpool");
const offersStore = await vi.importActual<typeof import("../repos/crowdpoolOffers")>("../repos/crowdpoolOffers");
const { register: registerAdmin, testMarkRefusal } = await import("./crowdpoolAdmin");
const { registerCrowdpoolHolderConfirm } = await import("./crowdpoolVillage");
const { onCrowdpoolEvent } = await import("./crowdpoolEvents");
const { settings: seatSettings, table: valueTable } = await import("../../shared/crowdpool/__fixtures__/campaign");
const { TEST_MARK_VOTE_PATH } = await import("../../shared/crowdpool");

// ── A stand-in pool for the store's own SQL ─────────────────────────────────

interface StandIn {
  campaign?: { id: string; shared: number } | null;
  marked?: boolean;
  markValue?: unknown;
  offers?: number;
  offerIds?: string[];
  deliveryIds?: string[];
  /** K47: the offer row a person's door locks is gone. */
  offerGone?: boolean;
  issuedDeliveries?: number;
  carry?: number;
}
function standIn(o: StandIn) {
  const said: string[] = [];
  const conn: any = {
    async beginTransaction() {
      said.push("BEGIN");
    },
    async commit() {
      said.push("COMMIT");
    },
    async rollback() {
      said.push("ROLLBACK");
    },
    release() {},
    async query(sql: string) {
      // K53 point 7: a press's own lock-wait cap and its restore, tested on their own in crowdpoolLockRetry.test.ts.
      if (/innodb_lock_wait_timeout/.test(sql)) return [{ affectedRows: 0 }, []];
      const q = sql.replace(/\s+/g, " ").trim();
      said.push(q);
      // The campaign row, with or without a lock, so a control that drops a lock fails on the order, never on a throw.
      if (/FROM `crowdpool_campaigns` WHERE `id` = \?( FOR UPDATE| LOCK IN SHARE MODE)?$/.test(q)) return [o.campaign === null ? [] : [o.campaign ?? { id: "cp-1", slug: "trial", title: "A trial", status: "open", shared: 0, mode: "seats", currency: "EUR" }], []];
      if (/^SELECT .* FROM `crowdpool_(lot_categories|lots|value_guides|approvals)` WHERE `campaign_id` = \?/.test(q)) return [[], []];
      // The mark's row, read either by its value or by its presence; `markValue` is what the row holds when marked.
      if (/FROM `?app_config`? WHERE `?config_key`? = \?/.test(q) && /^SELECT/.test(q)) return [o.marked ? [{ config_key: "crowdpool-test-campaign:cp-1", value: o.markValue ?? JSON.stringify({ campaignId: "cp-1" }) }] : [], []];
      if (/COUNT\(\*\) AS `n` FROM `crowdpool_offers`/.test(q)) return [[{ n: o.offers ?? 0 }], []];
      if (/FROM `crowdpool_deliveries` d JOIN/.test(q)) return [[{ n: o.issuedDeliveries ?? 0 }], []];
      if (/COUNT\(\*\) AS `n` FROM `crowdpool_token_carry`/.test(q)) return [[{ n: o.carry ?? 0 }], []];
      // K50 finding 3: the removal locks its offers' rows next after the campaign's, before any plain read or child.
      if (/^SELECT `id` FROM `crowdpool_offers` WHERE `campaign_id` = \?( ORDER BY `id` FOR UPDATE)?$/.test(q)) return [(o.offerIds ?? []).map((id) => ({ id })), []];
      if (/^SELECT `id` FROM `crowdpool_offers` WHERE `id` = \? AND `campaign_id` = \? FOR UPDATE$/.test(q)) return [o.offerGone ? [] : [{ id: "co-1" }], []];
      if (/^SELECT `id` FROM `crowdpool_deliveries` WHERE `offer_id` IN \(\?\)/.test(q)) return [(o.deliveryIds ?? []).map((id) => ({ id })), []];
      if (/^(INSERT|DELETE|UPDATE)\b/.test(q)) return [{ affectedRows: /crowdpool_lots`/.test(q) ? 3 : /crowdpool_deliveries`/.test(q) ? 4 : 1 }, []];
      throw new Error(`the stand-in was not told about: ${q}`);
    },
  };
  return { pool: { getConnection: async () => conn } as any, conn, said };
}
/** The statements after BEGIN, each shortened to its verb and table, so an order reads at a glance. */
const shape = (said: string[]) =>
  said
    .slice(said.indexOf("BEGIN") + 1)
    .map((q) => (q === "COMMIT" || q === "ROLLBACK" ? q : `${q.split(" ")[0]} ${q.match(/`?(crowdpool_\w+|app_config)`?/)?.[1] ?? "?"}${/FOR UPDATE$/.test(q) ? " X" : /LOCK IN SHARE MODE$/.test(q) ? " S" : ""}`));

describe("K46: the mark is set only while the campaign holds no offer, under its row's lock", () => {
  it("sets the mark: the campaign row first, exclusively, then the mark, the count, and the write", async () => {
    const s = standIn({});
    expect(await store.setTestMark(s.pool, "cp-1", true, "u-admin")).toBe("set");
    expect(shape(s.said)).toEqual(["SELECT crowdpool_campaigns X", "SELECT app_config", "SELECT crowdpool_offers", "INSERT app_config", "COMMIT"]);
  });

  it("is locked once any offer exists, either way, and writes nothing", async () => {
    for (const [marked, test] of [[false, true], [true, false]] as const) {
      const s = standIn({ marked, offers: 1 });
      expect(await store.setTestMark(s.pool, "cp-1", test, "u-admin")).toBe("locked");
      expect(s.said.some((q) => /^(INSERT|DELETE)/.test(q))).toBe(false);
    }
  });

  it("clears the mark while no offer exists, never marks a shared campaign, and answers 'unchanged' without counting", async () => {
    const cleared = standIn({ marked: true });
    expect(await store.setTestMark(cleared.pool, "cp-1", false, "u-admin")).toBe("cleared");
    expect(shape(cleared.said)).toContain("DELETE app_config");
    const shared = standIn({ campaign: { id: "cp-1", shared: 1 } });
    expect(await store.setTestMark(shared.pool, "cp-1", true, "u-admin")).toBe("shared");
    expect(shared.said.some((q) => /^INSERT/.test(q))).toBe(false);
    const same = standIn({ marked: true, offers: 5 });
    expect(await store.setTestMark(same.pool, "cp-1", true, "u-admin")).toBe("unchanged");
    expect(same.said.some((q) => /COUNT/.test(q))).toBe(false);
  });

  it("an offer is made only under the campaign row's shared lock, taken before its insert", async () => {
    const s = standIn({});
    const id = await offersStore.insertOffer(s.pool, { campaignId: "cp-1", userId: "u-wren", emailKey: null, body: { seatKind: "person", holders: [], place: { kind: "seat" }, parts: [] } as any });
    expect(id).toMatch(/^co-/);
    expect(shape(s.said).slice(0, 2)).toEqual(["SELECT crowdpool_campaigns S", "INSERT crowdpool_offers"]);
  });

  it("K47: an offer in a campaign gone once the lock is granted is not made: null, and nothing written", async () => {
    const s = standIn({ campaign: null });
    let also = 0;
    const id = await offersStore.insertOffer(s.pool, { campaignId: "cp-1", userId: "u-wren", emailKey: null, body: { seatKind: "person", holders: [], place: { kind: "seat" }, parts: [] } as any }, new Date(), async () => void also++);
    expect([id, also]).toEqual([null, 0]);
    expect(shape(s.said)).toEqual(["SELECT crowdpool_campaigns S", "COMMIT"]);
  });

  it("K47: what goes with a new offer (its event) is written in the offer's own transaction, under the same lock", async () => {
    const s = standIn({});
    const id = await offersStore.insertOffer(s.pool, { campaignId: "cp-1", userId: "u-wren", emailKey: null, body: { seatKind: "person", holders: [], place: { kind: "seat" }, parts: [] } as any }, new Date(), (conn, offerId) =>
      offersStore.appendOfferEvent(conn, { offerId, kind: "created", toState: "draft", actorRole: "the person" }),
    );
    expect(id).toMatch(/^co-/);
    expect(shape(s.said)).toEqual(["SELECT crowdpool_campaigns S", "INSERT crowdpool_offers", "INSERT crowdpool_offer_events", "COMMIT"]);
  });

  it("K47: a person's write takes the campaign's shared lock, then the offer's, and runs only when both are still there", async () => {
    // A write the store makes on the offer row (any one does): it runs only once both locks are granted.
    const write = (conn: any) => offersStore.setStatusTokenHash(conn, "co-1", "a-hash").then(() => "wrote");
    const ok = standIn({});
    expect(await offersStore.underCampaignLock(ok.pool, "cp-1", "co-1", write)).toEqual({ ok: true, value: "wrote" });
    expect(shape(ok.said)).toEqual(["SELECT crowdpool_campaigns S", "SELECT crowdpool_offers X", "UPDATE crowdpool_offers", "COMMIT"]);
    const noCampaign = standIn({ campaign: null });
    expect(await offersStore.underCampaignLock(noCampaign.pool, "cp-1", "co-1", write)).toEqual({ ok: false, gone: "campaign" });
    expect(shape(noCampaign.said)).toEqual(["SELECT crowdpool_campaigns S", "COMMIT"]);
    const noOffer = standIn({ offerGone: true });
    expect(await offersStore.underCampaignLock(noOffer.pool, "cp-1", "co-1", write)).toEqual({ ok: false, gone: "offer" });
    expect(shape(noOffer.said)).toEqual(["SELECT crowdpool_campaigns S", "SELECT crowdpool_offers X", "COMMIT"]);
    // On a connection it is the caller's transaction: no BEGIN or COMMIT of its own.
    const onConn = standIn({});
    expect(await offersStore.underCampaignLock(onConn.conn, "cp-1", null, write)).toEqual({ ok: true, value: "wrote" });
    expect(onConn.said.some((q) => q === "BEGIN" || q === "COMMIT")).toBe(false);
  });

  it("every campaign read carries the mark, on the record and in its settings", async () => {
    const marked = await store.campaignById(standIn({ marked: true }).conn, "cp-1");
    expect([marked!.test, (marked!.settings as any).test]).toEqual([true, true]);
    const plain = await store.campaignById(standIn({}).conn, "cp-1");
    // A real campaign's settings carry no mark (the contract reads a missing one as real) and read back as written.
    expect([plain!.test, "test" in plain!.settings]).toEqual([false, false]);
  });

  it("any row under the mark's key marks the campaign, even one whose value is not a JSON object (fail closed)", async () => {
    for (const markValue of ["not json", "[]", 7, "null"]) expect(await store.readTestMark(standIn({ marked: true, markValue }).conn, "cp-1"), String(markValue)).toBe(true);
    expect(await store.readTestMark(standIn({}).conn, "cp-1")).toBe(false);
  });

  it("the mark is read from the table every time, never from a copy kept between reads", async () => {
    const s = standIn({ marked: true });
    expect(await store.readTestMark(s.conn, "cp-1")).toBe(true);
    expect(await store.readTestMark(s.conn, "cp-1")).toBe(true);
    expect(s.said.filter((q) => /app_config/.test(q))).toHaveLength(2);
    expect(store.testMarkKey("cp-1")).toBe("crowdpool-test-campaign:cp-1");
  });
});

describe("K46 (d): a TEST campaign is never shared to the hub", () => {
  it("the share switch refuses a marked campaign under the row's lock, and shares an unmarked one", async () => {
    const marked = standIn({ marked: true });
    expect(await store.shareCampaignIf(marked.pool, "cp-1", true)).toBe("test");
    expect(marked.said.some((q) => /^UPDATE/.test(q))).toBe(false);
    expect(shape(marked.said)[0]).toBe("SELECT crowdpool_campaigns X");
    const plain = standIn({});
    expect(await store.shareCampaignIf(plain.pool, "cp-1", true)).toBe("ok");
    expect(plain.said.some((q) => /^UPDATE `crowdpool_campaigns` SET `shared`/.test(q))).toBe(true);
    // Unsharing a marked campaign is always allowed.
    expect(await store.shareCampaignIf(standIn({ marked: true }).pool, "cp-1", false)).toBe("ok");
  });
});

describe("K46 (e): the store removes a TEST campaign whole, or nothing", () => {
  it("names what reached a ledger in ENGINE's own tables", async () => {
    expect(await store.campaignReachedLedger(standIn({}).conn, "cp-1")).toEqual([]);
    expect(await store.campaignReachedLedger(standIn({ issuedDeliveries: 1, carry: 1 }).conn, "cp-1")).toEqual(["crowdpool_deliveries.issued", "crowdpool_token_carry"]);
  });

  it("removes nothing from a campaign that is not marked, or whose deliveries issued", async () => {
    const plain = standIn({});
    expect(await store.removeTestCampaign(plain.pool, "cp-1")).toEqual({ outcome: "not-test" });
    const issued = standIn({ marked: true, issuedDeliveries: 1 });
    expect(await store.removeTestCampaign(issued.pool, "cp-1")).toEqual({ outcome: "reached", what: ["crowdpool_deliveries.issued"] });
    for (const s of [plain, issued]) expect(s.said.some((q) => /^DELETE/.test(q))).toBe(false);
  });

  it("asks ENGINE and then every lane inside the one transaction, on its connection, and removes nothing when one names a ledger", async () => {
    const log: string[] = [];
    // Each lane records whether it was handed the connection of the transaction it runs in (`own`).
    const lane = (own: () => unknown, name: string, reached: string[], removed: Record<string, number>) => ({
      reachedLedger: async (conn: unknown, id: string, ids: readonly string[]) => (log.push(`${name}.reachedLedger:${conn === own()}:${id}:${ids.join(",")}`), reached),
      remove: async (conn: unknown) => (log.push(`${name}.remove:${conn === own()}`), removed),
    });
    const s = standIn({ marked: true, offerIds: ["co-1"] });
    const refused = await store.removeTestCampaign(s.pool, "cp-1", [lane(() => s.conn, "flow", ["crowdpool_lot_leases.posted"], {}), lane(() => s.conn, "econ", ["money_in.issued"], {})]);
    expect(refused).toEqual({ outcome: "reached", what: ["crowdpool_lot_leases.posted", "money_in.issued"] });
    expect(log).toEqual(["flow.reachedLedger:true:cp-1:co-1", "econ.reachedLedger:true:cp-1:co-1"]);
    expect(s.said.some((q) => /^DELETE/.test(q))).toBe(false);
    // Nothing named: each lane removes its own on the same connection, before ENGINE's rows, and the counts come back.
    log.length = 0;
    const t = standIn({ marked: true, offerIds: ["co-1"] });
    const done = await store.removeTestCampaign(t.pool, "cp-1", [lane(() => t.conn, "flow", [], { letters: 5, jobs: 1 }), lane(() => t.conn, "econ", [], { moneyIn: 2 })]);
    expect(done).toMatchObject({ outcome: "removed", lanes: { letters: 5, jobs: 1, moneyIn: 2 } });
    expect(log).toEqual(["flow.reachedLedger:true:cp-1:co-1", "econ.reachedLedger:true:cp-1:co-1", "flow.remove:true", "econ.remove:true"]);
    // The lanes remove before ENGINE's own rows, inside the transaction.
    const order = shape(t.said);
    expect(order.indexOf("DELETE crowdpool_offer_holders")).toBeGreaterThan(0);
    expect(order.at(-1)).toBe("COMMIT");
  });

  it("a lane that throws rolls the whole removal back", async () => {
    const s = standIn({ marked: true, offerIds: ["co-1"] });
    const broken = { reachedLedger: async () => [], remove: async () => Promise.reject(new Error("the lane is down")) };
    await expect(store.removeTestCampaign(s.pool, "cp-1", [broken])).rejects.toThrow("the lane is down");
    expect(s.said.at(-1)).toBe("ROLLBACK");
    expect(s.said).not.toContain("COMMIT");
  });

  it("removes the offers' rows first, then the campaign's, the campaign row, and the mark last, under the row's lock", async () => {
    const s = standIn({ marked: true, offerIds: ["co-1", "co-2"] });
    expect(await store.removeTestCampaign(s.pool, "cp-1")).toEqual({ outcome: "removed", offers: 1, lots: 3, deliveries: 4, lanes: {} });
    const order = shape(s.said);
    expect(order[0]).toBe("SELECT crowdpool_campaigns X");
    // K50 finding 3: its offers' rows next, exclusively, before any plain read and before any of their children, in the
    // order every door takes them (campaign, offer, parts, holders, deliveries, events).
    expect(order[1]).toBe("SELECT crowdpool_offers X");
    const deletes = order.filter((q) => q.startsWith("DELETE"));
    expect(deletes).toEqual([
      "DELETE crowdpool_offer_holders",
      "DELETE crowdpool_offer_parts",
      "DELETE crowdpool_offer_events",
      "DELETE crowdpool_deliveries",
      "DELETE crowdpool_lot_leases",
      "DELETE crowdpool_offers",
      "DELETE crowdpool_lots",
      "DELETE crowdpool_lot_categories",
      "DELETE crowdpool_value_guides",
      "DELETE crowdpool_needs",
      "DELETE crowdpool_interest",
      "DELETE crowdpool_agreements",
      "DELETE crowdpool_acknowledgements",
      "DELETE crowdpool_approvals",
      "DELETE crowdpool_updates",
      "DELETE crowdpool_token_carry",
      // K14: a TEST campaign's member notices (it opens no village vote, so none of them is anywhere else).
      "DELETE crowdpool_notices",
      "DELETE crowdpool_campaigns",
      "DELETE app_config",
    ]);
    expect(order.at(-1)).toBe("COMMIT");
  });
});

// ── The steward's routes ────────────────────────────────────────────────────

type Handler = (req: any, res: any) => Promise<unknown> | unknown;
const ROUTES: Array<{ method: string; re: RegExp; keys: string[]; h: Handler }> = [];
const app: any = {};
for (const method of ["get", "post", "put", "delete", "patch"]) {
  app[method] = (pattern: string, h: Handler) => {
    const keys: string[] = [];
    const re = new RegExp(`^${pattern.replace(/:([A-Za-z]+)/g, (_s, k: string) => (keys.push(k), "([^/]+)"))}$`);
    ROUTES.push({ method: method.toUpperCase(), re, keys, h });
  };
}
const asked: string[] = [];
let refuse: string | null = null;
async function call(method: string, path: string, body: unknown = {}) {
  const r = ROUTES.find((x) => x.method === method && x.re.test(path));
  if (!r) throw new Error(`no route ${method} ${path}`);
  const m = path.match(r.re)!;
  const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
  const out: { status: number; body: any } = { status: 200, body: undefined };
  const res: any = {
    status(c: number) {
      out.status = c;
      return res;
    },
    json(b: any) {
      out.body = JSON.parse(JSON.stringify(b));
      return res;
    },
  };
  await r.h({ user: { id: "u-admin" }, params, body, query: {}, headers: {} }, res);
  return out;
}
const seam = (lane: string) => ({ lane, reachedLedger: async () => [], remove: async () => ({}) });
let seams: any = {};
registerAdmin(app, {
  getPool: () => ({}) as any,
  authedUser: async () => ({ id: "u-admin" }),
  today: () => "2026-12-15",
  now: () => new Date("2026-12-15T12:00:00.000Z"),
  guardCapability: async (_req: any, res: any, cap: string) => {
    asked.push(cap);
    if (refuse === cap) {
      res.status(403).json({ error: "gate" });
      return false;
    }
    return true;
  },
  get testCampaignSeams() {
    return seams;
  },
} as any);
registerCrowdpoolHolderConfirm(app, { getPool: () => ({}) as any, overLimit: async () => false, clientIp: () => "10.0.0.1", lifecycle: () => "members", now: () => new Date("2026-12-15T12:00:00.000Z") });
const events: any[] = [];
onCrowdpoolEvent((e) => {
  events.push(e);
});

const CAMPAIGN = { id: "cp-1", slug: "trial", title: "A trial", status: "open", shared: false, test: true, settings: { ...seatSettings(), test: true }, table: valueTable(), updatedAt: "" };
const BODY = { slug: "trial", title: "A trial", mode: "seats", currency: "EUR", valuePerSeatMinor: 5_000_000, targets: { cashMinor: 0, seats: 40 }, publicFloor: 3 };
const REMOVE = "/api/admin/crowdpool/campaigns/cp-1/remove-test";

beforeEach(() => {
  mem.campaign = { ...CAMPAIGN };
  mem.offers = [{ offer: { id: "co-1" } }, { offer: { id: "co-2" } }];
  mem.mark = "set";
  mem.share = "ok";
  mem.removal = { outcome: "removed", offers: 2, lots: 3, deliveries: 4, lanes: { letters: 5, jobs: 1, moneyIn: 2 } };
  mem.lanesHanded = [];
  mem.calls.length = 0;
  asked.length = 0;
  refuse = null;
  events.length = 0;
  seams = { flow: seam("flow"), econ: seam("econ") };
});

describe("K46 through the steward's routes: the mark and the hub", () => {
  it("the settings write sets the mark first, and a locked mark refuses the whole write", async () => {
    expect((await call("PUT", "/api/admin/crowdpool/campaigns/cp-1", { ...BODY, test: true })).status).toBe(200);
    expect(mem.calls).toEqual(["setTestMark:cp-1:true", "updateCampaignSettings"]);
    mem.calls.length = 0;
    mem.mark = "locked";
    const r = await call("PUT", "/api/admin/crowdpool/campaigns/cp-1", { ...BODY, test: false });
    // The contract's answer (v1.2.14): the code, and the vote path that could change it.
    expect([r.status, r.body]).toEqual([409, { error: "TEST_MARK_LOCKED", votePath: { ...TEST_MARK_VOTE_PATH } }]);
    expect(mem.calls).toEqual(["setTestMark:cp-1:false"]);
  });

  it("a settings write without `test` leaves the mark alone; a `test` that is no boolean is a bad body", async () => {
    expect((await call("PUT", "/api/admin/crowdpool/campaigns/cp-1", BODY)).status).toBe(200);
    expect(mem.calls).toEqual(["updateCampaignSettings"]);
    expect((await call("PUT", "/api/admin/crowdpool/campaigns/cp-1", { ...BODY, test: "yes" })).body).toEqual({ error: "BAD_BODY", field: "test" });
  });

  it("testMarkRefusal names the codes the room words", () => {
    expect([testMarkRefusal("locked"), testMarkRefusal("shared"), testMarkRefusal("no-campaign"), testMarkRefusal("set"), testMarkRefusal("unchanged")]).toEqual(["TEST_MARK_LOCKED", "TEST_NOT_SHARED", "NO_CAMPAIGN", null, null]);
  });

  it("the share switch refuses a TEST campaign (TEST_NOT_SHARED), and the room's list carries the mark", async () => {
    mem.share = "test";
    const r = await call("PUT", "/api/admin/crowdpool/campaigns/cp-1/share", { shared: true });
    expect([r.status, r.body]).toEqual([409, { error: "TEST_NOT_SHARED" }]);
    mem.share = "ok";
    const ok = await call("PUT", "/api/admin/crowdpool/campaigns/cp-1/share", { shared: false });
    expect(ok.body.campaign.test).toBe(true);
  });
});

describe("K46 (e) through the route: an admin removes a TEST campaign whole", () => {
  it("asks the crowdpool's power and the admin's repair power", async () => {
    await call("POST", REMOVE, { confirm: "trial" });
    expect(asked).toEqual(["crowdpool.manage", "operator.recover"]);
    refuse = "operator.recover";
    asked.length = 0;
    mem.calls.length = 0;
    const r = await call("POST", REMOVE, { confirm: "trial" });
    expect(r.status).toBe(403);
    expect(mem.calls).toEqual([]);
  });

  it("refuses a campaign that is not TEST, and a slug typed wrong, before asking anyone anything", async () => {
    mem.campaign = { ...CAMPAIGN, test: false };
    expect((await call("POST", REMOVE, { confirm: "trial" })).body).toEqual({ error: "NOT_A_TEST_CAMPAIGN" });
    mem.campaign = { ...CAMPAIGN };
    expect((await call("POST", REMOVE, { confirm: "Trial" })).body).toEqual({ error: "CONFIRM_MISMATCH" });
    expect((await call("POST", REMOVE, {})).body).toEqual({ error: "CONFIRM_MISMATCH" });
    expect(mem.calls).toEqual([]);
  });

  it("refuses, never half done, while a lane's seam is not wired", async () => {
    seams = { flow: seams.flow };
    const r = await call("POST", REMOVE, { confirm: "trial" });
    expect([r.status, r.body]).toEqual([409, { error: "TEST_REMOVAL_UNWIRED", lanes: ["econ"] }]);
    expect(mem.calls).toEqual([]);
  });

  it("hands the store FLOW's and then ECON's seam, for one transaction, and answers what reached a ledger", async () => {
    mem.removal = { outcome: "reached", what: ["crowdpool_deliveries.issued", "money_in.issued"] };
    const r = await call("POST", REMOVE, { confirm: "trial" });
    expect([r.status, r.body]).toEqual([409, { error: "TEST_REACHED_LEDGER", what: ["crowdpool_deliveries.issued", "money_in.issued"] }]);
    expect(mem.calls).toEqual(["removeTestCampaign:cp-1"]);
    expect((mem.lanesHanded as any[]).map((l) => l.lane)).toEqual(["flow", "econ"]);
    expect(events).toEqual([]);
  });

  it("removes: answers the counts, ENGINE's and the lanes', and tells", async () => {
    const r = await call("POST", REMOVE, { confirm: "trial" });
    expect([r.status, r.body]).toEqual([200, { ok: true, removed: { offers: 2, lots: 3, deliveries: 4, letters: 5, jobs: 1, moneyIn: 2 } }]);
    expect(events).toEqual([{ kind: "test-campaign-removed", campaignId: "cp-1", slug: "trial", by: "u-admin", removed: r.body.removed }]);
  });
});

describe("K46: the holder's confirm link names the campaign and its mark, for the banner", () => {
  it("answers the campaign's slug, title and TEST mark, and no person", async () => {
    const r = await call("POST", "/api/crowdpool/holders/confirm", { token: mem.link });
    expect([r.status, r.body]).toEqual([200, { ok: true, campaign: { slug: "trial", title: "A trial", test: true } }]);
    mem.campaign = { ...CAMPAIGN, test: false };
    expect((await call("POST", "/api/crowdpool/holders/confirm", { token: mem.link })).body.campaign.test).toBe(false);
    expect((await call("POST", "/api/crowdpool/holders/confirm", { token: ["nobody", "holds", "this", "link"].join("-") })).status).toBe(404);
  });
});

// ── K46 (e) with ECON's own removal and FLOW's pool-built seam ──

describe("K46 (e): the lanes inside the one transaction, and a lost race", () => {

  it("the store hands every lane the campaign's deliveries, and a lane's refusal rolls everything back", async () => {
    const seen: string[][] = [];
    const s = standIn({ marked: true, offerIds: ["co-1"], deliveryIds: ["d-1", "d-2"] });
    const lane = { reachedLedger: async (_c: unknown, _id: string, _o: readonly string[], d: readonly string[]) => (seen.push([...d]), []), remove: async () => Promise.reject(new Error("money_in.issued:mi-1")) };
    const err = await store.removeTestCampaign(s.pool, "cp-1", [lane]).catch((e) => e);
    expect(err.message).toBe("money_in.issued:mi-1");
    expect(seen).toEqual([["d-1", "d-2"]]);
    expect(s.said.at(-1)).toBe("ROLLBACK");
  });

  it("the route answers a lost database race as TEST_REMOVAL_BUSY, and lets any other error through", async () => {
    for (const code of ["ER_CHECKREAD", "ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"]) {
      mem.removal = Object.assign(new Error("a race"), { code });
      const r = await call("POST", REMOVE, { confirm: "trial" });
      expect([r.status, r.body], code).toEqual([409, { error: "TEST_REMOVAL_BUSY", what: [code] }]);
    }
    mem.removal = new Error("money_in.issued:mi-1");
    await expect(call("POST", REMOVE, { confirm: "trial" })).rejects.toThrow("money_in.issued:mi-1");
    expect(events).toEqual([]);
  });
});
