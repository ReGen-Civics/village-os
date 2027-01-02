/**
 * K35: the person's yes names the values they read, and an add-on is accepted only once it is valued. Held without a
 * database (lane E2E holds the baton):
 *   - the value version itself (`offerValueVersion`), what moves it and what does not;
 *   - the store's two locked writes (`moveOfferIf`, `acceptAddOnIf`) on a stand-in connection that records its SQL,
 *     so the order is seen: the offer's lock first, then the read the guard judges, and no write when it refuses;
 *   - the confirm route and the steward's agree route, mounted as crowdpoolVillage.test.ts mounts them, on stores
 *     that answer from memory. The real `moveOfferIf` and `acceptAddOnIf` run, on the stand-in connection, with the
 *     offer as it stands "once the lock is held" handed in, which is where a steward's write lands in a race.
 * K36: the yes re-runs the offer's own checks (the contract's `shortlistCheck`, ADV round 4), and on an accepted offer a
 * steward may change a counted part's value but never clear it. The same rig, with the store's `agreePartValueIf` on the
 * stand-in connection, which answers its UPDATE as VALUE_OPEN would.
 * K39 (ADV round 6): each value event is built from the offer read under the lock either side of its own write, with an
 * act id of its own (the agree and the second key alike); the yes takes its campaign row under a shared lock before the
 * offer's and judges the campaign read there; a 0 after acceptance is a clear.
 * That the store's SQL does what the stand-in assumes is crowdpoolVillage.test.ts's, against a real schema.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkOffer, inTier, OFFER_STATES, partValue, type Offer, type OfferPart } from "../../shared/crowdpool";
import { goods, role, cash, settings as seatSettings, table as valueTable } from "../../shared/crowdpool/__fixtures__/campaign";

type Rec = any;
const mem = vi.hoisted(() => ({
  offers: new Map<string, any>(),
  campaigns: new Map<string, any>(),
  /** The offer as the store's NEXT read under the lock returns it (once); null means "as it is now". */
  underLock: null as null | ((id: string) => any),
  /** K39 c: the campaign as the yes reads it under its shared lock; null means "as it is now". */
  campaignUnderLock: null as null | any,
  /** K39 a: run as a locked write returns, after its commit: another steward's write landing then. */
  afterCommit: null as null | (() => void),
  sql: [] as string[],
  logged: [] as Array<{ kind: string; partId?: string | null }>,
  /** K47: which row the person's door finds gone under its locks (a TEST campaign removed while it waited). */
  goneUnderLock: null as null | "campaign" | "offer",
  /** K50 findings 5 and 7: run after a read of the offer, and as the agreement is read: a removal landing then. */
  onOfferRead: null as null | (() => void),
  onAgreement: null as null | (() => void),
  noAgreement: false,
  /** K47: the stood-in writes a person's door made (replaceOfferBody, addOnPart, setHeld, setStatusTokenHash). */
  wrote: [] as string[],
}));

/** A connection with no `getConnection`, so the store runs on it directly; it records every statement. */
const conn = {
  async query(sql: string, args: unknown[] = []) {
    mem.sql.push(sql.replace(/\s+/g, " ").trim());
    // K47: the door's own two locks (`underCampaignLock`) find no row when the test says that row is gone.
    if (mem.goneUnderLock === "campaign" && /FROM `crowdpool_campaigns` WHERE `id` = \? LOCK IN SHARE MODE/.test(sql)) return [[], []];
    if (mem.goneUnderLock === "offer" && /FROM `crowdpool_offers` WHERE `id` = \? AND `campaign_id` = \? FOR UPDATE/.test(sql)) return [[], []];
    if (/FOR UPDATE|LOCK IN SHARE MODE/.test(sql)) return [[{ id: args[0] }], []];
    if (/^UPDATE `crowdpool_offers` SET/.test(sql)) {
      const [to] = args as [string];
      const id = args[args.length - 2] as string;
      const from = args[args.length - 1] as string;
      const rec = mem.offers.get(id);
      if (!rec || rec.offer.state !== from) return [{ affectedRows: 0 }, []];
      rec.offer.state = to;
      return [{ affectedRows: 1 }, []];
    }
    if (/^UPDATE `crowdpool_offer_parts` SET `agreed_value_minor` = \?/.test(sql)) {
      // As the store's WHERE answers it: never cash, VALUE_OPEN (no answered part of a confirmed-tier offer), and on a
      // clear VALUE_CLEARABLE (no counted part of an accepted offer).
      const [v, by, , offerId, partId] = args as [number | null, string | null, Date | null, string, string];
      const rec = mem.offers.get(offerId);
      const p = rec?.offer.parts.find((x: OfferPart) => x.id === partId);
      if (!p || p.kind === "cash" || (inTier(rec.offer.state, "confirmed") && p.addOn !== "pending")) return [{ affectedRows: 0 }, []];
      if (sql.includes(VALUE_CLEARABLE) && rec.offer.state === "accepted" && (p.addOn === undefined || p.addOn === "accepted")) return [{ affectedRows: 0 }, []];
      if (sql.includes(VALUE_NONZERO_CORE) && p.addOn === undefined) return [{ affectedRows: 0 }, []];
      p.agreedValueMinor = v;
      p.agreedBy = by;
      return [{ affectedRows: 1 }, []];
    }
    if (/^UPDATE `crowdpool_offer_parts` SET `agreed_value_minor` = `agreed_pending_minor`/.test(sql)) {
      // The second key, as its WHERE answers: the pending figure as keyed, from another holder, VALUE_OPEN, VALUE_CLEARABLE.
      const [by, , offerId, partId, v] = args as [string, Date, string, string, number];
      const rec = mem.offers.get(offerId);
      const p = rec?.offer.parts.find((x: OfferPart) => x.id === partId);
      const link = rec?.partLinks?.[partId];
      if (!p || !link || link.pendingValueMinor !== v || !link.pendingBy || link.pendingBy === by) return [{ affectedRows: 0 }, []];
      if (inTier(rec.offer.state, "confirmed") && p.addOn !== "pending") return [{ affectedRows: 0 }, []];
      if (sql.includes(VALUE_CLEARABLE) && rec.offer.state === "accepted" && (p.addOn === undefined || p.addOn === "accepted")) return [{ affectedRows: 0 }, []];
      if (sql.includes(VALUE_NONZERO_CORE) && p.addOn === undefined) return [{ affectedRows: 0 }, []];
      Object.assign(p, { agreedValueMinor: v, agreedBy: link.pendingBy, agreedSecondKeyBy: by });
      rec.partLinks[partId] = { ...link, pendingValueMinor: null, pendingBy: null };
      return [{ affectedRows: 1 }, []];
    }
    if (/^UPDATE `crowdpool_offer_parts` SET `agreed_pending_minor` = \?/.test(sql)) {
      // A proposal waiting for a second key, as its WHERE answers: never cash, VALUE_OPEN.
      const [v, by, offerId, partId] = args as [number, string, string, string];
      const rec = mem.offers.get(offerId);
      const p = rec?.offer.parts.find((x: OfferPart) => x.id === partId);
      if (!p || p.kind === "cash" || (inTier(rec.offer.state, "confirmed") && p.addOn !== "pending")) return [{ affectedRows: 0 }, []];
      rec.partLinks = { ...rec.partLinks, [partId]: { ...(rec.partLinks?.[partId] ?? {}), pendingValueMinor: v, pendingBy: by } };
      return [{ affectedRows: 1 }, []];
    }
    if (/^UPDATE `crowdpool_offer_parts` SET `add_on`/.test(sql)) {
      const [answer, , , offerId, partId] = args as [string, string, Date, string, string];
      const p = mem.offers.get(offerId)?.offer.parts.find((x: OfferPart) => x.id === partId);
      if (!p || p.addOn !== "pending") return [{ affectedRows: 0 }, []];
      p.addOn = answer;
      return [{ affectedRows: 1 }, []];
    }
    if (/^UPDATE `crowdpool_offers` o SET o\.`assigned_lot_id` = NULL/.test(sql)) {
      // K53 point 4, as the store's WHERE answers: a lot held of a category the offer is no longer in, or gone, is cleared.
      const rec = mem.offers.get(args[1] as string);
      const held = rec?.offer.place.kind === "lot" ? rec.offer.place.assignedLotId : null;
      if (!held) return [{ affectedRows: 0 }, []];
      const lot = mem.campaigns.get(rec.offer.campaignId)?.settings.lots.find((l: { id: string; categoryId: string }) => l.id === held);
      if (lot && lot.categoryId === rec.offer.place.categoryId) return [{ affectedRows: 0 }, []];
      rec.offer.place.assignedLotId = null;
      return [{ affectedRows: 1 }, []];
    }
    throw new Error(`the stand-in connection was not told about: ${sql}`);
  },
};

vi.mock("../repos/crowdpool", async (importOriginal) => {
  const m: any = await importOriginal();
  return {
    ...m,
    // K39 c: on the stand-in connection (the yes's own transaction) the campaign as it stands under the shared lock.
    campaignById: async (db: unknown, id: string) => (db === conn && mem.campaignUnderLock ? mem.campaignUnderLock : (mem.campaigns.get(id) ?? null)),
    acknowledgementOf: async (_db: unknown, who: { userId: string | null; emailKey: string | null }, textVersion: string) => ({
      personRef: who.userId ? `user:${who.userId}` : `addr:${who.emailKey}`,
      textVersion,
      at: "2026-12-01T00:00:00.000Z",
    }),
    currentAgreement: async () => {
      mem.onAgreement?.();
      return mem.noAgreement ? null : { id: "ag-1", version: 1, title: "Agreement", body: "The words.", contentHash: "hash-1" };
    },
  };
});

