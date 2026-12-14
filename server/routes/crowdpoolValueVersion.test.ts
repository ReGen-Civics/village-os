/**
 * K35: the person's yes names the values they read, and an add-on is accepted only once it is valued. Held without a
 * database (lane E2E holds the baton):
 *   - the value version itself (`offerValueVersion`), what moves it and what does not;
 *   - the store's two locked writes (`moveOfferIf`, `acceptAddOnIf`) on a stand-in connection that records its SQL,
 *     so the order is seen: the offer's lock first, then the read the guard judges, and no write when it refuses;
 *   - the confirm route and the steward's agree route, mounted as crowdpoolVillage.test.ts mounts them, on stores
 *     that answer from memory. The real `moveOfferIf` and `acceptAddOnIf` run, on the stand-in connection, with the
 *     offer as it stands "once the lock is held" handed in, which is where a steward's write lands in a race.
 * That the store's SQL does what the stand-in assumes is crowdpoolVillage.test.ts's, against a real schema.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkOffer, partValue, type Offer, type OfferPart } from "../../shared/crowdpool";
import { goods, role, cash, settings as seatSettings, table as valueTable } from "../../shared/crowdpool/__fixtures__/campaign";

type Rec = any;
const mem = vi.hoisted(() => ({
  offers: new Map<string, any>(),
  campaigns: new Map<string, any>(),
  /** The offer as the store reads it once the offer's lock is held; null means "as it is now". */
  underLock: null as null | ((id: string) => any),
  sql: [] as string[],
  logged: [] as Array<{ kind: string; partId?: string | null }>,
}));

/** A connection with no `getConnection`, so the store runs on it directly; it records every statement. */
const conn = {
  async query(sql: string, args: unknown[] = []) {
    mem.sql.push(sql.replace(/\s+/g, " ").trim());
    if (/FOR UPDATE/.test(sql)) return [[{ id: args[0] }], []];
    if (/^UPDATE `crowdpool_offers` SET/.test(sql)) {
      const [to] = args as [string];
      const id = args[args.length - 2] as string;
      const from = args[args.length - 1] as string;
      const rec = mem.offers.get(id);
      if (!rec || rec.offer.state !== from) return [{ affectedRows: 0 }, []];
      rec.offer.state = to;
      return [{ affectedRows: 1 }, []];
    }
    if (/^UPDATE `crowdpool_offer_parts` SET `add_on`/.test(sql)) {
      const [answer, , , offerId, partId] = args as [string, string, Date, string, string];
      const p = mem.offers.get(offerId)?.offer.parts.find((x: OfferPart) => x.id === partId);
      if (!p || p.addOn !== "pending") return [{ affectedRows: 0 }, []];
      p.addOn = answer;
      return [{ affectedRows: 1 }, []];
    }
    throw new Error(`the stand-in connection was not told about: ${sql}`);
  },
};

vi.mock("../repos/crowdpool", async (importOriginal) => {
  const m: any = await importOriginal();
  return {
    ...m,
    campaignById: async (_db: unknown, id: string) => mem.campaigns.get(id) ?? null,
    acknowledgementOf: async (_db: unknown, who: { userId: string | null; emailKey: string | null }, textVersion: string) => ({
      personRef: who.userId ? `user:${who.userId}` : `addr:${who.emailKey}`,
      textVersion,
      at: "2026-12-01T00:00:00.000Z",
    }),
    currentAgreement: async () => ({ id: "ag-1", version: 1, title: "Agreement", body: "The words.", contentHash: "hash-1" }),
  };
});

