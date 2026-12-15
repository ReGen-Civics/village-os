/**
 * MONEY IN'S STEWARD DOORS (lane ECON; the coordinator, integration PR #2502). Every rule lives in
 * server/lib/moneyIn.ts; this file only reads a request, asks the one gate, and answers.
 *
 *   GET  /api/admin/crowdpool/cash-tokens                 the legal switch and the cash it holds (K13: read only)
 *   GET  /api/admin/crowdpool/money-in/debts              every reversed record still owing (K17), for its stewards
 *   GET  /api/admin/crowdpool/money-in/:id                one record for its stewards, a waiting first press on it included
 *   POST /api/admin/crowdpool/money-in/:id/reverse        {reason}: the money never arrived (K17 when a lock stands)
 *   POST /api/admin/crowdpool/money-in/:id/decline        {reason}: a sign-off holder's no, before it issues
 *   POST /api/admin/crowdpool/money-in/:id/write-off      {note}: K24, the first or the second steward's press
 *   POST /api/admin/crowdpool/money-in/:id/restate-voice  {basisMinor}: K25, the first or the second steward's press
 *   POST /api/crowdpool/money-in/not-mine                 {fingerprint, reason?}: K41 d, the person's own "not mine"
 *
 * The last is the person's door, not a steward's: signed in, on their own record only, found by the fingerprint they
 * were shown beside their yes. It asks no capability.
 *
 * WHO. Each route mounts behind `requireModule("crowdpool")` itself and asks the one capability gate
 * (`guardCapability`, which answers 401 or 403 itself) before it reads anything: `crowdpool.manage` for the stewards'
 * doors. Reverse moves money, so its presser must also hold money_in's sign-off power, `cash.pay`, checked here.
 * DECLINE IS THE SECOND KEY'S "NO" (K42, the coordinator, 14 Dec 2026): it asks exactly what the second key asks, the
 * gate for `cash.pay` and never `crowdpool.manage`, so in a two-key village, where stewards record and cash key holders
 * sign, the people who sign are the people who can decline. The record's own rule then refuses the person it pays, its
 * recorder while another holder could act, and anyone the sign-off holders do not name. Nobody acts on their OWN record: not the record's
 * account, and no address of theirs (the one their device proved at the entrance, or their account's) naming the
 * record's person by K26's key (`personKeyOf` from the crowdpool contract). A write-off's or a restatement's second
 * press must come from another person by the same key, and a restatement's at the same value.
 *
 * THE CHECK ORDER, which the permission matrix reads: the gate, then the id's shape, then the body (reverse and
 * decline need a reason before anything is looked up), then the record. A write-off and a restatement look their
 * record up first: a write-off's second press may carry no note, and a restatement's value is judged by money_in.
 *
 * K13: the cash-tokens door only reads. The legal switch, `crowdpool.cash_tokens_on`, changes only through its own
 * dial path; nothing here writes it.
 */