vi.mock("../repos/crowdpoolOffers", async (importOriginal) => {
  const m: any = await importOriginal();
  const copy = (r: any) => (r ? JSON.parse(JSON.stringify(r)) : null);
  // One read under the lock sees `underLock` (a write that landed before the lock was taken); every later read on the
  // same connection sees the store as it now stands, the write's own result included.
  const lockedRead = async (_c: unknown, id: string) => {
    mem.sql.push("READ");
    const once = mem.underLock;
    mem.underLock = null;
    return copy(once ? once(id) : mem.offers.get(id));
  };
  const thenCommit = async <T>(p: Promise<T>): Promise<T> => {
    const out = await p;
    mem.afterCommit?.();
    return out;
  };
  return {
    ...m,
    offerById: async (_db: unknown, id: string) => {
      const r = copy(mem.offers.get(id));
      mem.onOfferRead?.();
      return r;
    },
    // K52 point 1: a steward's press judges the offer among its rivals, before its lock and inside it.
    offersOfCampaign: async (_db: unknown, campaignId: string) => Array.from(mem.offers.values()).filter((r: any) => r.offer.campaignId === campaignId).map(copy),
    offerEvents: async () => [],
    deliveriesOfOffer: async () => [],
    appendOfferEvent: async (_db: unknown, e: { kind: string; partId?: string | null }) => {
      mem.logged.push({ kind: e.kind, partId: e.partId ?? null });
    },
    moveOfferIf: (_db: unknown, id: string, from: any, to: any, refuse: any, stamps: any, now: Date, _read: unknown, hold: any) => m.moveOfferIf(conn, id, from, to, refuse, stamps, now, lockedRead, hold),
    acceptAddOnIf: (_db: unknown, id: string, partId: string, by: string, refuse: any, now: Date) => m.acceptAddOnIf(conn, id, partId, by, refuse, now, lockedRead),
    answerAddOn: async (_db: unknown, id: string, partId: string, answer: string) => {
      const p = mem.offers.get(id)?.offer.parts.find((x: OfferPart) => x.id === partId);
      if (!p || p.addOn !== "pending") return false;
      p.addOn = answer;
      return true;
    },
    agreePartValueIf: (_db: unknown, id: string, partId: string, v: number | null, by: string, refuse: any, now: Date) => thenCommit(m.agreePartValueIf(conn, id, partId, v, by, refuse, now, lockedRead)),
    secondKeyPartValueIf: (_db: unknown, id: string, partId: string, v: number, by: string, refuse: any, now: Date) => thenCommit(m.secondKeyPartValueIf(conn, id, partId, v, by, refuse, now, lockedRead)),
    proposePartValue: (_db: unknown, id: string, partId: string, v: number, by: string) => m.proposePartValue(conn, id, partId, v, by),
    // K44 a: the person's doors land as the store would, so a control that drops a refusal fails on the door landing.
    moveOffer: (_db: unknown, ...a: any[]) => m.moveOffer(conn, ...a),
    setHeld: async () => (mem.wrote.push("setHeld"), true),
    setStatusTokenHash: async () => (mem.wrote.push("setStatusTokenHash"), true),
    holdersToAsk: async () => [],
    // K47: the person's doors' transaction, on the stand-in connection; `afterCommit` runs once it has committed.
    underCampaignLock: (_db: unknown, campaignId: string, offerId: string | null, fn: any) => thenCommit(m.underCampaignLock(conn, campaignId, offerId, fn)),
    replaceOfferBody: async (_db: unknown, id: string, body: any) => {
      mem.wrote.push("replaceOfferBody");
      const rec = mem.offers.get(id);
      if (!rec) return false;
      rec.offer.parts = body.parts;
      return true;
    },
    addOnPart: async (_db: unknown, id: string, part: any) => {
      mem.wrote.push("addOnPart");
      const rec = mem.offers.get(id);
      if (!rec) return false;
      rec.offer.parts.push({ ...part, addOn: "pending" });
      return true;
    },
  };
});

// K49: the steward's read carries the offer's member notices, and the person's edit or withdrawal ends a live one; this rig's offers have none.
vi.mock("../repos/crowdpoolNotices", async (importOriginal) => ({ ...(await importOriginal<any>()), noticesOfOffer: async () => [], liveNoticeOfOffer: async () => null }));

const { offerValueVersion } = await import("../repos/crowdpoolOffers");
// The store's own locked writes, never the stand-ins the routes are handed above.
const { moveOfferIf, acceptAddOnIf, agreePartValue, agreePartValueIf, secondKeyPartValue, secondKeyPartValueIf, VALUE_CLEARABLE, VALUE_NONZERO_CORE } = await vi.importActual<typeof import("../repos/crowdpoolOffers")>("../repos/crowdpoolOffers");
const { addOnAcceptRefusal, stewardMark, valueChangedEventOf, valueMoveBeforeConfirm, valueRequiredAfterAccept, valueWriteRefusal, register: registerAdmin } = await import("./crowdpoolAdmin");
const { cashAtZero, confirmCheckOf, confirmRefusal, register: registerVillage } = await import("./crowdpoolVillage");
const { onCrowdpoolEvent } = await import("./crowdpoolEvents");
const { lockCampaignShared } = await import("../repos/crowdpool");

const S = seatSettings();
const T = valueTable();
const NOW = new Date("2026-12-12T15:00:00.000Z");
const OFFER_ID = "off-1";
const SELF = { ref: "self", accountRef: "u-wren", verifiedEmail: true, hasAddress: true };

