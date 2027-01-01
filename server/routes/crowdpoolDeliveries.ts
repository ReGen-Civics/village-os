/**
 * THE DELIVERY ROUTES (the coordinator's K15; lane FLOW). FLOW owns deliveries, so it owns their doors:
 *
 *   POST /api/crowdpool/deliveries/:id/yes                    the person's own yes to their money_in record (E1)
 *   POST /api/crowdpool/deliveries/:id/said                   the person's own "I've delivered this" (L14)
 *   GET  /api/admin/crowdpool/campaigns/:id/deliveries        a campaign's deliveries, for its stewards
 *   POST /api/admin/crowdpool/deliveries/:id/confirm          the first key (cash with the day it arrived)
 *   POST /api/admin/crowdpool/deliveries/:id/second-key       cash and goods: money_in's own sign-off (E2), behind cash.pay
 *   GET  /api/admin/crowdpool/second-key-waits                K43 a: the records waiting for the caller's second key, behind cash.pay
 *   POST /api/admin/crowdpool/deliveries/:id/pause            pause or resume a delivery's chase
 *   POST /api/admin/crowdpool/deliveries/:id/issue            settle what a confirmed delivery still owes
 *   POST /api/admin/crowdpool/offers/:id/lease                record the offer's lot lease again (R19), if it is due
 *
 * THE LEASE AFTER AN ISSUE (R19, K17, K24). Every press that issues units hands the offer and the person to the step
 * after the issue, which runs once the press has committed: the lot's lease is recorded once the person holds its N
 * units, and locked through ECON's doors (`leaseLedger`, both or neither). A refusal is a state, written to the offer's
 * history for its stewards; the retry route asks again.
 *
 * Every rule lives in server/lib/crowdpoolDelivery.ts; this file only reads a request, asks the one gate, and answers.
 *
 * WHO. Each route mounts behind `requireModule("crowdpool")` itself, so it answers 404 with the module off whatever
 * order the server registers things in. The steward routes ask the one capability gate for `crowdpool.manage`
 * (`guardCapability`, which answers 401 or 403 itself) before they read or write anything. The yes and the "said" are
 * the signed-in person's own: only the person a delivery pays may give them, and anybody else gets the same 404 as a
 * delivery that does not exist, so the route never says whose a delivery is.
 *
 * K6, K10 at the keys: the press carries the presser's account, their verified address (the entrance's, else their
 * account's) and the live holders of the power, so a steward named on the offer by either is refused, and the
 * answer is `NOTICE_REQUIRED` when every holder is named on it.
 *
 * JOBS NEVER RELEASE VALUE: every issuing press here is a person's request through the gate.
 */
