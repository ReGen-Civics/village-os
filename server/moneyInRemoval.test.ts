/**
 * K46 (e), with NO database: ENGINE's removal of a TEST campaign asks money_in what reached a ledger, then removes the
 * campaign's money in, both on ENGINE's own connection inside its one transaction. The statements are stood in for over
 * an in-memory money_in, unit locks, their backing, the carry and the ledger's keys, and each records which connection
 * it was handed: every one must be ENGINE's. The database test for the same seam is in server/moneyIn.test.ts, which CI
 * runs.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PoolConnection } from "mysql2/promise";
import { canonicalJson } from "../shared/canonicalJson";
import { carryRateKey } from "../shared/crowdpool/tokens";
import { EARNED_EQUITY, keys, villageId } from "./lib/economy";
import { moneyInLedgerReachOfCampaign, removeCampaignMoneyIn } from "./lib/moneyIn";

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
  const box = { state: fresh(), conn: null as unknown, notEngines: 0 };
  const carryKey = (k: Record<string, string>) => [k.userId, k.tokenSlug, k.currency, k.rateKey, k.campaignId].join("|");
  /** Every statement must run on ENGINE's connection: a second connection would wait on ENGINE's own locks. */
  const on = (db: unknown) => {
    if (db !== box.conn) box.notEngines++;
  };
  const fns = {
    async moneyInIdsByEarmark(db: unknown, earmark: string) {
      on(db);
      return Array.from(box.state.rows.values()).filter((r) => r.earmark === earmark).map((r) => String(r.id)).sort();
    },
    async lockedMoneyInRowsByIds(db: unknown, ids: string[]) {
      on(db);
      return ids.filter((id) => box.state.rows.has(id)).sort().map((id) => ({ ...box.state.rows.get(id) }));
    },
    async deleteNeverIssuedMoneyIn(db: unknown, ids: string[]) {
      on(db);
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
    async carryRowsAt(db: unknown, ks: Array<Record<string, string>>) {
      on(db);
      return ks.filter((k) => box.state.carries.has(carryKey(k))).map((k) => ({ ...k, ...box.state.carries.get(carryKey(k)) }));
    },
    async deleteEmptyCarry(db: unknown, k: Record<string, string>) {
      on(db);
      // Deletes whatever it is asked to, so the caller's own rule for which carry rows go is what a test sees.
      return box.state.carries.delete(carryKey(k));
    },
    async ledgerKeysAmong(db: unknown, ks: string[]) {
      on(db);
      return ks.filter((k) => box.state.ledger.has(k));
    },
    async lockBackingOfRecords(db: unknown, ids: string[]) {
      on(db);
      return box.state.backing.filter((b) => ids.includes(b.recordId)).map((b) => ({ ...b, releasedAt: box.state.locks.get(b.lockId)?.releasedAt ?? null }));
    },
    async backingRecordsOfLocks(db: unknown, lockIds: string[]) {
      on(db);
      return box.state.backing.filter((b) => lockIds.includes(b.lockId)).map((b) => ({ ...b }));
    },
    async deleteLockBackingOfRecords(db: unknown, ids: string[]) {
      on(db);
      const before = box.state.backing.length;
      box.state.backing = box.state.backing.filter((b) => !ids.includes(b.recordId));
      return before - box.state.backing.length;
    },
    async deleteReleasedUnitLocks(db: unknown, lockIds: string[]) {
      on(db);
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
  return { box, fns, fresh, carryKey };
});

vi.mock("./repos/moneyIn", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./repos/moneyIn")>()),
  moneyInIdsByEarmark: h.fns.moneyInIdsByEarmark,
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
/** ENGINE's connection, as its removal hands it over: nothing here may ask for another. */
const conn = { isEnginesConnection: true } as unknown as PoolConnection;

/** One money-in record of the campaign, never issued unless the test says. */
function seed(id: string, over: Record<string, unknown> = {}): void {
  h.box.state.rows.set(id, {
    id,
    userId: "u-person",
    kind: "contribution",
    form: "goods",
    earmark: `campaign:${TEST}`,
    receiptRef: `crowdpool:delivery:d-${id}`,
    dedupeKey: `delivery:d-${id}`,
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
const snapshot = () => JSON.stringify({
  rows: Array.from(h.box.state.rows.keys()).sort(),
  backing: h.box.state.backing,
  locks: Array.from(h.box.state.locks.keys()).sort(),
  carries: Array.from(h.box.state.carries.entries()),
});

beforeEach(() => {
  h.box.state = h.fresh();
  h.box.conn = conn;
  h.box.notEngines = 0;
});

describe("ENGINE's removal of a TEST campaign, money_in's part (K46 e), no database", () => {
  it("removes every record of the campaign, standing and ended, with the released locks only they backed and its empty carry rows, all on ENGINE's connection", async () => {
    seed("r-1a", { status: "declined", dedupeKey: "ended:r-1a" });
    seed("r-1b");
    seed("r-2", { status: "held" });
    seed("r-3", { status: "reversed", dedupeKey: "ended:r-3" });
    seed("r-9", { earmark: `campaign:${REAL}` });
    // A released lock only r-2 backs goes; a released lock r-2 and another campaign's r-9 back stays, with r-9's link.
    h.box.state.locks.set("lk-only", { releasedAt: new Date("2026-12-14T08:00:00Z") });
    h.box.state.locks.set("lk-shared", { releasedAt: new Date("2026-12-14T08:00:00Z") });
    h.box.state.backing.push({ lockId: "lk-only", recordId: "r-2" }, { lockId: "lk-shared", recordId: "r-2" }, { lockId: "lk-shared", recordId: "r-9" });
    h.box.state.carries.set(carryAt(TEST), { paidMinor: 0, issuedUnits: 0 });

    expect(await moneyInLedgerReachOfCampaign(conn, TEST)).toEqual([]);
    expect(await removeCampaignMoneyIn(conn, TEST)).toEqual({ moneyIn: 4, moneyInLockLinks: 2, moneyInLocks: 1, moneyInCarries: 1 });
    expect(Array.from(h.box.state.rows.keys())).toEqual(["r-9"]);
    expect(Array.from(h.box.state.locks.keys())).toEqual(["lk-shared"]);
    expect(h.box.state.backing).toEqual([{ lockId: "lk-shared", recordId: "r-9" }]);
    expect(h.box.state.carries.size).toBe(0);
    expect(h.box.notEngines).toBe(0);
    // Asked again, there is nothing left of the campaign's money in.
    expect(await removeCampaignMoneyIn(conn, TEST)).toEqual({ moneyIn: 0, moneyInLockLinks: 0, moneyInLocks: 0, moneyInCarries: 0 });
  });

  it("names what reached a ledger, and its removal throws, removing nothing, for each of them", async () => {
    const cases: Array<{ name: string; set: (id: string) => void; reach: string }> = [
      { name: "issued", set: (id) => Object.assign(h.box.state.rows.get(id)!, { status: "issued", issuedAt: new Date(), issuedUnits: 500 }), reach: "money_in.issued" },
      { name: "issued, then reversed", set: (id) => Object.assign(h.box.state.rows.get(id)!, { status: "reversed", issuedAt: new Date(), issuedUnits: 500 }), reach: "money_in.issued" },
      { name: "a debt", set: (id) => (h.box.state.rows.get(id)!.debtUnits = 40), reach: "money_in.debt_or_write_off" },
      { name: "a write-off", set: (id) => (h.box.state.rows.get(id)!.writtenOffUnits = 40), reach: "money_in.debt_or_write_off" },
      { name: "a posting under its key", set: (id) => h.box.state.ledger.add(keys.moneyIn(villageId(), id)), reach: "money_in.ledger_posting" },
      { name: "a posting under its reversal", set: (id) => h.box.state.ledger.add(keys.reversal(villageId(), keys.moneyIn(villageId(), id))), reach: "money_in.ledger_posting" },
      // On this branch a record posts its Voice under its own key (X6).
      { name: "its Voice posting", set: (id) => h.box.state.ledger.add(keys.moneyInVoice(villageId(), id)), reach: "money_in.ledger_posting" },
      { name: "its Voice's reversal", set: (id) => h.box.state.ledger.add(keys.reversal(villageId(), keys.moneyInVoice(villageId(), id))), reach: "money_in.ledger_posting" },
      {
        name: "a lock that stands",
        set: (id) => {
          h.box.state.locks.set("lk", { releasedAt: null });
          h.box.state.backing.push({ lockId: "lk", recordId: id });
        },
        reach: "money_in.lock_stands",
      },
    ];
    for (const c of cases) {
      h.box.state = h.fresh();
      seed("r-ok");
      seed("r-x");
      h.box.state.carries.set(carryAt(TEST), { paidMinor: 0, issuedUnits: 0 });
      c.set("r-x");
      expect(await moneyInLedgerReachOfCampaign(conn, TEST), c.name).toEqual([`${c.reach}:r-x`]);
      const before = snapshot();
      await expect(removeCampaignMoneyIn(conn, TEST), c.name).rejects.toThrow(`${c.reach}:r-x`);
      expect(snapshot(), c.name).toBe(before);
    }
  });

  it("leaves a carry row that holds value, which belongs to records that issued elsewhere at that key", async () => {
    seed("r-1");
    h.box.state.carries.set(carryAt(TEST), { paidMinor: 250, issuedUnits: 2 });
    expect(await removeCampaignMoneyIn(conn, TEST)).toMatchObject({ moneyIn: 1, moneyInCarries: 0 });
    expect(h.box.state.carries.get(carryAt(TEST))).toEqual({ paidMinor: 250, issuedUnits: 2 });
  });

  it("refuses a campaign id that names no campaign, before it reads anything", async () => {
    for (const bad of ["", "   ", "not a campaign!"]) {
      await expect(moneyInLedgerReachOfCampaign(conn, bad)).rejects.toThrow(/names no campaign/);
      await expect(removeCampaignMoneyIn(conn, bad)).rejects.toThrow(/names no campaign/);
    }
    expect(h.box.notEngines).toBe(0);
  });
});