/** The ADV repro's offer: a role, and goods `g1` stated at 1,000,000 and agreed at 800,000. */
function theOffer(over: Partial<Offer> = {}, extra: OfferPart[] = []): Offer {
  return {
    id: OFFER_ID,
    campaignId: "camp",
    seatKind: "person",
    holders: [SELF],
    place: { kind: "seat" },
    parts: [role({ holderRef: "self" }), goods(10000, { holderRef: "self", agreedValueMinor: 800000, agreedBy: "u-steward" }), ...extra],
    state: "accepted",
    ...over,
  } as Offer;
}
function recOf(offer: Offer): Rec {
  return {
    offer,
    userId: "u-wren",
    emailKey: "wren@example.test",
    holders: [{ ref: "self", userId: "u-wren", name: "Wren", emailKey: "wren@example.test", verifiedAt: "2026-12-01T00:00:00.000Z" }],
    stateReason: null,
    stateAlternative: null,
    waitlistPosition: null,
    waitlistedAt: null,
    submittedAt: "2026-12-01T00:00:00.000Z",
    committedAt: "2026-12-01T00:00:00.000Z",
    completedAt: "2026-12-01T00:00:00.000Z",
    acceptedAt: "2026-12-11T00:00:00.000Z",
    confirmedAt: null,
    agreementTextId: null,
    agreementTextHash: null,
    held: [],
    showName: false,
    displayName: null,
    partLinks: {},
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}
const withPart = (o: Offer, id: string, over: Record<string, unknown>): Offer => ({ ...o, parts: o.parts.map((p) => (p.id === id ? ({ ...p, ...over } as OfferPart) : p)) });

// ── The routes, mounted as crowdpoolVillage.test.ts mounts them ─────────────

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
const USERS: Record<string, any> = {
  "u-wren": { id: "u-wren", name: "Wren Halloway", email: "wren@example.test", emailVerifiedAt: "2026-01-01T00:00:00.000Z", role: "member" },
  "u-steward": { id: "u-steward", name: "Sam Steward", email: "sam@example.test", emailVerifiedAt: "2026-01-01T00:00:00.000Z", role: "member" },
};
async function call(method: string, path: string, user: string, body: unknown = {}) {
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
  await r.h({ user: USERS[user], params, body, query: {}, headers: {} }, res);
  return out;
}
const common = { getPool: () => ({}) as any, authedUser: async (req: any) => req.user ?? null, today: () => "2026-12-12", now: () => NOW };
registerVillage(app, {
  ...common,
  verifiedAddress: async () => null,
  overLimit: async () => false,
  clientIp: () => "10.0.0.1",
  timezone: () => "America/Costa_Rica",
  instanceId: () => "inst-test",
  villageName: () => "A test village",
  origin: () => "https://village.example.test",
  roleCards: async (ids: readonly string[]) => new Map(ids.filter((id) => id === "role-a").map((id) => [id, { band: { amount: 3000, currency: "EUR", per: "month" }, commitmentMin: null }])),
});
registerAdmin(app, {
  ...common,
  userById: async (id: string) => USERS[id] ?? null,
  guardCapability: async (req: any, res: any) => {
    if (req.user?.id === "u-steward") return true;
    res.status(403).json({ error: "forbidden" });
    return false;
  },
});
const events: any[] = [];
onCrowdpoolEvent((e) => {
  events.push(e);
});

const CONFIRM = `/api/crowdpool/offers/${OFFER_ID}/confirm`;
const AGREE = (partId: string) => `/api/admin/crowdpool/offers/${OFFER_ID}/parts/${partId}/agree`;
const yes = (valueVersion?: unknown) => ({ agreementId: "ag-1", agreementHash: "hash-1", ...(valueVersion === undefined ? {} : { valueVersion }) });
const stateNow = () => mem.offers.get(OFFER_ID).offer.state;
const g1Now = () => mem.offers.get(OFFER_ID).offer.parts.find((p: OfferPart) => p.id === "g1").agreedValueMinor;

beforeEach(() => {
  mem.offers.clear();
  mem.campaigns.clear();
  mem.campaigns.set("camp", { id: "camp", slug: "camp", title: "The campaign", status: "open", settings: S, table: T, disclaimer: null, ackText: null, answerWithinDays: null });
  mem.underLock = null;
  mem.campaignUnderLock = null;
  mem.afterCommit = null;
  mem.goneUnderLock = null;
  mem.onOfferRead = null;
  mem.onAgreement = null;
  mem.noAgreement = false;
  mem.wrote.length = 0;
  mem.sql.length = 0;
  mem.logged.length = 0;
  events.length = 0;
});

describe("K35: the value version", () => {
  const o = theOffer();

  it("is the same for the same values, and a stable string", () => {
    expect(offerValueVersion(o, S, T)).toBe(offerValueVersion(theOffer(), S, T));
    expect(offerValueVersion(o, S, T)).toMatch(/^val-[0-9a-f]{32}$/);
  });

  it("moves when a steward lowers, clears or raises a figure", () => {
    const v = offerValueVersion(o, S, T);
    expect(partValue(o.parts[1], S, T)).toEqual({ valueMinor: 800000, agreed: true });
    expect(offerValueVersion(withPart(o, "g1", { agreedValueMinor: 200000 }), S, T)).not.toBe(v);
    expect(offerValueVersion(withPart(o, "g1", { agreedValueMinor: null, agreedBy: null }), S, T)).not.toBe(v);
    expect(offerValueVersion(withPart(o, "g1", { agreedValueMinor: 900000 }), S, T)).not.toBe(v);
  });

  it("moves when the person's own figure, an add-on's answer or the parts themselves change", () => {
    const v = offerValueVersion(o, S, T);
    expect(offerValueVersion(withPart(o, "g1", { statedValueMinor: 1100000 }), S, T)).not.toBe(v);
    const pending = theOffer({}, [goods(2000, { id: "g2", holderRef: "self", addOn: "pending" })]);
    expect(offerValueVersion(pending, S, T)).not.toBe(v);
    expect(offerValueVersion(withPart(pending, "g2", { addOn: "accepted" }), S, T)).not.toBe(offerValueVersion(pending, S, T));
  });

  it("does not move for who keyed a figure or when", () => {
    const v = offerValueVersion(o, S, T);
    expect(offerValueVersion(withPart(o, "g1", { agreedBy: "u-other" }), S, T)).toBe(v);
  });
});

describe("K35: the store's locked writes", () => {
  /** The store's read of the offer, recorded in the same log as the SQL, so the order is seen. */
  const read = (r: Rec | null) => async () => (mem.sql.push("READ"), r);

  it("a refused guard writes nothing, after the lock and the read", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const seen: Rec[] = [];
    const out = await moveOfferIf(conn as any, OFFER_ID, "accepted", "confirmed", (fresh) => (seen.push(fresh), "NO"), {}, NOW, read(recOf(theOffer())));
    expect(out).toEqual({ outcome: "refused", refusal: "NO" });
    expect(seen).toHaveLength(1);
    expect(mem.sql).toHaveLength(2);
    expect(mem.sql[0]).toMatch(/FOR UPDATE$/);
    expect(mem.sql[1]).toBe("READ");
    expect(stateNow()).toBe("accepted");
  });

  it("a passing guard moves the offer, the lock taken before the move", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const out = await moveOfferIf(conn as any, OFFER_ID, "accepted", "confirmed", () => null, {}, NOW, read(recOf(theOffer())));
    expect(out).toEqual({ outcome: "moved", held: null });
    expect(mem.sql.map((s) => s.split(" ")[0])).toEqual(["SELECT", "READ", "UPDATE"]);
    expect(stateNow()).toBe("confirmed");
  });

  it("the guard judges the offer as it stands under the lock, and an offer already moved is not moved", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const judged: number[] = [];
    await moveOfferIf(conn as any, OFFER_ID, "accepted", "confirmed", (fresh) => (judged.push((fresh.offer.parts[1] as any).agreedValueMinor), "NO"), {}, NOW, read(recOf(withPart(theOffer(), "g1", { agreedValueMinor: 200000 }))));
    expect(judged).toEqual([200000]);
    const moved = await moveOfferIf(conn as any, OFFER_ID, "accepted", "confirmed", () => null, {}, NOW, read(recOf(theOffer({ state: "confirmed" }))));
    expect(moved).toEqual({ outcome: "not-moved" });
  });

  it("an add-on refused under the lock is not answered", async () => {
    const o = theOffer({ state: "confirmed" }, [goods(2000, { id: "g2", holderRef: "self", addOn: "pending" })]);
    mem.offers.set(OFFER_ID, recOf(o));
    const out = await acceptAddOnIf(conn as any, OFFER_ID, "g2", "u-steward", () => "NO", NOW, read(recOf(o)));
    expect(out).toEqual({ ok: false, refusal: "NO" });
    expect(mem.sql.map((s) => s.split(" ")[0])).toEqual(["SELECT", "READ"]);
    expect(mem.offers.get(OFFER_ID).offer.parts[2].addOn).toBe("pending");
    const ok = await acceptAddOnIf(conn as any, OFFER_ID, "g2", "u-steward", () => null, NOW, read(recOf(o)));
    expect(ok).toEqual({ ok: true });
    expect(mem.sql.map((s) => s.split(" ")[0])).toEqual(["SELECT", "READ", "SELECT", "READ", "UPDATE"]);
    expect(mem.offers.get(OFFER_ID).offer.parts[2].addOn).toBe("accepted");
  });
});

describe("K35: an add-on is accepted only once it is valued", () => {
  const confirmed = (extra: OfferPart) => theOffer({ state: "confirmed" }, [extra]);

  it("the offer itself passes the contract, so every refusal below is the add-on's", () => {
    expect(checkOffer(theOffer(), S, T, "2026-12-12").ok).toBe(true);
  });

  it("refuses goods with no agreed value (VALUE_NOT_AGREED), and passes them once agreed", () => {
    const unvalued = confirmed(goods(2000, { id: "g2", holderRef: "self", addOn: "pending" }));
    expect(addOnAcceptRefusal(unvalued, "g2", S, T, "2026-12-12")).toEqual({ status: 409, code: "VALUE_NOT_AGREED", extra: { offer: OFFER_ID, parts: ["g2"] } });
    const valued = withPart(unvalued, "g2", { agreedValueMinor: 150000, agreedBy: "u-steward" });
    expect(addOnAcceptRefusal(valued, "g2", S, T, "2026-12-12")).toBeNull();
  });

  it("passes cash, which counts at face, and a role the contract prices", () => {
    expect(addOnAcceptRefusal(confirmed(cash(500, { id: "c2", addOn: "pending" })), "c2", S, T, "2026-12-12")).toBeNull();
    expect(addOnAcceptRefusal(confirmed(role({ id: "r2", holderRef: "self", addOn: "pending" })), "r2", S, T, "2026-12-12")).toBeNull();
  });

  it("still refuses an add-on the offer would fail with (OFFER_REFUSED)", () => {
    const bad = confirmed(goods(2000, { id: "g2", holderRef: "self", addOn: "pending", statedValueMinor: -5 }));
    expect(addOnAcceptRefusal(bad, "g2", S, T, "2026-12-12")?.code).toBe("OFFER_REFUSED");
  });
});

/** K39 a: an act id is a fresh UUID per committed write. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The goods part g1 as a letter names it. */
const G1 = { kind: "equipment", unit: "tractor", roleId: null };

describe("K35 and W21: a moved figure before the yes is told", () => {
  it("is the part's figure before and after, before the confirmed tier, and nothing otherwise", () => {
    const o = theOffer();
    const lower = withPart(o, "g1", { agreedValueMinor: 200000 });
    expect(valueMoveBeforeConfirm(o, lower, "g1", S, T)).toEqual({ partId: "g1", part: G1, fromMinor: 800000, toMinor: 200000 });
    expect(valueMoveBeforeConfirm(o, withPart(o, "g1", { agreedBy: "u-other" }), "g1", S, T)).toBeNull();
    expect(valueMoveBeforeConfirm(o, lower, "r1", S, T)).toBeNull();
    for (const state of ["confirmed", "delivering", "complete"] as const) expect(valueMoveBeforeConfirm(o, { ...lower, state }, "g1", S, T), state).toBeNull();
  });

  it("W21: agreeing the person's own stated figure moves nothing they see (the yes still names it)", () => {
    const unvalued = withPart(theOffer({ state: "waitlisted" }), "g1", { agreedValueMinor: null, agreedBy: null });
    const atStated = withPart(unvalued, "g1", { agreedValueMinor: 1000000, agreedBy: "u-steward" });
    expect(partValue(unvalued.parts[1], S, T).valueMinor).toBe(1000000);
    expect(valueMoveBeforeConfirm(unvalued, atStated, "g1", S, T)).toBeNull();
    expect(offerValueVersion(atStated, S, T)).not.toBe(offerValueVersion(unvalued, S, T));
    expect(valueMoveBeforeConfirm(unvalued, withPart(unvalued, "g1", { agreedValueMinor: 900000, agreedBy: "u-steward" }), "g1", S, T)).toEqual({ partId: "g1", part: G1, fromMinor: 1000000, toMinor: 900000 });
  });

  it("a cleared figure goes back to the person's own, and a role valued from nothing moves from null", () => {
    const o = theOffer({ state: "waitlisted" });
    expect(valueMoveBeforeConfirm(o, withPart(o, "g1", { agreedValueMinor: null, agreedBy: null }), "g1", S, T)).toEqual({ partId: "g1", part: G1, fromMinor: 800000, toMinor: 1000000 });
    const unpriced = theOffer({ state: "waitlisted" }, [role({ id: "r2", roleId: "role-b", holderRef: "self", band: null })]);
    const keyed = withPart(unpriced, "r2", { agreedValueMinor: 300000, agreedBy: "u-steward", agreedSecondKeyBy: "u-other" });
    expect(valueMoveBeforeConfirm(unpriced, keyed, "r2", S, T)).toEqual({ partId: "r2", part: { kind: "role", unit: null, roleId: "role-b" }, fromMinor: null, toMinor: 300000 });
  });
});

