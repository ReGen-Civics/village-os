/**
 * K46, with NO database: a TEST campaign's money in that never issued is removed for ENGINE's admin removal, all or
 * nothing. The statements are stood in for over an in-memory money_in, unit locks, their backing, the carry and the
 * ledger's keys, with a transaction that a rollback puts back exactly as it was. The database test for the same seam is
 * in server/moneyIn.test.ts, which CI runs.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";
import { canonicalJson } from "../shared/canonicalJson";
import { carryRateKey } from "../shared/crowdpool/tokens";
import { moneyInDeliveryKey } from "../shared/moneyIn";
import { EARNED_EQUITY, keys, villageId } from "./lib/economy";
import { REMOVAL_BATCH, deliveryReceipt, removeNeverIssuedMoneyIn } from "./lib/moneyIn";

const h = vi.hoisted(() => {
  type Row = Record<string, any>;
  type State = {
    rows: Map<string, Row>;
    ledger: Set<string>;
    backing: Array<{ lockId: string; recordId: string }>;
    locks: Map<string, { releasedAt: Date | null }>;
    carries: Map<string, { paidMinor: number; issuedUnits: number }>;
  };
  const fresh = (): State => ({ rows: new Map(), ledger: new Set(), backing: [], locks: new Map(), carries: new Map() });
  const copy = (s: State): State => ({
    rows: new Map(Array.from(s.rows, ([k, v]) => [k, { ...v }])),
    ledger: new Set(s.ledger),
    backing: s.backing.map((b) => ({ ...b })),
    locks: new Map(Array.from(s.locks, ([k, v]) => [k, { ...v }])),
    carries: new Map(Array.from(s.carries, ([k, v]) => [k, { ...v }])),
  });
  const box = { state: fresh(), saved: null as State | null, held: 0, poolWhileHeld: 0, connections: 0, raceAtBacking: false };
  const carryKey = (k: Record<string, string>) => [k.userId, k.tokenSlug, k.currency, k.rateKey, k.campaignId].join("|");
  /** A call on the pool while a connection is lent out is the freeze the house rule forbids; count it. */
  const touch = (db: any) => {
    if (db?.isPool && box.held > 0) box.poolWhileHeld++;
  };
  const fns = {
    async moneyInIdsForDeliveries(db: any, dedupeKeys: string[], receiptRefs: string[]) {
      touch(db);
      const keysLower = new Set(dedupeKeys.map((k) => k.toLowerCase()));
      return Array.from(box.state.rows.values())
        .filter((r) => keysLower.has(String(r.dedupeKey).toLowerCase()) || receiptRefs.includes(r.receiptRef))
        .map((r) => ({ id: r.id, earmark: r.earmark }))
        .sort((a, b) => (a.id < b.id ? -1 : 1));
    },
    async lockedMoneyInRowsByIds(db: any, ids: string[]) {
      touch(db);
      return ids.filter((id) => box.state.rows.has(id)).sort().map((id) => ({ ...box.state.rows.get(id) }));
    },
    async deleteNeverIssuedMoneyIn(db: any, ids: string[]) {
      touch(db);
      let n = 0;
      for (const id of ids) {
        const r = box.state.rows.get(id);
        if (r && r.status !== "issued" && r.issuedAt === null && r.issuedUnits === null && r.debtUnits === 0 && r.writtenOffUnits === 0) {
          box.state.rows.delete(id);
          n++;
        }
      }
      return n;
    },
    async carryRowsAt(db: any, ks: Array<Record<string, string>>) {
      touch(db);
      return ks.filter((k) => box.state.carries.has(carryKey(k))).map((k) => ({ ...k, ...box.state.carries.get(carryKey(k)) }));
    },
    async deleteEmptyCarry(db: any, k: Record<string, string>) {
      touch(db);
      const c = box.state.carries.get(carryKey(k));
      if (!c) return false;
      // As the statement's WHERE would, were it asked about a row that holds value.
      box.state.carries.delete(carryKey(k));
      return true;
    },
    async ledgerKeysAmong(db: any, ks: string[]) {
      touch(db);
      return ks.filter((k) => box.state.ledger.has(k));
    },
    async lockBackingOfRecords(db: any, ids: string[]) {
      touch(db);
      if (box.raceAtBacking) throw Object.assign(new Error("Deadlock found when trying to get lock"), { code: "ER_LOCK_DEADLOCK" });
      return box.state.backing.filter((b) => ids.includes(b.recordId)).map((b) => ({ ...b, releasedAt: box.state.locks.get(b.lockId)?.releasedAt ?? null }));
    },
    async backingRecordsOfLocks(db: any, lockIds: string[]) {
      touch(db);
      return box.state.backing.filter((b) => lockIds.includes(b.lockId)).map((b) => ({ ...b }));
    },
    async deleteLockBackingOfRecords(db: any, ids: string[]) {
      touch(db);
      const before = box.state.backing.length;
      box.state.backing = box.state.backing.filter((b) => !ids.includes(b.recordId));
      return before - box.state.backing.length;
    },
    async deleteReleasedUnitLocks(db: any, lockIds: string[]) {
      touch(db);
      let n = 0;
      for (const id of lockIds) {
        if (box.state.locks.get(id)?.releasedAt) {
          box.state.locks.delete(id);
          n++;
        }
      }
      return n;
    },
  };
  return { box, fns, fresh, copy, carryKey };
});