import type { Express, NextFunction, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import type { Capability } from "../../shared/capabilities";
import { personKeysOf, samePerson } from "../../shared/moneyIn";
import { requireModule } from "../lib/modules";
import {
  cashTokensOn,
  declineMoneyIn,
  disownMoneyIn,
  heldMoneyInCounts,
  moneyInDebts,
  moneyInFor,
  moneyInRecord,
  pressMoneyInRestatement,
  pressMoneyInWriteOff,
  reverseMoneyIn,
  type MoneyInRefusalCode,
} from "../lib/moneyIn";

export const MANAGE = "crowdpool.manage" as Capability;
/** money_in's sign-off power (E2), wired in server/index.ts as `liveHoldersOf("cash.pay")`. */
export const CASH_KEY = "cash.pay";
/** The same power as the gate asks it: the second key's door, and so the decline's (K42). Never `crowdpool.manage`. */
export const SIGNOFF = CASH_KEY as Capability;

/** The money_in calls the routes make: the real ones, or a test's stand-ins. */
export interface MoneyInRouteSeam {
  cashTokensOn: typeof cashTokensOn;
  heldMoneyInCounts: typeof heldMoneyInCounts;
  moneyInDebts: typeof moneyInDebts;
  moneyInRecord: typeof moneyInRecord;
  reverseMoneyIn: typeof reverseMoneyIn;
  declineMoneyIn: typeof declineMoneyIn;
  pressMoneyInWriteOff: typeof pressMoneyInWriteOff;
  pressMoneyInRestatement: typeof pressMoneyInRestatement;
  moneyInFor: typeof moneyInFor;
  disownMoneyIn: typeof disownMoneyIn;
}

export const MONEY_IN_SEAM: MoneyInRouteSeam = {
  cashTokensOn,
  heldMoneyInCounts,
  moneyInDebts,
  moneyInRecord,
  reverseMoneyIn,
  declineMoneyIn,
  pressMoneyInWriteOff,
  pressMoneyInRestatement,
  moneyInFor,
  disownMoneyIn,
};

export interface CrowdpoolMoneyInRouteDeps {
  getPool(): Pool;
  guardCapability(req: Request, res: Response, cap: Capability): Promise<boolean>;
  authedUser(req: Request): Promise<any | null>;
  /** Who holds a power now (server/lib/holdersNow.ts), without the admin short-circuit. */
  liveHoldersOf(capability: string): Promise<string[]>;
  /** The address this device proved at the entrance, when it proved one. */
  verifiedAddress?(req: Request): Promise<string | null>;
  /** A member's account by id (its `email` is read for K26), or null. */
  userById(id: string): unknown;
  now(): Date;
  /** For tests only: stand-ins for the money_in calls. */
  seam?: Partial<MoneyInRouteSeam>;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The HTTP answer for each refusal money_in can give. */
const STATUS: Record<MoneyInRefusalCode, number> = {
  invalid: 400,
  rate_unset: 409,
  too_large: 409,
  duplicate_receipt: 409,
  not_found: 404,
  not_yours: 404,
  not_the_record: 409,
  wrong_state: 409,
  signoff_self: 403,
  signoff_not_role: 403,
  signoff_recorder: 403,
  held: 409,
  ledger_refused: 409,
  writeoff_needs_two: 403,
  currency_unset: 409,
  needs_two_stewards: 403,
  busy: 503,
  test_campaign: 409,
};

function refusal(res: Response, r: { code: MoneyInRefusalCode; error: string }): Response {
  return res.status(STATUS[r.code] ?? 409).json({ error: r.code, message: r.error });
}

export function registerCrowdpoolMoneyInRoutes(app: Express, deps: CrowdpoolMoneyInRouteDeps): void {
  const seam: MoneyInRouteSeam = { ...MONEY_IN_SEAM, ...(deps.seam ?? {}) };
  const gate = requireModule("crowdpool");
  const withModule = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    gate(req, res, () => {
      fn(req, res).catch(next);
    });

  /** EVERY address the presser holds: the one their device proved at the entrance AND their account's own. */
  const addressesOf = async (req: Request, user: any): Promise<string[]> => {
    const proved = deps.verifiedAddress ? await deps.verifiedAddress(req).catch(() => null) : null;
    const own = typeof user?.email === "string" && user.email.trim() ? user.email : null;
    return [proved, own].filter((a): a is string => typeof a === "string" && a.trim() !== "");
  };

  /** The presser, after the gate for the door's power passed: their account and their K26 person keys. */
  const steward = async (req: Request, res: Response, power: Capability = MANAGE): Promise<{ id: string; keys: string[] } | null> => {
    if (!(await deps.guardCapability(req, res, power))) return null;
    const user = await deps.authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    return { id: String(user.id), keys: personKeysOf(await addressesOf(req, user)) };
  };

  /** Whether a record is the presser's own: the same account, or an address naming its person (K26). */
  const ownRecord = async (me: { id: string; keys: string[] }, personId: string): Promise<boolean> => {
    const person: any = await Promise.resolve(deps.userById(personId)).catch(() => null);
    return samePerson({ id: personId, keys: personKeysOf([person?.email]) }, me);
  };

  const reasonOf = (req: Request): string | null => {
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    return reason === "" || reason.length > 2000 ? null : reason;
  };

  // ── The legal switch and the cash it holds (K13: read only) ──
  app.get(
    "/api/admin/crowdpool/cash-tokens",
    withModule(async (req, res) => {
      if (!(await deps.guardCapability(req, res, MANAGE))) return;
      const counts = await seam.heldMoneyInCounts(deps.getPool());
      return res.json({ on: seam.cashTokensOn(), heldRecords: counts.village.records, heldUnits: counts.village.units, byCampaign: counts.byCampaign });
    }),
  );

  // ── Every reversed record still owing (K17) ──
  app.get(
    "/api/admin/crowdpool/money-in/debts",
    withModule(async (req, res) => {
      if (!(await deps.guardCapability(req, res, MANAGE))) return;
      return res.json({ debts: await seam.moneyInDebts(deps.getPool()) });
    }),
  );

  // ── One record, for its stewards: what the room shows after a reload, a waiting first press included ──
  app.get(
    "/api/admin/crowdpool/money-in/:id",
    withModule(async (req, res) => {
      if (!(await deps.guardCapability(req, res, MANAGE))) return;
      const id = String(req.params.id ?? "");
      if (!ID.test(id)) return res.status(404).json({ error: "not_found" });
      const record = await seam.moneyInRecord(deps.getPool(), id);
      if (!record) return res.status(404).json({ error: "not_found" });
      // The fingerprint is what the person confirms (E1): nobody else reads it, a steward included.
      const { fingerprint: _theirs, ...shown } = record;
      return res.json({ record: shown });
    }),
  );

  // ── Reverse: the money never arrived ──
  app.post(
    "/api/admin/crowdpool/money-in/:id/reverse",
    withModule(async (req, res) => {
      const me = await steward(req, res);
      if (!me) return;
      const id = String(req.params.id ?? "");
      if (!ID.test(id)) return res.status(404).json({ error: "not_found" });
      const reason = reasonOf(req);
      if (!reason) return res.status(400).json({ error: "reason_required" });
      if (!(await deps.liveHoldersOf(CASH_KEY)).includes(me.id)) return res.status(403).json({ error: "not_a_holder" });
      const record = await seam.moneyInRecord(deps.getPool(), id);
      if (!record) return res.status(404).json({ error: "not_found" });
      if (await ownRecord(me, record.userId)) return res.status(403).json({ error: "own_record" });
      const r = await seam.reverseMoneyIn(deps.getPool(), { id, by: me.id, reason, now: deps.now() });
      return r.ok ? res.json({ ok: true, duplicate: r.duplicate, record: r.record }) : refusal(res, r);
    }),
  );

  // ── Decline: a sign-off holder's no, before it issues: the second key's door, `cash.pay` alone (K42) ──
  app.post(
    "/api/admin/crowdpool/money-in/:id/decline",
    withModule(async (req, res) => {
      const me = await steward(req, res, SIGNOFF);
      if (!me) return;
      const id = String(req.params.id ?? "");
      if (!ID.test(id)) return res.status(404).json({ error: "not_found" });
      const reason = reasonOf(req);
      if (!reason) return res.status(400).json({ error: "reason_required" });
      const record = await seam.moneyInRecord(deps.getPool(), id);
      if (!record) return res.status(404).json({ error: "not_found" });
      if (await ownRecord(me, record.userId)) return res.status(403).json({ error: "own_record" });
      const signoffHolders = await deps.liveHoldersOf(CASH_KEY);
      const r = await seam.declineMoneyIn(deps.getPool(), { id, signerId: me.id, signoffHolders, reason, now: deps.now() });
      return r.ok ? res.json({ ok: true, duplicate: r.duplicate, record: r.record }) : refusal(res, r);
    }),
  );

  // ── K41 d: the person's own "not mine", beside their yes ──
  // E1's twin. The yes is FLOW's delivery door, which sends the fingerprint the person was shown; this sends the same
  // fingerprint, so the person disowns exactly the record they read, and only their own: the fingerprint is looked for
  // among the signed-in account's records alone, and no steward power is asked or needed. money_in then lets it end
  // before their yes, or while a hold keeps it from issuing; once confirmed and moving, only a sign-off holder declines.
  app.post(
    "/api/crowdpool/money-in/not-mine",
    withModule(async (req, res) => {
      const user = await deps.authedUser(req);
      if (!user) return res.status(401).json({ error: "auth_required" });
      const fingerprint = typeof req.body?.fingerprint === "string" ? req.body.fingerprint.trim() : "";
      if (!fingerprint || fingerprint.length > 128) return res.status(400).json({ error: "fingerprint_required" });
      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
      if (reason.length > 2000) return res.status(400).json({ error: "invalid", message: "a reason is up to 2000 characters" });
      const userId = String(user.id);
      const mine = (await seam.moneyInFor(deps.getPool(), userId)).find((r) => r.fingerprint === fingerprint);
      if (!mine) return res.status(404).json({ error: "not_found" });
      const r = await seam.disownMoneyIn(deps.getPool(), { id: mine.id, userId, ...(reason ? { reason } : {}), now: deps.now() });
      return r.ok ? res.json({ ok: true, duplicate: r.duplicate, status: r.record.status }) : refusal(res, r);
    }),
  );

  // ── K24's write-off: the first steward's press, or the second, different person's ──
  app.post(
    "/api/admin/crowdpool/money-in/:id/write-off",
    withModule(async (req, res) => {
      const me = await steward(req, res);
      if (!me) return;
      const id = String(req.params.id ?? "");
      if (!ID.test(id)) return res.status(404).json({ error: "not_found" });
      const record = await seam.moneyInRecord(deps.getPool(), id);
      if (!record) return res.status(404).json({ error: "not_found" });
      if (await ownRecord(me, record.userId)) return res.status(403).json({ error: "own_record" });
      const note = typeof req.body?.note === "string" ? req.body.note : "";
      const stewardHolders = await deps.liveHoldersOf(MANAGE);
      const r = await seam.pressMoneyInWriteOff(deps.getPool(), { id, by: me.id, byKeys: me.keys, note, stewardHolders, now: deps.now() });
      return r.ok ? res.json({ ok: true, stage: r.stage, duplicate: r.duplicate, record: r.record }) : refusal(res, r);
    }),
  );

  // ── K25's restatement: the first steward's press, or the second, different person's at the same value ──
  app.post(
    "/api/admin/crowdpool/money-in/:id/restate-voice",
    withModule(async (req, res) => {
      const me = await steward(req, res);
      if (!me) return;
      const id = String(req.params.id ?? "");
      if (!ID.test(id)) return res.status(404).json({ error: "not_found" });
      const record = await seam.moneyInRecord(deps.getPool(), id);
      if (!record) return res.status(404).json({ error: "not_found" });
      if (await ownRecord(me, record.userId)) return res.status(403).json({ error: "own_record" });
      const basisMinor = req.body?.basisMinor;
      const stewardHolders = await deps.liveHoldersOf(MANAGE);
      const r = await seam.pressMoneyInRestatement(deps.getPool(), { id, by: me.id, byKeys: me.keys, basisMinor, stewardHolders, now: deps.now() });
      return r.ok ? res.json({ ok: true, stage: r.stage, duplicate: r.duplicate, record: r.record }) : refusal(res, r);
    }),
  );
}