describe("K35 through the routes: the yes names the values read", () => {
  it("the maker's view serves the version of the values it shows", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const read = await call("GET", `/api/crowdpool/offers/${OFFER_ID}`, "u-wren");
    expect(read.status).toBe(200);
    expect(read.body.valueVersion).toBe(offerValueVersion(theOffer(), S, T));
  });

  it("a yes with no version is refused as a bad body, and nothing moves", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    for (const v of [undefined, "", 7, null]) {
      const r = await call("POST", CONFIRM, "u-wren", yes(v));
      expect(r.status, String(v)).toBe(400);
      expect(r.body).toEqual({ error: "BAD_BODY", field: "valueVersion" });
    }
    expect(stateNow()).toBe("accepted");
  });

  it("ADV's repro: a steward lowers g1 after the person read it, and the yes is refused (OFFER_CHANGED)", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const read = await call("GET", `/api/crowdpool/offers/${OFFER_ID}`, "u-wren");
    const lowered = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 200000 });
    expect(lowered.status).toBe(200);
    expect(g1Now()).toBe(200000);
    const r = await call("POST", CONFIRM, "u-wren", yes(read.body.valueVersion));
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "OFFER_CHANGED" });
    expect(stateNow()).toBe("accepted");
    expect(events.map((e) => e.kind)).not.toContain("offer-confirmed");
    // Read again, the person sees 200,000 and a new version, and that yes lands.
    const again = await call("GET", `/api/crowdpool/offers/${OFFER_ID}`, "u-wren");
    expect(again.body.offer.parts[1].agreedValueMinor).toBe(200000);
    expect(again.body.valueVersion).not.toBe(read.body.valueVersion);
    const ok = await call("POST", CONFIRM, "u-wren", yes(again.body.valueVersion));
    expect(ok.status).toBe(200);
    expect(stateNow()).toBe("confirmed");
    expect(events.map((e) => e.kind)).toContain("offer-confirmed");
  });

  it("the race: the figure moves after the route's own read, and the lock's read refuses the yes", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const read = await call("GET", `/api/crowdpool/offers/${OFFER_ID}`, "u-wren");
    mem.underLock = () => recOf(withPart(theOffer(), "g1", { agreedValueMinor: 200000 }));
    const r = await call("POST", CONFIRM, "u-wren", yes(read.body.valueVersion));
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("OFFER_CHANGED");
    expect(mem.sql.some((s) => s.startsWith("UPDATE `crowdpool_offers`"))).toBe(false);
    expect(stateNow()).toBe("accepted");
  });

  it("the yes with the version read, and nothing moved, confirms", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const read = await call("GET", `/api/crowdpool/offers/${OFFER_ID}`, "u-wren");
    const r = await call("POST", CONFIRM, "u-wren", yes(read.body.valueVersion));
    expect(r.status).toBe(200);
    expect(stateNow()).toBe("confirmed");
    expect(mem.logged.map((e) => e.kind)).toContain("moved");
  });
});

describe("K35 through the routes: a steward's value move is told, and an unvalued add-on is refused", () => {
  it("lowering g1 before the yes tells FLOW, with the offer's new version", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 200000 });
    expect(r.status).toBe(200);
    const told = events.filter((e) => e.kind === "offer-value-changed");
    expect(told).toEqual([
      {
        kind: "offer-value-changed",
        campaignId: "camp",
        offerId: OFFER_ID,
        partId: "g1",
        state: "accepted",
        valueVersion: offerValueVersion(withPart(theOffer(), "g1", { agreedValueMinor: 200000 }), S, T),
        actId: expect.stringMatching(UUID),
        part: G1,
        fromMinor: 800000,
        toMinor: 200000,
        currency: S.currency,
      },
    ]);
  });

  it("the same figure agreed again tells nobody", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 800000 });
    expect(r.status).toBe(200);
    expect(events.filter((e) => e.kind === "offer-value-changed")).toEqual([]);
  });

  it("valuing a waiting add-on of a confirmed offer is not a move before the yes", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "confirmed" }, [goods(2000, { id: "g2", holderRef: "self", addOn: "pending" })])));
    const r = await call("POST", AGREE("g2"), "u-steward", { valueMinor: 150000 });
    expect(r.status).toBe(200);
    expect(events.filter((e) => e.kind === "offer-value-changed")).toEqual([]);
  });

  it("ADV's repro: accepting goods with no agreed value is refused (VALUE_NOT_AGREED), and the add-on still waits", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "confirmed" }, [goods(2000, { id: "g2", holderRef: "self", addOn: "pending" })])));
    const r = await call("POST", AGREE("g2"), "u-steward", { addOn: "accepted" });
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "VALUE_NOT_AGREED", offer: OFFER_ID, parts: ["g2"] });
    expect(mem.offers.get(OFFER_ID).offer.parts[2].addOn).toBe("pending");
    expect(events.map((e) => e.kind)).not.toContain("add-on-answered");
    // Valued first, then accepted: both land.
    expect((await call("POST", AGREE("g2"), "u-steward", { valueMinor: 150000 })).status).toBe(200);
    const ok = await call("POST", AGREE("g2"), "u-steward", { addOn: "accepted" });
    expect(ok.status).toBe(200);
    expect(mem.offers.get(OFFER_ID).offer.parts[2].addOn).toBe("accepted");
    expect(events.filter((e) => e.kind === "add-on-answered")).toEqual([{ kind: "add-on-answered", campaignId: "camp", offerId: OFFER_ID, partId: "g2", answer: "accepted" }]);
  });

  it("a value cleared between the steward's read and the press is seen under the lock", async () => {
    const valued = theOffer({ state: "confirmed" }, [goods(2000, { id: "g2", holderRef: "self", addOn: "pending", agreedValueMinor: 150000, agreedBy: "u-other" })]);
    mem.offers.set(OFFER_ID, recOf(valued));
    mem.underLock = () => recOf(withPart(valued, "g2", { agreedValueMinor: null, agreedBy: null }));
    const r = await call("POST", AGREE("g2"), "u-steward", { addOn: "accepted" });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("VALUE_NOT_AGREED");
    expect(mem.offers.get(OFFER_ID).offer.parts[2].addOn).toBe("pending");
  });

  it("a declined add-on needs no value", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "confirmed" }, [goods(2000, { id: "g2", holderRef: "self", addOn: "pending" })])));
    const r = await call("POST", AGREE("g2"), "u-steward", { addOn: "declined" });
    expect(r.status).toBe(200);
    expect(mem.offers.get(OFFER_ID).offer.parts[2].addOn).toBe("declined");
  });
});

// ── K36 (ADV round 4): the yes re-runs the offer's own checks; a counted value is never cleared after acceptance ──

const S3 = { ...S, valuePerSeatMinor: S.valuePerSeatMinor * 3 };
const READ = `/api/crowdpool/offers/${OFFER_ID}`;
/** ADV's add-on: goods g2 (2,000.00 stated), valued at 1,500.00 and accepted. */
const g2 = (over: Record<string, unknown> = {}) => goods(2000, { id: "g2", holderRef: "self", addOn: "accepted", agreedValueMinor: 150000, agreedBy: "u-steward", ...over });
const partNow = (id: string) => mem.offers.get(OFFER_ID).offer.parts.find((p: OfferPart) => p.id === id);
const wroteParts = () => mem.sql.some((s) => s.startsWith("UPDATE `crowdpool_offer_parts`"));

