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
 * That the store's SQL does what the stand-in assumes is crowdpoolVillage.test.ts's, against a real schema.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkOffer, inTier, OFFER_STATES, partValue, type Offer, type OfferPart } from "../../shared/crowdpool";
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
    if (/^UPDATE `crowdpool_offer_parts` SET `agreed_value_minor` = \?/.test(sql)) {
      // As the store's WHERE answers it: never cash, VALUE_OPEN (no answered part of a confirmed-tier offer), and on a
      // clear VALUE_CLEARABLE (no counted part of an accepted offer).
      const [v, by, , offerId, partId] = args as [number | null, string | null, Date | null, string, string];
      const rec = mem.offers.get(offerId);
      const p = rec?.offer.parts.find((x: OfferPart) => x.id === partId);
      if (!p || p.kind === "cash" || (inTier(rec.offer.state, "confirmed") && p.addOn !== "pending")) return [{ affectedRows: 0 }, []];
      if (sql.includes(VALUE_CLEARABLE) && rec.offer.state === "accepted" && (p.addOn === undefined || p.addOn === "accepted")) return [{ affectedRows: 0 }, []];
      p.agreedValueMinor = v;
      p.agreedBy = by;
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
    agreePartValueIf: (_db: unknown, id: string, partId: string, v: number | null, by: string, refuse: any, now: Date) => m.agreePartValueIf(conn, id, partId, v, by, refuse, now, lockedRead),
  };
});

const { offerValueVersion } = await import("../repos/crowdpoolOffers");
// The store's own locked writes, never the stand-ins the routes are handed above.
const { moveOfferIf, acceptAddOnIf, agreePartValue, agreePartValueIf, VALUE_CLEARABLE } = await vi.importActual<typeof import("../repos/crowdpoolOffers")>("../repos/crowdpoolOffers");
const { addOnAcceptRefusal, valueMoveBeforeConfirm, valueRequiredAfterAccept, register: registerAdmin } = await import("./crowdpoolAdmin");
const { confirmCheckOf, confirmRefusal, register: registerVillage } = await import("./crowdpoolVillage");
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
    expect(ok).toEqual({ ok: true });
    expect(mem.sql.map((s) => s.split(" ")[0])).toEqual(["SELECT", "READ", "SELECT", "READ", "UPDATE"]);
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