vi.mock("./repos/moneyIn", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./repos/moneyIn")>()),
  moneyInIdsForDeliveries: h.fns.moneyInIdsForDeliveries,
  lockedMoneyInRowsByIds: h.fns.lockedMoneyInRowsByIds,
  deleteNeverIssuedMoneyIn: h.fns.deleteNeverIssuedMoneyIn,
  carryRowsAt: h.fns.carryRowsAt,
  deleteEmptyCarry: h.fns.deleteEmptyCarry,
}));
vi.mock("./repos/unitLocks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./repos/unitLocks")>()),
  lockBackingOfRecords: h.fns.lockBackingOfRecords,
  backingRecordsOfLocks: h.fns.backingRecordsOfLocks,
  deleteLockBackingOfRecords: h.fns.deleteLockBackingOfRecords,
  deleteReleasedUnitLocks: h.fns.deleteReleasedUnitLocks,
}));
vi.mock("./repos/tokenLedger", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./repos/tokenLedger")>()),
  ledgerKeysAmong: h.fns.ledgerKeysAmong,
}));

const TEST = "c-test";
const REAL = "c-real";
const RATE = canonicalJson({ currencyDigits: 2, tokenDecimals: 0, tokensPerUnit: 1 });

const pool = {
  isPool: true,
  async query() {
    throw new Error("this test stands in for every statement; nothing reaches a pool directly");
  },
  async getConnection() {
    h.box.connections++;
    h.box.held++;
    let released = false;
    return {
      isConn: true,
      async beginTransaction() {
        h.box.saved = h.copy(h.box.state);
      },
      async commit() {
        h.box.saved = null;
      },
      async rollback() {
        if (h.box.saved) h.box.state = h.box.saved;
        h.box.saved = null;
      },
      release() {
        if (!released) h.box.held--;
        released = true;
      },
    };
  },
} as unknown as Pool;

/** One money-in record of a delivery, never issued unless the test says. */
function seed(id: string, deliveryId: string, over: Record<string, unknown> = {}): void {
  h.box.state.rows.set(id, {
    id,
    userId: "u-person",
    kind: "contribution",
    form: "goods",
    earmark: `campaign:${TEST}`,
    receiptRef: deliveryReceipt(deliveryId),
    dedupeKey: moneyInDeliveryKey(deliveryId),
    status: "awaiting_holder_yes",
    currency: "USD",
    tokenSlug: EARNED_EQUITY,
    rateSnapshot: RATE,
    postingKey: keys.moneyIn(villageId(), id),
    voicePostingKey: keys.moneyInVoice(villageId(), id),
    issuedAt: null,
    issuedUnits: null,
    debtUnits: 0,
    writtenOffUnits: 0,
    ...over,
  });
}
const carryAt = (campaignId: string) => h.carryKey({ userId: "u-person", tokenSlug: EARNED_EQUITY, currency: "USD", rateKey: String(carryRateKey(1)), campaignId });