describe("K36 a: the yes's own check (pure)", () => {
  it("passes the offer a steward accepted, and names what fails once a counted part is emptied", () => {
    expect(confirmCheckOf(theOffer(), S, T)).toEqual({ ok: true });
    expect(confirmCheckOf(withPart(theOffer(), "g1", { agreedValueMinor: null, agreedBy: null }), S, T)).toEqual({ ok: false, code: "VALUE_NOT_AGREED", parts: ["g1"] });
    expect(confirmCheckOf(theOffer({}, [g2({ agreedValueMinor: null, agreedBy: null })]), S, T)).toEqual({ ok: false, code: "VALUE_NOT_AGREED", parts: ["g2"] });
  });

  it("fails the place's minimum raised threefold, while the value version stays (ADV's V2)", () => {
    expect(confirmCheckOf(theOffer(), S3, T)).toEqual({ ok: false, code: "VALUE_BELOW_MINIMUM" });
    expect(offerValueVersion(theOffer(), S3, T)).toBe(offerValueVersion(theOffer(), S, T));
  });

  it("names a holder not verified", () => {
    expect(confirmCheckOf(theOffer({ holders: [{ ...SELF, accountRef: null, verifiedEmail: false }] as any }), S, T)).toEqual({ ok: false, code: "HOLDER_UNVERIFIED", holders: ["self"] });
  });

  it("answers the version first, then the check, and nothing when both hold", () => {
    const cleared = withPart(theOffer(), "g1", { agreedValueMinor: null, agreedBy: null });
    expect(confirmRefusal(theOffer(), S, T, offerValueVersion(theOffer(), S, T))).toBeNull();
    expect(confirmRefusal(cleared, S, T, offerValueVersion(theOffer(), S, T))).toEqual({ code: "OFFER_CHANGED", extra: {} });
    expect(confirmRefusal(cleared, S, T, offerValueVersion(cleared, S, T))).toEqual({ code: "VALUE_NOT_AGREED", extra: { parts: ["g1"] } });
    expect(confirmRefusal(theOffer(), S3, T, offerValueVersion(theOffer(), S, T))).toEqual({ code: "VALUE_BELOW_MINIMUM", extra: {} });
  });
});

describe("K36 b: a counted value is never cleared after acceptance (pure, and the store's locked write)", () => {
  const core = theOffer().parts[1];
  it("refuses a clear only on an accepted offer, of a part that counts", () => {
    for (const state of OFFER_STATES) {
      expect(valueRequiredAfterAccept(state, core, null), state).toBe(state === "accepted");
    }
    expect(valueRequiredAfterAccept("accepted", g2(), null)).toBe(true);
    expect(valueRequiredAfterAccept("accepted", g2({ addOn: "pending" }), null)).toBe(false);
    expect(valueRequiredAfterAccept("accepted", g2({ addOn: "declined" }), null)).toBe(false);
    expect(valueRequiredAfterAccept("accepted", core, 500000)).toBe(false);
  });

  it("the store judges under the lock: a refusal writes nothing, a pass writes after the lock and the read", async () => {
    const read = (r: Rec) => async () => (mem.sql.push("READ"), r);
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const out = await agreePartValueIf(conn as any, OFFER_ID, "g1", null, "u-steward", () => "NO", NOW, read(recOf(theOffer())));
    expect(out).toEqual({ ok: false, refusal: "NO" });
    expect(mem.sql.map((s) => s.split(" ")[0])).toEqual(["SELECT", "READ"]);
    expect(g1Now()).toBe(800000);
    const ok = await agreePartValueIf(conn as any, OFFER_ID, "g1", 500000, "u-steward", () => null, NOW, read(recOf(theOffer())));
    expect(ok.ok).toBe(true);
    // K39 a: the offer is read again after the write, on the same connection, before the lock is released.
    expect(mem.sql.map((s) => s.split(" ")[0])).toEqual(["SELECT", "READ", "SELECT", "READ", "UPDATE", "READ"]);
    expect(mem.sql[0]).toMatch(/FOR UPDATE$/);
    expect(g1Now()).toBe(500000);
  });

  it("the store holds the line for any caller: a plain clear of a counted part of an accepted offer finds no row", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({}, [goods(500, { id: "g3", holderRef: "self", addOn: "pending", agreedValueMinor: 40000, agreedBy: "u-steward" })])));
    expect(await agreePartValue(conn as any, OFFER_ID, "g1", null, "u-other")).toBe(false);
    expect(g1Now()).toBe(800000);
    expect(await agreePartValue(conn as any, OFFER_ID, "g1", 500000, "u-other")).toBe(true);
    expect(await agreePartValue(conn as any, OFFER_ID, "g3", null, "u-other")).toBe(true);
    mem.offers.get(OFFER_ID).offer.state = "waitlisted";
    expect(await agreePartValue(conn as any, OFFER_ID, "g1", null, "u-other")).toBe(true);
    expect(g1Now()).toBeNull();
  });
});

describe("K36 through the routes: ADV's two cases and the threefold minimum", () => {
  it("ADV's g1: clearing an original part of an accepted offer is refused; changing it still lands and is told", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: null });
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "VALUE_REQUIRED_AFTER_ACCEPT", state: "accepted", partId: "g1" });
    expect(g1Now()).toBe(800000);
    expect(wroteParts()).toBe(false);
    expect(mem.logged.map((e) => e.kind)).not.toContain("value-cleared");
    expect(events.filter((e) => e.kind === "offer-value-changed")).toEqual([]);
    const changed = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 100000 });
    expect(changed.status).toBe(200);
    expect(g1Now()).toBe(100000);
    expect(events.filter((e) => e.kind === "offer-value-changed")).toHaveLength(1);
  });

  it("ADV's g2: clearing an accepted add-on of an accepted offer is refused, and a waiting add-on's figure may still be cleared", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({}, [g2(), goods(500, { id: "g3", holderRef: "self", addOn: "pending", agreedValueMinor: 40000, agreedBy: "u-steward" })])));
    const r = await call("POST", AGREE("g2"), "u-steward", { valueMinor: null });
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "VALUE_REQUIRED_AFTER_ACCEPT", state: "accepted", partId: "g2" });
    expect(partNow("g2").agreedValueMinor).toBe(150000);
    const waiting = await call("POST", AGREE("g3"), "u-steward", { valueMinor: null });
    expect(waiting.status).toBe(200);
    expect(partNow("g3").agreedValueMinor).toBeNull();
  });

  it("a clear before acceptance still lands", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "waitlisted" })));
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: null });
    expect(r.status).toBe(200);
    expect(g1Now()).toBeNull();
    expect(mem.logged.map((e) => e.kind)).toContain("value-cleared");
  });

  it("the race: the offer was waitlisted when the steward's route read it and accepted once the lock is held", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "waitlisted" })));
    mem.underLock = () => recOf(theOffer({ state: "accepted" }));
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: null });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("VALUE_REQUIRED_AFTER_ACCEPT");
    expect(wroteParts()).toBe(false);
    expect(g1Now()).toBe(800000);
  });

  it("an accepted offer with g1 emptied anyway (any door): the read says why and the yes is refused (VALUE_NOT_AGREED)", async () => {
    mem.offers.set(OFFER_ID, recOf(withPart(theOffer(), "g1", { agreedValueMinor: null, agreedBy: null })));
    const read = await call("GET", READ, "u-wren");
    expect(read.body.check.ok).toBe(true);
    expect(read.body.confirmCheck).toEqual({ ok: false, code: "VALUE_NOT_AGREED", parts: ["g1"] });
    const r = await call("POST", CONFIRM, "u-wren", yes(read.body.valueVersion));
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "VALUE_NOT_AGREED", parts: ["g1"] });
    expect(stateNow()).toBe("accepted");
    expect(events.map((e) => e.kind)).not.toContain("offer-confirmed");
    expect(mem.sql.some((s) => s.startsWith("UPDATE `crowdpool_offers`"))).toBe(false);
    // A steward values it; the read passes, and the yes with the new read lands.
    expect((await call("POST", AGREE("g1"), "u-steward", { valueMinor: 100000 })).status).toBe(200);
    const again = await call("GET", READ, "u-wren");
    expect(again.body.confirmCheck).toEqual({ ok: true });
    const ok = await call("POST", CONFIRM, "u-wren", yes(again.body.valueVersion));
    expect(ok.status).toBe(200);
    expect(stateNow()).toBe("confirmed");
  });

  it("an accepted add-on emptied anyway: the yes is refused naming g2", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({}, [g2({ agreedValueMinor: null, agreedBy: null })])));
    const read = await call("GET", READ, "u-wren");
    expect(read.body.confirmCheck).toEqual({ ok: false, code: "VALUE_NOT_AGREED", parts: ["g2"] });
    const r = await call("POST", CONFIRM, "u-wren", yes(read.body.valueVersion));
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "VALUE_NOT_AGREED", parts: ["g2"] });
    expect(stateNow()).toBe("accepted");
  });

  it("the place's minimum raised threefold after the read: the version stays, and the yes is refused (VALUE_BELOW_MINIMUM)", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const read = await call("GET", READ, "u-wren");
    expect(read.body.confirmCheck).toEqual({ ok: true });
    mem.campaigns.set("camp", { ...mem.campaigns.get("camp"), settings: S3 });
    const again = await call("GET", READ, "u-wren");
    expect(again.body.valueVersion).toBe(read.body.valueVersion);
    expect(again.body.confirmCheck).toEqual({ ok: false, code: "VALUE_BELOW_MINIMUM" });
    const r = await call("POST", CONFIRM, "u-wren", yes(read.body.valueVersion));
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "VALUE_BELOW_MINIMUM" });
    expect(stateNow()).toBe("accepted");
    expect(events.map((e) => e.kind)).not.toContain("offer-confirmed");
  });

  it("the yes's check reads the offer as it stands under the lock", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const read = await call("GET", READ, "u-wren");
    mem.underLock = () => recOf(theOffer({ holders: [{ ...SELF, accountRef: null, verifiedEmail: false }] as any }));
    const r = await call("POST", CONFIRM, "u-wren", yes(read.body.valueVersion));
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "HOLDER_UNVERIFIED", holders: ["self"] });
    expect(stateNow()).toBe("accepted");
  });

  it("the read carries no confirmCheck outside the accepted state", async () => {
    for (const state of ["waitlisted", "confirmed"] as const) {
      mem.offers.set(OFFER_ID, recOf(theOffer({ state })));
      expect((await call("GET", READ, "u-wren")).body.confirmCheck, state).toBeNull();
    }
  });
});