import type { Express, NextFunction, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import type { Capability } from "../../shared/capabilities";
import { requireModule } from "../lib/modules";
import {
  MONEY_IN_BUSY,
  issueConfirmedDelivery,
  pressWaits,
  personSaysYes,
  pressDeliveryKey,
  saySaidDelivered,
  secondKeyWaits,
  setDeliveryPaused,
  signOffDelivery,
  type DeliveryDeps,
  type MoneyInSeam,
} from "../lib/crowdpoolDelivery";
import { campaignRate, deliveriesOfCampaign, deliveryStore, secondKeyCandidates, userNamesOf, type MoneyInReader } from "../repos/flowStore";
import { readTestMark } from "../repos/crowdpool";
import { PlaceBusyError, askLeaseForOffer, type LeaseLedger } from "../lib/crowdpoolLots";
import { crowdpoolLeaseDeps } from "../lib/crowdpoolLeaseLedger";
import { namedOn } from "../lib/crowdpoolNotice";
import { offerById, offerIdOfDelivery } from "../repos/crowdpoolOffers";
import { personKeyOf } from "../../shared/crowdpool";

export const MANAGE = "crowdpool.manage" as Capability;
/**
 * money_in's sign-off power (investor-path R2; E2E phase 2): the second key's door. Its holders are the ones money_in
 * counts as signers (`signoffHolders`), so a treasurer who holds it and is no crowdpool steward signs, and a steward
 * who does not hold it never does. Never `crowdpool.manage`.
 */
export const SIGNOFF = "cash.pay" as Capability;

export interface CrowdpoolDeliveryRouteDeps {
  getPool(): Pool;
  guardCapability(req: Request, res: Response, cap: Capability): Promise<boolean>;
  authedUser(req: Request): Promise<any | null>;
  /** Who holds a power now (server/lib/holdersNow.ts), without the admin short-circuit. */
  liveHoldersOf(capability: string): Promise<string[]>;
  /** The address this device proved at the entrance (EntranceHandle.verifiedAddress), when it proved one. */
  verifiedAddress?(req: Request): Promise<string | null>;
  /** The live holders of money_in's sign-off power, from the server gate (E2). Never from a request body. */
  signoffHolders(): Promise<string[]>;
  /** The economics lane's money_in, through `moneyInSeamFrom`; null while it is not wired (K1). */
  moneyIn(): MoneyInSeam | null;
  /** money_in's own record per id, for `held` (R35) and the fingerprint (E1); absent while it is not wired. */
  moneyInOf?: MoneyInReader;
  /** ECON's lock and release for a lot lease, together (`crowdpoolLeaseLedger`); null while they are not wired. */
  leaseLedger?: LeaseLedger | null;
  /** The village's calendar day, YYYY-MM-DD. */
  today(): string;
  now(): Date;
}

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CHANNELS = new Set(["zeffy", "bank", "cash", "card", "other"]);

/** The HTTP answer for each refusal a press can meet. */
const STATUS: Record<string, number> = {
  NOT_FOUND: 404,
  NOT_YOURS: 404,
  OWN_DELIVERY: 403,
  NOTICE_REQUIRED: 409,
  OFFER_NOT_CONFIRMED: 409,
  ALREADY_CONFIRMED: 409,
  ALREADY_SIGNED_OFF: 409,
  PAUSED: 409,
  NOT_CONFIRMED: 409,
  NOT_THROUGH_MONEY_IN: 409,
  NOT_RECORDED_IN_MONEY_IN: 409,
  MONEY_IN_REFUSED: 409,
  RECEIVED_ON_REQUIRED: 400,
  RECEIVED_ON_INVALID: 400,
  NO_ACTOR: 401,
  // The lease (R19): a refusal is a state the steward reads, and the offer's own absence a 404.
  OFFER_NOT_FOUND: 404,
  OFFER_HOLDS_NO_LOT: 409,
  LOT_MINIMUM_UNSET: 409,
  NO_ACCOUNT: 409,
  TOKEN_UNREGISTERED: 409,
  LEASE_RATE_UNSET: 409,
  LEASE_UNITS_SHORT: 409,
  LOT_NOT_HELD_FOR_PERSON: 409,
  LOT_ALREADY_LEASED: 409,
  LEDGER_LOCK_REFUSED: 409,
  LEASE_RACED: 409,
  // K46 (c): a TEST campaign issues, leases and posts nothing; the press is refused, never an error.
  TEST_CAMPAIGN: 409,
  // K47: a write under a campaign or an offer that a removal took meanwhile writes nothing and says which is gone.
  CAMPAIGN_GONE: 404,
  OFFER_GONE: 404,
  // K56 point 5: a press whose lock was not granted within 5 s; nothing was written, and pressing again is safe.
  BUSY: 503,
  // K58 point 5 (F23): cash names how it arrived; refused before anything is confirmed.
  CHANNEL_INVALID: 400,
};

function refusal(res: Response, r: { code: string; moneyInCode?: string; error?: string; reason?: string }): Response {
  // Somebody else's delivery answers exactly as a missing one, so the route never says whose a delivery is.
  const code = r.code === "NOT_YOURS" ? "NOT_FOUND" : r.code;
  // money_in lost every race it allows itself (ECON's `busy`): nothing was refused, so the answer is "press again".
  const status = r.moneyInCode === MONEY_IN_BUSY ? 503 : (STATUS[code] ?? 409);
  // K60 G3: money_in's own words for a refusal it gave before anything was confirmed.
  return res.status(status).json({ error: code, ...(r.moneyInCode ? { moneyInCode: r.moneyInCode } : {}), ...(r.reason ? { message: r.reason } : {}) });
}

export function register(app: Express, deps: CrowdpoolDeliveryRouteDeps): void {
  const gate = requireModule("crowdpool");
  const withModule = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    gate(req, res, () => {
      fn(req, res).catch(next);
    });

  /** The lease for an offer's lot, and what it came to written for the stewards (once per change). */
  const lease = (offerId: string, userId: string | null, recordedBy: string) => {
    const pool = deps.getPool();
    return askLeaseForOffer(pool, { offerId, userId, recordedBy }, crowdpoolLeaseDeps(pool, () => deps.now(), deps.leaseLedger ?? null));
  };

  const deliveryDeps = (): DeliveryDeps => ({
    pool: deps.getPool(),
    store: deliveryStore,
    context: campaignRate,
    moneyIn: deps.moneyIn(),
    now: () => deps.now(),
    today: () => deps.today(),
    // R19: once units issue, the offer's lot lease (after the press commits; a refusal is a state, never an error).
    afterIssue: (e) => lease(e.offerId, e.userId, "the village"),
  });

  /** EVERY address the presser holds: the one their device proved at the entrance AND their account's own (K10). */
  const addressesOf = async (req: Request, user: any): Promise<string[]> => {
    const proved = deps.verifiedAddress ? await deps.verifiedAddress(req).catch(() => null) : null;
    const own = typeof user?.email === "string" && user.email.trim() ? user.email : null;
    return [proved, own].filter((a): a is string => typeof a === "string" && a.trim() !== "");
  };

  // ── The person's own yes (E1) ──
  app.post(
    "/api/crowdpool/deliveries/:id/yes",
    withModule(async (req, res) => {
      const user = await deps.authedUser(req);
      if (!user) return res.status(401).json({ error: "auth_required" });
      const id = String(req.params.id ?? "");
      const fingerprint = typeof req.body?.fingerprint === "string" ? req.body.fingerprint.trim() : "";
      if (!ID.test(id)) return res.status(404).json({ error: "NOT_FOUND" });
      if (!fingerprint || fingerprint.length > 128) return res.status(400).json({ error: "FINGERPRINT_REQUIRED" });
      const r = await personSaysYes(deliveryDeps(), { deliveryId: id, userId: String(user.id), fingerprint });
      return r.ok ? res.json({ ok: true }) : refusal(res, r);
    }),
  );

  // ── The person's own "I've delivered this" (L14) ──
  app.post(
    "/api/crowdpool/deliveries/:id/said",
    withModule(async (req, res) => {
      const user = await deps.authedUser(req);
      if (!user) return res.status(401).json({ error: "auth_required" });
      const id = String(req.params.id ?? "");
      if (!ID.test(id)) return res.status(404).json({ error: "NOT_FOUND" });
      const r = await saySaidDelivered(deliveryDeps(), { deliveryId: id, userId: String(user.id) });
      return r.ok ? res.json({ ok: true, fresh: r.fresh }) : refusal(res, r);
    }),
  );

  // ── The stewards' list ──
  app.get(
    "/api/admin/crowdpool/campaigns/:id/deliveries",
    withModule(async (req, res) => {
      if (!(await deps.guardCapability(req, res, MANAGE))) return;
      const id = String(req.params.id ?? "");
      if (!ID.test(id)) return res.status(404).json({ error: "NOT_FOUND" });
      const deliveries = await deliveriesOfCampaign(deps.getPool(), id, { moneyInOf: deps.moneyInOf });
      // K60 G1, G2: what each confirmed delivery that waits for a press still waits for, read now ([] when nothing does).
      const waits = await pressWaits(deliveryDeps(), id);
      // Its units are the ones a press would earn now, at today's rate (H4), never what an earlier rate made of it.
      return res.json({
        deliveries: deliveries.map((d) => {
          const w = waits.get(d.id);
          return w ? { ...d, waitsNow: w.waits, tokenUnits: w.units } : d;
        }),
      });
    }),
  );

  // ── K43 (a): what a cash key holder reads before the second key ──
  // A cash key holder who is no crowdpool steward (a two-key village) reads the records waiting for their second key,
  // behind the second key's own power alone: only what the signer needs, never one of their own, never the person's
  // fingerprint (E1). Give the second key above; decline is ECON's door (`/money-in/:id/decline`), behind cash.pay too.
  app.get(
    "/api/admin/crowdpool/second-key-waits",
    withModule(async (req, res) => {
      if (!(await deps.guardCapability(req, res, SIGNOFF))) return;
      const user = await deps.authedUser(req);
      if (!user) return res.status(401).json({ error: "auth_required" });
      const pool = deps.getPool();
      const candidates = await secondKeyCandidates(pool);
      // Which really wait is money_in's to say: without its reader, none can be shown as waiting.
      const records = candidates.length > 0 && deps.moneyInOf ? await deps.moneyInOf(candidates.map((c) => c.moneyInId)) : new Map();
      const ids = candidates.flatMap((c) => [c.recipientUserId, c.confirmedBy, records.get(c.moneyInId)?.userId, records.get(c.moneyInId)?.recordedBy]).filter((v): v is string => typeof v === "string" && v !== "");
      const names = await userNamesOf(pool, ids);
      const waiting = secondKeyWaits(candidates, records, { id: String(user.id), emailKeys: await addressesOf(req, user) }, (id) => names.get(id) ?? null);
      // K46: a record of a campaign marked TEST says so (`test: true`, and no key on any other), so its signer reads
      // that this key is never given before pressing it. The mark is read where ENGINE keeps it, every time.
      const marked = new Set<string>();
      for (const id of Array.from(new Set(waiting.map((w) => w.campaignId)))) if (await readTestMark(pool, id)) marked.add(id);
      return res.json({ waiting: waiting.map((w) => (marked.has(w.campaignId) ? { ...w, test: true } : w)) });
    }),
  );

  /** The person behind a press, after the gate for its power passed, with what K6 needs to know about them. */
  const steward = async (req: Request, res: Response, power: Capability = MANAGE): Promise<{ id: string; emailKeys: string[]; deliveryId: string } | null> => {
    if (!(await deps.guardCapability(req, res, power))) return null;
    const user = await deps.authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    const deliveryId = String(req.params.id ?? "");
    if (!ID.test(deliveryId)) {
      res.status(404).json({ error: "NOT_FOUND" });
      return null;
    }
    return { id: String(user.id), emailKeys: await addressesOf(req, user), deliveryId };
  };

  /**
   * K49 point 12 (the review's L3): whether the presser is anybody the offer names, by account or by any address they
   * hold. A pause and a lease ask it as the keys do: nobody answers their own offer.
   */
  const namesPresser = async (offerId: string | null, s: { id: string; emailKeys: readonly string[] }): Promise<boolean> => {
    const rec = offerId ? await offerById(deps.getPool(), offerId) : null;
    if (!rec) return false;
    const named = namedOn(rec);
    return named.userIds.has(s.id) || s.emailKeys.some((k) => {
      const key = personKeyOf(k);
      return key !== null && named.emailKeys.has(key);
    });
  };

  // ── The first key ──
  app.post(
    "/api/admin/crowdpool/deliveries/:id/confirm",
    withModule(async (req, res) => {
      const s = await steward(req, res);
      if (!s) return;
      const receivedOn = req.body?.receivedOn ?? null;
      if (receivedOn !== null && (typeof receivedOn !== "string" || !DAY.test(receivedOn))) return res.status(400).json({ error: "RECEIVED_ON_INVALID" });
      const channel = req.body?.channel ?? null;
      if (channel !== null && !CHANNELS.has(String(channel))) return res.status(400).json({ error: "CHANNEL_INVALID" });
      const r = await pressDeliveryKey(deliveryDeps(), {
        deliveryId: s.deliveryId, by: s.id, byEmailKeys: s.emailKeys, receivedOn, channel, holders: await deps.liveHoldersOf(MANAGE),
      });
      return r.ok ? res.json({ ok: true, outcome: r.outcome }) : refusal(res, r);
    }),
  );

  // ── The second key on cash and goods: money_in's sign-off, behind the sign-off power ──
  app.post(
    "/api/admin/crowdpool/deliveries/:id/second-key",
    withModule(async (req, res) => {
      const s = await steward(req, res, SIGNOFF);
      if (!s) return;
      const r = await signOffDelivery(deliveryDeps(), { deliveryId: s.deliveryId, by: s.id, byEmailKeys: s.emailKeys, signoffHolders: await deps.signoffHolders() });
      return r.ok ? res.json({ ok: true, issued: r.issued }) : refusal(res, r);
    }),
  );

  // ── Pause or resume the chase ──
  app.post(
    "/api/admin/crowdpool/deliveries/:id/pause",
    withModule(async (req, res) => {
      const s = await steward(req, res);
      if (!s) return;
      if (typeof req.body?.paused !== "boolean") return res.status(400).json({ error: "PAUSED_REQUIRED" });
      if (await namesPresser(await offerIdOfDelivery(deps.getPool(), s.deliveryId), s)) return res.status(403).json({ error: "OWN_DELIVERY" });
      const r = await setDeliveryPaused(deliveryDeps(), { deliveryId: s.deliveryId, paused: req.body.paused });
      return r.ok ? res.json({ ok: true }) : refusal(res, r);
    }),
  );

  // ── The lease for an offer's lot, asked again by a steward (R19) ──
  app.post(
    "/api/admin/crowdpool/offers/:id/lease",
    withModule(async (req, res) => {
      if (!(await deps.guardCapability(req, res, MANAGE))) return;
      const user = await deps.authedUser(req);
      if (!user) return res.status(401).json({ error: "auth_required" });
      const offerId = String(req.params.id ?? "");
      if (!ID.test(offerId)) return res.status(404).json({ error: "OFFER_NOT_FOUND" });
      // Whose units: a holder the steward names, else everyone the offer holds the lot for, the maker first.
      const named = req.body?.userId;
      if (named !== undefined && named !== null && (typeof named !== "string" || !ID.test(named))) return res.status(400).json({ error: "USER_ID_INVALID" });
      if (await namesPresser(offerId, { id: String(user.id), emailKeys: await addressesOf(req, user) })) return res.status(403).json({ error: "OWN_DELIVERY" });
      let r: Awaited<ReturnType<typeof lease>>;
      try {
        r = await lease(offerId, typeof named === "string" ? named : null, String(user.id));
      } catch (err) {
        // Another press holds the lot's place lock: nothing was written, and asking again in a moment is the answer.
        if (err instanceof PlaceBusyError) return res.status(409).json({ error: "PLACE_BUSY" });
        throw err;
      }
      if (r.ok) return res.json({ ok: true, leaseId: r.leaseId, units: r.units, duplicate: r.duplicate, ledgerLocked: r.ledgerLocked });
      return res.status(STATUS[r.code] ?? 409).json({ error: r.code });
    }),
  );

  // ── Settle what a confirmed delivery still owes ──
  app.post(
    "/api/admin/crowdpool/deliveries/:id/issue",
    withModule(async (req, res) => {
      const s = await steward(req, res);
      if (!s) return;
      const receivedOn = req.body?.receivedOn ?? null;
      if (receivedOn !== null && (typeof receivedOn !== "string" || !DAY.test(receivedOn))) return res.status(400).json({ error: "RECEIVED_ON_INVALID" });
      const channel = req.body?.channel ?? null;
      if (channel !== null && !CHANNELS.has(String(channel))) return res.status(400).json({ error: "CHANNEL_INVALID" });
      const r = await issueConfirmedDelivery(deliveryDeps(), s.deliveryId, { receivedOn, channel, by: s.id, byEmailKeys: s.emailKeys });
      return r.ok ? res.json({ ok: true, outcome: r.outcome }) : refusal(res, r);
    }),
  );
}