beforeEach(() => {
  h.box.state = h.fresh();
  h.box.saved = null;
  h.box.held = 0;
  h.box.poolWhileHeld = 0;
  h.box.connections = 0;
  h.box.raceAtBacking = false;
});

describe("removing a TEST campaign's money in that never issued (K46), no database", () => {
  it("removes every record the deliveries had, standing and ended, with their released locks and empty carry rows, and nothing else", async () => {
    // d-1 was declined and recorded again (K41 c): its ended record is found by its receipt, its standing one by its key.
    seed("r-1a", "d-1", { status: "declined", dedupeKey: "ended:r-1a" });
    seed("r-1b", "d-1");
    seed("r-2", "d-2", { status: "held" });
    // Another delivery of the same campaign, not named, and a real campaign's record.
    seed("r-3", "d-3");
    seed("r-9", "d-9", { earmark: `campaign:${REAL}` });
    // A released lock only r-2 backed goes; a released lock r-2 and r-3 back stays, with only r-2's link removed.
    h.box.state.locks.set("lk-only", { releasedAt: new Date("2026-12-14T08:00:00Z") });
    h.box.state.locks.set("lk-shared", { releasedAt: new Date("2026-12-14T08:00:00Z") });
    h.box.state.backing.push({ lockId: "lk-only", recordId: "r-2" }, { lockId: "lk-shared", recordId: "r-2" }, { lockId: "lk-shared", recordId: "r-3" });
    // An empty carry row at the TEST campaign's key goes.
    h.box.state.carries.set(carryAt(TEST), { paidMinor: 0, issuedUnits: 0 });

    const out = await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: ["d-1", "d-2", "d-unknown", "d-1"] });
    expect(out).toEqual({ ok: true, removed: { recordIds: ["r-1a", "r-1b", "r-2"], lockIds: ["lk-only"], backings: 2, carries: 1 } });
    expect(Array.from(h.box.state.rows.keys()).sort()).toEqual(["r-3", "r-9"]);
    expect(Array.from(h.box.state.locks.keys())).toEqual(["lk-shared"]);
    expect(h.box.state.backing).toEqual([{ lockId: "lk-shared", recordId: "r-3" }]);
    expect(h.box.state.carries.size).toBe(0);
    expect(h.box.poolWhileHeld).toBe(0);
    expect(h.box.held).toBe(0);
  });

  it("refuses and removes nothing when any record issued, a reversed one that had issued included", async () => {
    for (const issued of [
      { status: "issued", issuedAt: new Date("2026-12-14T09:00:00Z"), issuedUnits: 500 },
      { status: "reversed", issuedAt: new Date("2026-12-14T09:00:00Z"), issuedUnits: 500, dedupeKey: "ended:r-x" },
    ]) {
      h.box.state = h.fresh();
      seed("r-ok", "d-ok");
      seed("r-x", "d-x", issued);
      const out = await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: ["d-ok", "d-x"] });
      expect(out).toMatchObject({ ok: false, code: "issued", recordIds: ["r-x"] });
      expect(Array.from(h.box.state.rows.keys()).sort()).toEqual(["r-ok", "r-x"]);
    }
  });

  it("refuses and removes nothing when any record touched a ledger: a posting under its key or its reversal, a debt, a write-off", async () => {
    const touches: Array<(id: string) => void> = [
      (id) => h.box.state.ledger.add(keys.moneyIn(villageId(), id)),
      (id) => h.box.state.ledger.add(keys.reversal(villageId(), keys.moneyIn(villageId(), id))),
      (id) => (h.box.state.rows.get(id)!.debtUnits = 40),
      (id) => (h.box.state.rows.get(id)!.writtenOffUnits = 40),
    ];
    for (const touch of touches) {
      h.box.state = h.fresh();
      seed("r-ok", "d-ok");
      seed("r-x", "d-x", { status: "reversed", dedupeKey: "ended:r-x" });
      h.box.state.carries.set(carryAt(TEST), { paidMinor: 0, issuedUnits: 0 });
      touch("r-x");
      const out = await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: ["d-ok", "d-x"] });
      expect(out).toMatchObject({ ok: false, code: "touched_ledger", recordIds: ["r-x"] });
      expect(Array.from(h.box.state.rows.keys()).sort()).toEqual(["r-ok", "r-x"]);
      expect(h.box.state.carries.size).toBe(1);
    }
  });

  it("refuses and removes nothing when the ledger holds a record's Voice posting or its reversal (X6, this branch)", async () => {
    for (const key of [(id: string) => keys.moneyInVoice(villageId(), id), (id: string) => keys.reversal(villageId(), keys.moneyInVoice(villageId(), id))]) {
      h.box.state = h.fresh();
      seed("r-ok", "d-ok");
      seed("r-x", "d-x");
      h.box.state.ledger.add(key("r-x"));
      const out = await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: ["d-ok", "d-x"] });
      expect(out).toMatchObject({ ok: false, code: "touched_ledger", recordIds: ["r-x"] });
      expect(h.box.state.rows.size).toBe(2);
    }
  });

  it("refuses and removes nothing while a lock any record backs still stands", async () => {
    seed("r-ok", "d-ok");
    seed("r-x", "d-x", { status: "held" });
    h.box.state.locks.set("lk", { releasedAt: null });
    h.box.state.backing.push({ lockId: "lk", recordId: "r-x" });
    const out = await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: ["d-ok", "d-x"] });
    expect(out).toMatchObject({ ok: false, code: "lock_stands", recordIds: ["r-x"] });
    expect(h.box.state.rows.size).toBe(2);
    expect(h.box.state.locks.size).toBe(1);
    expect(h.box.state.backing).toHaveLength(1);
  });

  it("refuses, before it locks anything, when a delivery's record belongs to another campaign", async () => {
    seed("r-ok", "d-ok");
    seed("r-real", "d-real", { earmark: `campaign:${REAL}` });
    const out = await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: ["d-ok", "d-real"] });
    expect(out).toMatchObject({ ok: false, code: "other_campaign", recordIds: ["r-real"] });
    expect(h.box.connections).toBe(0);
    expect(h.box.state.rows.size).toBe(2);
  });

  it("leaves a carry row that holds value, which belongs to records that issued elsewhere at that key", async () => {
    seed("r-1", "d-1");
    h.box.state.carries.set(carryAt(TEST), { paidMinor: 250, issuedUnits: 2 });
    const out = await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: ["d-1"] });
    expect(out).toMatchObject({ ok: true, removed: { recordIds: ["r-1"], carries: 0 } });
    expect(h.box.state.carries.get(carryAt(TEST))).toEqual({ paidMinor: 250, issuedUnits: 2 });
  });

  it("names a campaign and at most a batch of deliveries, and answers an empty list or unknown deliveries with nothing removed", async () => {
    expect(await removeNeverIssuedMoneyIn(pool, { campaignId: "", deliveryIds: ["d-1"] })).toMatchObject({ ok: false, code: "invalid" });
    expect(await removeNeverIssuedMoneyIn(pool, { campaignId: "not a campaign!", deliveryIds: ["d-1"] })).toMatchObject({ ok: false, code: "invalid" });
    expect(await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: ["x".repeat(101)] })).toMatchObject({ ok: false, code: "invalid" });
    const many = Array.from({ length: REMOVAL_BATCH + 1 }, (_, i) => `d-${i}`);
    expect(await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: many })).toMatchObject({ ok: false, code: "invalid" });
    const none = { ok: true, removed: { recordIds: [], lockIds: [], backings: 0, carries: 0 } };
    expect(await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: [] })).toEqual(none);
    expect(await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: ["d-nobody"] })).toEqual(none);
    expect(h.box.connections).toBe(0);
  });

  it("answers a lost race as busy, with nothing removed", async () => {
    seed("r-1", "d-1");
    h.box.raceAtBacking = true;
    const out = await removeNeverIssuedMoneyIn(pool, { campaignId: TEST, deliveryIds: ["d-1"] });
    expect(out).toMatchObject({ ok: false, code: "busy", recordIds: ["r-1"] });
    expect(h.box.state.rows.has("r-1")).toBe(true);
    expect(h.box.held).toBe(0);
  });
});