// ── Walk 3 (fix wave 5): W21, the letter only on a real move; W17, the steward knows who is on an offer ──

describe("W21 through the routes: a value letter only when the figure the person reads moves", () => {
  const told = () => events.filter((e) => e.kind === "offer-value-changed");

  it("the walk's repro: a steward agrees the tractor at the person's own figure while the offer waits, and nobody is told", async () => {
    mem.offers.set(OFFER_ID, recOf(withPart(theOffer({ state: "waitlisted" }), "g1", { agreedValueMinor: null, agreedBy: null })));
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 1000000 });
    expect(r.status).toBe(200);
    expect(g1Now()).toBe(1000000);
    expect(told()).toEqual([]);
    // A figure below theirs is a move, told with the part and both figures.
    expect((await call("POST", AGREE("g1"), "u-steward", { valueMinor: 900000 })).status).toBe(200);
    expect(told()).toEqual([expect.objectContaining({ partId: "g1", state: "waitlisted", part: G1, fromMinor: 1000000, toMinor: 900000, currency: S.currency })]);
  });

  it("the figure before is the one under the offer's lock, never another steward's stale read", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    mem.underLock = () => recOf(withPart(theOffer(), "g1", { agreedValueMinor: 700000 }));
    expect((await call("POST", AGREE("g1"), "u-steward", { valueMinor: 600000 })).status).toBe(200);
    expect(told()).toEqual([expect.objectContaining({ fromMinor: 700000, toMinor: 600000 })]);
  });
});

describe("W17 through the routes: the steward's read names every person and how to reach them", () => {
  it("a signed-in maker who typed no name and kept their name off the public list is named, with their address", async () => {
    // Made signed in, with no address of its own typed on the offer: only the account can say where to reach them.
    const rec = recOf(theOffer());
    rec.emailKey = null;
    rec.holders = [{ ...rec.holders[0], name: null, emailKey: null }];
    rec.showName = false;
    mem.offers.set(OFFER_ID, rec);
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 700000 });
    expect(r.status).toBe(200);
    expect(r.body.names).toEqual({
      maker: "Wren Halloway",
      makerEmail: "wren@example.test",
      holders: [{ ref: "self", name: null, accountName: "Wren Halloway", email: "wren@example.test" }],
    });
    expect(r.body.showName).toBe(false);
  });
});

// ── K39 (ADV round 6): each move told once, from reads under the lock; the yes's campaign under a shared lock; 0 is a clear ──

describe("K39 a: each value event is built from its own write, read under the lock", () => {
  const told = () => events.filter((e) => e.kind === "offer-value-changed");

  it("the store answers a write with the offer read under the lock before and after it, the second key alike", async () => {
    const o = theOffer({ state: "waitlisted" });
    mem.offers.set(OFFER_ID, { ...recOf(o), partLinks: { g1: { pendingValueMinor: 700000, pendingBy: "u-other" } } });
    const keyed = await secondKeyPartValueIf(conn as any, OFFER_ID, "g1", 700000, "u-steward", () => null, NOW, async (_c: unknown, id: string) => (mem.sql.push("READ"), JSON.parse(JSON.stringify(mem.offers.get(id)))));
    expect(keyed.ok).toBe(true);
    if (!keyed.ok) return;
    expect([(keyed.before.offer.parts[1] as any).agreedValueMinor, (keyed.after!.offer.parts[1] as any).agreedValueMinor]).toEqual([800000, 700000]);
    expect(mem.sql.map((q) => q.split(" ")[0])).toEqual(["SELECT", "READ", "UPDATE", "READ"]);
    // Refused under the lock: nothing written, and no "after".
    mem.sql.length = 0;
    const no = await secondKeyPartValueIf(conn as any, OFFER_ID, "g1", 700000, "u-steward", () => "NO", NOW, async () => (mem.sql.push("READ"), recOf(o)));
    expect(no).toEqual({ ok: false, refusal: "NO" });
    expect(mem.sql.map((q) => q.split(" ")[0])).toEqual(["SELECT", "READ"]);
  });

  it("valueChangedEventOf names the write's own move and carries the act id it is handed", () => {
    const camp = { id: "camp", settings: S, table: T };
    const before = recOf(theOffer());
    const after = recOf(withPart(theOffer(), "g1", { agreedValueMinor: 500000 }));
    expect(valueChangedEventOf(camp, before, after, "g1", "act-1")).toMatchObject({ actId: "act-1", fromMinor: 800000, toMinor: 500000, partId: "g1" });
    expect(valueChangedEventOf(camp, before, before, "g1", "act-2")).toBeNull();
    expect(valueChangedEventOf(camp, before, null, "g1", "act-3")).toBeNull();
  });

  it("ADV's W21b: another steward's write lands right after this one commits, and this write is still told by its own move", async () => {
    mem.offers.set(OFFER_ID, recOf(withPart(theOffer(), "g1", { agreedValueMinor: 900000 })));
    mem.afterCommit = () => {
      mem.offers.get(OFFER_ID).offer.parts[1].agreedValueMinor = 900000;
    };
    expect((await call("POST", AGREE("g1"), "u-steward", { valueMinor: 500000 })).status).toBe(200);
    expect(told()).toEqual([expect.objectContaining({ fromMinor: 900000, toMinor: 500000, actId: expect.stringMatching(UUID) })]);
  });

  it("ADV's W21a: a figure that returns to an earlier one is a new move with an act id of its own", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    for (const v of [600000, 800000]) expect((await call("POST", AGREE("g1"), "u-steward", { valueMinor: v })).status).toBe(200);
    const [down, back] = told() as any[];
    expect([down.fromMinor, down.toMinor, back.fromMinor, back.toMinor]).toEqual([800000, 600000, 600000, 800000]);
    expect(back.valueVersion).toBe(offerValueVersion(theOffer(), S, T));
    expect(back.actId).not.toBe(down.actId);
  });

  it("ADV's W21c: the second key's letter says 'from' the figure the part held when the key landed", async () => {
    // The route reads g1 at 9,000.00 with 7,000.00 proposed; before the key takes the lock, a steward clears g1, which then
    // counts at the person's own 10,000.00. The key lands: 10,000.00 to 7,000.00, never 9,000.00 to 7,000.00.
    const links = { g1: { pendingValueMinor: 700000, pendingBy: "u-other" } };
    const nine = { ...recOf(withPart(theOffer({ state: "submitted" }), "g1", { agreedValueMinor: 900000 })), partLinks: links };
    mem.offers.set(OFFER_ID, nine);
    mem.underLock = () => ({ ...recOf(withPart(theOffer({ state: "submitted" }), "g1", { agreedValueMinor: null, agreedBy: null })), partLinks: links });
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 700000, secondKey: true });
    expect(r.status).toBe(200);
    expect(told()).toEqual([expect.objectContaining({ fromMinor: 1000000, toMinor: 700000, actId: expect.stringMatching(UUID) })]);
  });
});

describe("K39 c: the yes takes its campaign row under a shared lock, before the offer's, and judges what it read there", () => {
  it("the store takes both locks first, campaign then offer, and only then reads either", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const out = await moveOfferIf(conn as any, OFFER_ID, "accepted", "confirmed", () => null, {}, NOW, async () => (mem.sql.push("READ"), recOf(theOffer())), {
      lock: (c: any) => lockCampaignShared(c, "camp"),
      read: async () => (mem.sql.push("CAMPAIGN"), "the campaign"),
    });
    expect(out).toEqual({ outcome: "moved", held: "the campaign" });
    expect(mem.sql.map((q) => (/LOCK IN SHARE MODE$/.test(q) ? "SHARE" : /FOR UPDATE$/.test(q) ? "OFFER-LOCK" : q.split(" ")[0]))).toEqual(["SHARE", "OFFER-LOCK", "CAMPAIGN", "READ", "UPDATE"]);
  });

  it("ADV's Q5: the seat's value raised x3 between the route's read and the lock refuses the yes (VALUE_BELOW_MINIMUM)", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const read = await call("GET", READ, "u-wren");
    expect(read.body.confirmCheck).toEqual({ ok: true });
    mem.campaignUnderLock = { ...mem.campaigns.get("camp"), settings: S3 };
    const r = await call("POST", CONFIRM, "u-wren", yes(read.body.valueVersion));
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "VALUE_BELOW_MINIMUM" });
    expect(stateNow()).toBe("accepted");
    const share = mem.sql.findIndex((q) => /crowdpool_campaigns.*LOCK IN SHARE MODE$/.test(q));
    const offerLock = mem.sql.findIndex((q) => /crowdpool_offers.*FOR UPDATE$/.test(q));
    expect(share).toBeGreaterThanOrEqual(0);
    expect(share).toBeLessThan(offerLock);
  });
});