vi.mock("../repos/crowdpoolOffers", async (importOriginal) => {
  const m: any = await importOriginal();
  const copy = (r: any) => (r ? JSON.parse(JSON.stringify(r)) : null);
  const lockedRead = async (_c: unknown, id: string) => copy(mem.underLock ? mem.underLock(id) : mem.offers.get(id));
  return {
    ...m,
    offerById: async (_db: unknown, id: string) => copy(mem.offers.get(id)),
    offerEvents: async () => [],
    deliveriesOfOffer: async () => [],
    appendOfferEvent: async (_db: unknown, e: { kind: string; partId?: string | null }) => {
      mem.logged.push({ kind: e.kind, partId: e.partId ?? null });
    },
    moveOfferIf: (_db: unknown, id: string, from: any, to: any, allowed: any, stamps: any, now: Date) => m.moveOfferIf(conn, id, from, to, allowed, stamps, now, lockedRead),
    acceptAddOnIf: (_db: unknown, id: string, partId: string, by: string, refuse: any, now: Date) => m.acceptAddOnIf(conn, id, partId, by, refuse, now, lockedRead),
    answerAddOn: async (_db: unknown, id: string, partId: string, answer: string) => {
      const p = mem.offers.get(id)?.offer.parts.find((x: OfferPart) => x.id === partId);
      if (!p || p.addOn !== "pending") return false;
      p.addOn = answer;
      return true;
    },
    agreePartValue: async (_db: unknown, id: string, partId: string, v: number | null, by: string) => {
      const p = mem.offers.get(id)?.offer.parts.find((x: OfferPart) => x.id === partId);
      if (!p) return false;
      p.agreedValueMinor = v;
      p.agreedBy = v === null ? null : by;
      return true;
    },
  };
});

const { offerValueVersion } = await import("../repos/crowdpoolOffers");
// The store's own locked writes, never the stand-ins the routes are handed above.
const { moveOfferIf, acceptAddOnIf } = await vi.importActual<typeof import("../repos/crowdpoolOffers")>("../repos/crowdpoolOffers");
const { addOnAcceptRefusal, valueMovedBeforeConfirm, register: registerAdmin } = await import("./crowdpoolAdmin");
const { register: registerVillage } = await import("./crowdpoolVillage");
const { onCrowdpoolEvent } = await import("./crowdpoolEvents");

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
  "u-wren": { id: "u-wren", name: "Wren Halloway", email: "wren@example.test", role: "member" },
  "u-steward": { id: "u-steward", name: "Sam Steward", email: "sam@example.test", role: "member" },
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
  roleCards: async () => new Map(),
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
    const out = await moveOfferIf(conn as any, OFFER_ID, "accepted", "confirmed", (fresh) => (seen.push(fresh), false), {}, NOW, read(recOf(theOffer())));
    expect(out).toBe("refused");
    expect(seen).toHaveLength(1);
    expect(mem.sql).toHaveLength(2);
    expect(mem.sql[0]).toMatch(/FOR UPDATE$/);
    expect(mem.sql[1]).toBe("READ");
    expect(stateNow()).toBe("accepted");
  });

  it("a passing guard moves the offer, the lock taken before the move", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const out = await moveOfferIf(conn as any, OFFER_ID, "accepted", "confirmed", () => true, {}, NOW, read(recOf(theOffer())));
    expect(out).toBe("moved");
    expect(mem.sql.map((s) => s.split(" ")[0])).toEqual(["SELECT", "READ", "UPDATE"]);
    expect(stateNow()).toBe("confirmed");
  });

  it("the guard judges the offer as it stands under the lock, and an offer already moved is not moved", async () => {
    mem.offers.set(OFFER_ID, recOf(theOffer()));
    const judged: number[] = [];
    await moveOfferIf(conn as any, OFFER_ID, "accepted", "confirmed", (fresh) => (judged.push((fresh.offer.parts[1] as any).agreedValueMinor), false), {}, NOW, read(recOf(withPart(theOffer(), "g1", { agreedValueMinor: 200000 }))));
    expect(judged).toEqual([200000]);
    const moved = await moveOfferIf(conn as any, OFFER_ID, "accepted", "confirmed", () => true, {}, NOW, read(recOf(theOffer({ state: "confirmed" }))));
    expect(moved).toBe("not-moved");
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

describe("K35: a moved value before the yes is told", () => {
  it("is true before the confirmed tier when the version moved, and false otherwise", () => {
    const o = theOffer();
    const lower = withPart(o, "g1", { agreedValueMinor: 200000 });
    expect(valueMovedBeforeConfirm(o, lower, S, T)).toBe(true);
    expect(valueMovedBeforeConfirm(o, withPart(o, "g1", { agreedBy: "u-other" }), S, T)).toBe(false);
    for (const state of ["confirmed", "delivering", "complete"] as const) expect(valueMovedBeforeConfirm(o, { ...lower, state }, S, T), state).toBe(false);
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
    expect(told).toEqual([{ kind: "offer-value-changed", campaignId: "camp", offerId: OFFER_ID, partId: "g1", state: "accepted", valueVersion: offerValueVersion(withPart(theOffer(), "g1", { agreedValueMinor: 200000 }), S, T) }]);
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