describe("K39 d: after acceptance, a 0 on a counted part is a clear", () => {
  const r2 = role({ id: "r2", roleId: "role-b", holderRef: "self", band: null });

  it("valueRequiredAfterAccept holds a 0 as it holds a clear, and only once accepted", () => {
    const core = theOffer().parts[1];
    expect(valueRequiredAfterAccept("accepted", core, 0)).toBe(true);
    expect(valueRequiredAfterAccept("waitlisted", core, 0)).toBe(false);
    expect(valueRequiredAfterAccept("accepted", core, 1)).toBe(false);
  });

  it("agreeing 0 is refused on an accepted offer, and the store holds it for any caller", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 0 });
    expect([r.status, r.body]).toEqual([409, { error: "VALUE_REQUIRED_AFTER_ACCEPT", state: "accepted", partId: "g1" }]);
    expect(g1Now()).toBe(800000);
    expect(await agreePartValue(conn as any, OFFER_ID, "g1", 0, "u-other")).toBe(false);
  });

  it("ADV's Q3: a 0 proposed before acceptance and keyed after it is refused under the lock, and a 0 proposed after is refused at once", async () => {
    const links = { r2: { pendingValueMinor: 0, pendingBy: "u-other" } };
    mem.offers.set(OFFER_ID, { ...recOf(theOffer({}, [r2])), partLinks: links });
    const keyed = await call("POST", AGREE("r2"), "u-steward", { valueMinor: 0, secondKey: true });
    expect([keyed.status, keyed.body.error]).toEqual([409, "VALUE_REQUIRED_AFTER_ACCEPT"]);
    expect(await secondKeyPartValue(conn as any, OFFER_ID, "r2", 0, "u-steward")).toBe(false);
    const proposed = await call("POST", AGREE("r2"), "u-steward", { valueMinor: 0 });
    expect([proposed.status, proposed.body.error]).toEqual([409, "VALUE_REQUIRED_AFTER_ACCEPT"]);
    expect(events.filter((e) => e.kind === "offer-value-changed")).toEqual([]);
  });
});

// ── K41 a (ADV round 7): nothing counted is worth 0 ──

describe("K41 a: a core part is never agreed at 0, and an add-on is never accepted at 0", () => {
  const r2 = role({ id: "r2", roleId: "role-b", holderRef: "self", band: null });
  const g2 = (over: Record<string, unknown> = {}) => goods(2000, { id: "g2", holderRef: "self", addOn: "pending", ...over });

  it("valueWriteRefusal: after acceptance a clear or a 0 keeps K39 d's code; before it, a 0 on a core part has its own", () => {
    const core = theOffer().parts[1];
    for (const state of ["submitted", "shortlisted", "waitlisted"] as const) expect(valueWriteRefusal(state, core, 0)).toEqual({ code: "VALUE_ZERO_CORE_PART", extra: { state, partId: "g1" } });
    expect(valueWriteRefusal("accepted", core, 0)?.code).toBe("VALUE_REQUIRED_AFTER_ACCEPT");
    expect(valueWriteRefusal("waitlisted", core, 1)).toBeNull();
    expect(valueWriteRefusal("waitlisted", core, null)).toBeNull();
    expect(valueWriteRefusal("accepted", g2(), 0)).toBeNull();
  });

  it("ADV's Z2: a 0 on g1 before acceptance is refused by every door, and one minor unit still lands", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "submitted" })));
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 0 });
    expect([r.status, r.body]).toEqual([409, { error: "VALUE_ZERO_CORE_PART", state: "submitted", partId: "g1" }]);
    expect(await agreePartValue(conn as any, OFFER_ID, "g1", 0, "u-other")).toBe(false);
    expect(g1Now()).toBe(800000);
    expect((await call("POST", AGREE("g1"), "u-steward", { valueMinor: 1 })).status).toBe(200);
    expect(g1Now()).toBe(1);
  });

  it("a proposal that is no 0 lands and waits for its key (the stand-in answers it as the store would)", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "waitlisted" }, [r2])));
    const r = await call("POST", AGREE("r2"), "u-steward", { valueMinor: 300000 });
    expect([r.status, r.body.secondKeyNeeded]).toEqual([202, true]);
    expect(mem.offers.get(OFFER_ID).partLinks.r2).toMatchObject({ pendingValueMinor: 300000, pendingBy: "u-steward" });
  });

  it("a 0 for a core role is refused as a proposal, as a second key under the lock, and by the store", async () => {
    mem.offers.set(OFFER_ID, { ...recOf(theOffer({ state: "waitlisted" }, [r2])), partLinks: { r2: { pendingValueMinor: 0, pendingBy: "u-other" } } });
    const keyed = await call("POST", AGREE("r2"), "u-steward", { valueMinor: 0, secondKey: true });
    expect([keyed.status, keyed.body.error]).toEqual([409, "VALUE_ZERO_CORE_PART"]);
    expect(await secondKeyPartValue(conn as any, OFFER_ID, "r2", 0, "u-steward")).toBe(false);
    const proposed = await call("POST", AGREE("r2"), "u-steward", { valueMinor: 0 });
    expect([proposed.status, proposed.body.error]).toEqual([409, "VALUE_ZERO_CORE_PART"]);
  });

  it("ADV's Z3: an add-on valued 0 while it waits is never accepted (VALUE_ZERO_ADD_ON), on an accepted or a confirmed offer, and may be declined", async () => {
    for (const state of ["accepted", "confirmed"] as const) {
      mem.offers.set(OFFER_ID, recOf(theOffer({ state }, [g2()])));
      expect((await call("POST", AGREE("g2"), "u-steward", { valueMinor: 0 })).status, state).toBe(200);
      const r = await call("POST", AGREE("g2"), "u-steward", { addOn: "accepted" });
      expect([r.status, r.body], state).toEqual([409, { error: "VALUE_ZERO_ADD_ON", offer: OFFER_ID, parts: ["g2"] }]);
      expect(partNow("g2").addOn, state).toBe("pending");
      expect((await call("POST", AGREE("g2"), "u-steward", { addOn: "declined" })).status, state).toBe(200);
    }
    expect(addOnAcceptRefusal(theOffer({}, [g2({ agreedValueMinor: 0, agreedBy: "u-steward" })]), "g2", S, T, "2026-12-12")?.code).toBe("VALUE_ZERO_ADD_ON");
    expect(addOnAcceptRefusal(theOffer({}, [g2({ agreedValueMinor: 1, agreedBy: "u-steward" })]), "g2", S, T, "2026-12-12")).toBeNull();
  });
});

// ── K44 a (ADV round 8): a person cannot send cash of 0 ──

describe("K44 a: no cash of 0 is sent, edited into a sent offer, or added", () => {
  const zero = cash(0, { id: "c0" });
  const body = (parts: unknown[]) => ({ seatKind: "person", holders: [{ ref: "self" }], place: { kind: "seat" }, parts });

  it("cashAtZero names the cash parts of 0, and only those", () => {
    expect(cashAtZero([zero, cash(1, { id: "c1" }), goods(0, { id: "g0" }), role()])).toEqual(["c0"]);
    expect(cashAtZero([cash(500)])).toEqual([]);
  });

  it("sending an offer that carries cash of 0 is refused (CASH_AMOUNT_ZERO), and nothing moves", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "draft" }, [zero])));
    const r = await call("POST", `/api/crowdpool/offers/${OFFER_ID}/submit`, "u-wren");
    expect([r.status, r.body]).toEqual([422, { error: "CASH_AMOUNT_ZERO", parts: ["c0"] }]);
    expect(stateNow()).toBe("draft");
  });

  const roleIn = { id: "r1", kind: "role", roleId: "role-a", holderRef: "self", commitmentPct: 50, years: 5 };

  it("the same three doors land with cash above 0 (so each refusal below is K44 a's alone)", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "draft" }, [cash(1, { id: "c1" })])));
    expect((await call("POST", `/api/crowdpool/offers/${OFFER_ID}/submit`, "u-wren")).status).toBe(200);
    expect(stateNow()).toBe("submitted");
    expect((await call("PUT", `/api/crowdpool/offers/${OFFER_ID}`, "u-wren", body([roleIn, { id: "c1", kind: "cash", amountMinor: 50000, years: 1 }]))).status).toBe(200);
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    expect((await call("POST", `/api/crowdpool/offers/${OFFER_ID}/add-ons`, "u-wren", { part: { id: "c9", kind: "cash", amountMinor: 50000, years: 1 } })).status).toBe(201);
  });

  it("an edit of a sent offer that brings cash of 0 is refused", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "submitted" })));
    const r = await call("PUT", `/api/crowdpool/offers/${OFFER_ID}`, "u-wren", body([roleIn, { id: "c0", kind: "cash", amountMinor: 0, years: 1 }]));
    expect([r.status, r.body]).toEqual([422, { error: "CASH_AMOUNT_ZERO", parts: ["c0"] }]);
  });

  it("an add-on of cash 0 is refused at its door", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const r = await call("POST", `/api/crowdpool/offers/${OFFER_ID}/add-ons`, "u-wren", { part: { id: "c9", kind: "cash", amountMinor: 0, years: 1 } });
    expect([r.status, r.body]).toEqual([422, { error: "CASH_AMOUNT_ZERO", parts: ["c9"] }]);
  });
});

// ── K47 (ADV's K46 round, T4): a person's write in a TEST campaign removed while it waited ──

describe("K47: a person's door finds its campaign or offer gone under its locks, writes nothing, and answers 404", () => {
  const roleIn = { id: "r1", kind: "role", roleId: "role-a", holderRef: "self", commitmentPct: 50, years: 5 };
  const body = (parts: unknown[]) => ({ seatKind: "person", holders: [{ ref: "self" }], place: { kind: "seat" }, parts });
  /** Send, Save and an add-on, each on an offer in the state its door takes. */
  const doors = [
    { name: "Send", prep: () => mem.offers.set(OFFER_ID, recOf(theOffer({ state: "draft" }, [cash(1, { id: "c1" })]))), go: () => call("POST", `/api/crowdpool/offers/${OFFER_ID}/submit`, "u-wren") },
    { name: "Save", prep: () => mem.offers.set(OFFER_ID, recOf(theOffer({ state: "draft" }))), go: () => call("PUT", `/api/crowdpool/offers/${OFFER_ID}`, "u-wren", body([roleIn])) },
    { name: "an add-on", prep: () => mem.offers.set(OFFER_ID, recOf(theOffer())), go: () => call("POST", `/api/crowdpool/offers/${OFFER_ID}/add-ons`, "u-wren", { part: { id: "c9", kind: "cash", amountMinor: 50000, years: 1 } }) },
    // K48: the person's other doors, and a steward's, write their event in the same transaction under the same locks.
    { name: "a withdrawal", prep: () => mem.offers.set(OFFER_ID, recOf(theOffer({ state: "submitted" }))), go: () => call("POST", `/api/crowdpool/offers/${OFFER_ID}/withdraw`, "u-wren") },
    { name: "the name choice", prep: () => mem.offers.set(OFFER_ID, recOf(theOffer({ state: "submitted" }))), go: () => call("PUT", `/api/crowdpool/offers/${OFFER_ID}/show-name`, "u-wren", { show: false }) },
    { name: "a steward's value", prep: () => mem.offers.set(OFFER_ID, recOf(theOffer())), go: () => call("POST", AGREE("g1"), "u-steward", { valueMinor: 750000 }) },
    // K50 finding 1 (b): the person's yes moves the offer and writes its event in ONE transaction under both locks, so a
    // campaign gone under them leaves the offer accepted, never confirmed without its event.
    { name: "the person's yes", prep: () => mem.offers.set(OFFER_ID, recOf(theOffer())), go: () => call("POST", CONFIRM, "u-wren", yes(offerValueVersion(theOffer(), S, T))) },
  ];
  const lockShape = () => mem.sql.filter((q) => /LOCK IN SHARE MODE$|FOR UPDATE$/.test(q)).map((q) => (/crowdpool_campaigns.*LOCK IN SHARE MODE$/.test(q) ? "campaign S" : /crowdpool_offers.*campaign_id.*FOR UPDATE$/.test(q) ? "offer X" : q));
  const reset = () => {
    mem.sql.length = 0;
    mem.wrote.length = 0;
    mem.logged.length = 0;
    events.length = 0;
  };

  it("each door takes the campaign row's shared lock, then the offer's, and writes only under them (so each refusal below is K47's alone)", async () => {
    for (const d of doors) {
      d.prep();
      reset();
      const r = await d.go();
      expect(r.status, d.name).toBeLessThan(300);
      expect(lockShape().slice(0, 2), d.name).toEqual(["campaign S", "offer X"]);
      expect(mem.wrote.length + mem.sql.filter((q) => q.startsWith("UPDATE")).length, d.name).toBeGreaterThan(0);
      // The door's own event; the yes's role link writes its own after the commit (K48), in a transaction of its own.
      expect(mem.logged.filter((e) => !e.kind.startsWith("role-")).length, d.name).toBe(1);
    }
  });

  for (const what of ["campaign", "offer"] as const) {
    it(`a door whose ${what} is gone once its locks are granted answers 404 ${what === "campaign" ? "CAMPAIGN_GONE" : "OFFER_GONE"} and writes nothing`, async () => {
      for (const d of doors) {
        d.prep();
        const before = JSON.stringify(mem.offers.get(OFFER_ID));
        reset();
        mem.goneUnderLock = what;
        const r = await d.go();
        mem.goneUnderLock = null;
        expect([r.status, r.body], d.name).toEqual([404, { error: what === "campaign" ? "CAMPAIGN_GONE" : "OFFER_GONE" }]);
        expect(JSON.stringify(mem.offers.get(OFFER_ID)), d.name).toBe(before);
        expect([mem.wrote, mem.sql.filter((q) => /^(UPDATE|INSERT|DELETE)/.test(q)), mem.logged, events], d.name).toEqual([[], [], [], []]);
      }
    });
  }

  it("K50 finding 5: a repeat yes whose offer a removal took meanwhile answers 404 OFFER_GONE, never a 500 on the missing row", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "confirmed" })));
    mem.onOfferRead = () => {
      mem.offers.delete(OFFER_ID);
      mem.onOfferRead = null;
    };
    const r = await call("POST", CONFIRM, "u-wren", yes(offerValueVersion(theOffer(), S, T)));
    expect([r.status, r.body]).toEqual([404, { error: "OFFER_GONE" }]);
  });

  it("K50 finding 7: a yes whose campaign a removal took before its agreement was read answers 404 CAMPAIGN_GONE; with the campaign there, NO_AGREEMENT", async () => {
    for (const { campaignToo, answer } of [
      { campaignToo: true, answer: [404, { error: "CAMPAIGN_GONE" }] },
      { campaignToo: false, answer: [409, { error: "NO_AGREEMENT" }] },
    ]) {
      mem.offers.set(OFFER_ID, recOf(theOffer()));
      const camp = mem.campaigns.get("camp");
      mem.onAgreement = () => {
        mem.noAgreement = true;
        if (campaignToo) mem.campaigns.delete("camp");
      };
      const r = await call("POST", CONFIRM, "u-wren", yes(offerValueVersion(theOffer(), S, T)));
      mem.onAgreement = null;
      mem.noAgreement = false;
      mem.campaigns.set("camp", camp);
      expect([r.status, r.body], campaignToo ? "the campaign gone" : "the campaign there").toEqual(answer);
      expect(stateNow()).toBe("accepted");
    }
  });

  it("an offer removed after its write committed answers 404 with what is gone, never a 500 on the missing row", async () => {
    const camp = mem.campaigns.get("camp");
    for (const d of doors) {
      for (const { campaignToo, code } of [{ campaignToo: true, code: "CAMPAIGN_GONE" }, { campaignToo: false, code: "OFFER_GONE" }]) {
        d.prep();
        reset();
        mem.afterCommit = () => {
          mem.offers.delete(OFFER_ID);
          if (campaignToo) mem.campaigns.delete("camp");
        };
        const r = await d.go();
        mem.afterCommit = null;
        mem.campaigns.set("camp", camp);
        expect([r.status, r.body], `${d.name}, the campaign ${campaignToo ? "gone too" : "kept"}`).toEqual([404, { error: code }]);
      }
    }
  });
});

describe("K55 through the routes: a value press names the offer as its page showed it", () => {
  const markNow = () => stewardMark(mem.offers.get(OFFER_ID), mem.campaigns.get("camp"));

  it("with the mark its page showed it lands, its answer carries the new mark, and a second press with that one lands too", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const first = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 700000, basedOn: markNow() });
    expect([first.status, g1Now()], JSON.stringify(first.body)).toEqual([200, 700000]);
    expect(first.body.mark).toBe(markNow());
    const second = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 600000, basedOn: first.body.mark });
    expect([second.status, g1Now()], JSON.stringify(second.body)).toEqual([200, 600000]);
  });

  it("from a page that showed the offer before another value moved, it is refused (OFFER_CHANGED) and writes nothing", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const shown = markNow();
    // Another steward's value lands after this page was read.
    mem.offers.get(OFFER_ID).offer.parts.find((p: OfferPart) => p.id === "g1").agreedValueMinor = 500000;
    const r = await call("POST", AGREE("g1"), "u-steward", { valueMinor: 700000, basedOn: shown });
    expect([r.status, r.body]).toEqual([409, { error: "OFFER_CHANGED", field: "basedOn" }]);
    expect(g1Now()).toBe(500000);
    expect(mem.logged).toEqual([]);
  });

  it("is judged again inside the lock: an answer that lands between the read and the lock refuses it (OFFER_CHANGED)", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer({ state: "confirmed" }, [goods(2000, { id: "g2", holderRef: "self", addOn: "pending" })])));
    const shown = markNow();
    // The add-on is declined by another steward once this press has read the offer, before it takes its lock.
    mem.onOfferRead = () => {
      mem.onOfferRead = null;
      mem.offers.get(OFFER_ID).offer.parts.find((p: OfferPart) => p.id === "g2").addOn = "declined";
    };
    const r = await call("POST", AGREE("g2"), "u-steward", { valueMinor: 150000, basedOn: shown });
    expect([r.status, r.body]).toEqual([409, { error: "OFFER_CHANGED", field: "basedOn" }]);
    expect(mem.offers.get(OFFER_ID).offer.parts.find((p: OfferPart) => p.id === "g2").agreedValueMinor ?? null).toBe(null);
  });

  it("works as before with no mark, and refuses one that is no mark (BAD_BODY)", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    expect((await call("POST", AGREE("g1"), "u-steward", { valueMinor: 700000 })).status).toBe(200);
    expect(await call("POST", AGREE("g1"), "u-steward", { valueMinor: 600000, basedOn: "not a mark" })).toEqual({ status: 400, body: { error: "BAD_BODY", field: "basedOn" } });
    expect(g1Now()).toBe(700000);
  });
});
