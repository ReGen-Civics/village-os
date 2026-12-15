/**
 * Cash Voice after the units, under lost races (ADV round 3, F3, on the Voice step), with NO database.
 *
 * The units' issue retries a lost race a bounded number of times and then answers `busy` (server/moneyInIssueRace.test.ts).
 * The Voice step that follows a cash record's units is its own transaction: it threw after three tries, which made a
 * 500 over units that already stood, and stopped the hourly run that heals Voice. It now retries the same way and, past
 * the bound, answers `busy` with the units standing and its Voice `held` for the hourly issue.
 *
 * The statements are stood in for, over an in-memory money_in whose writes on a connection land at its commit. The
 * database tests for the Voice step are server/moneyInVoice.test.ts, which CI runs.
 */
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";
import type { MoneyInRow } from "./repos/moneyIn";
import { canonicalJson } from "../shared/canonicalJson";
import { fingerprintInput } from "../shared/moneyIn";
import { EARNED_EQUITY, keys, villageId } from "./lib/economy";
import { ISSUE_ATTEMPTS, issueMoneyInVoice, issuePendingMoneyIn, setMembershipSignedCheck, setTestCampaignCheck, signOffMoneyIn } from "./lib/moneyIn";

const h = vi.hoisted(() => {
  type Row = Record<string, any>;
  const lost = () => Object.assign(new Error("Deadlock found when trying to get lock; try restarting transaction"), { code: "ER_LOCK_DEADLOCK" });
  const state = {
    rows: new Map<string, Row>(),
    postings: new Map<string, number>(),
    /** How many more attempts lose a race at the Voice mint's account lock. */
    voiceLosses: 0,
    voiceLocks: 0,
    tail: new Map<string, Promise<void>>(),
  };
  const view = (db: any, id: string): Row | undefined => (db?.isConn ? db.view.get(id) : undefined) ?? state.rows.get(id);
  const put = (db: any, id: string, next: Row) => (db?.isConn ? db.view.set(id, next) : state.rows.set(id, next));
  return {
    state,
    reset() {
      state.rows.clear();
      state.postings.clear();
      state.voiceLosses = 0;
      state.voiceLocks = 0;
      state.tail.clear();
    },
    finish(conn: any, commit: boolean) {
      if (commit) {
        for (const [id, row] of conn.view) state.rows.set(id, row);
        for (const [k, v] of conn.posts) state.postings.set(k, v);
      }
      conn.view.clear();
      conn.posts.clear();
      for (const u of conn.unlock.splice(0)) u();
    },
    async moneyInRowById(db: any, id: string) {
      const r = view(db, id);
      return r ? { ...r } : null;
    },
    async lockedMoneyInRowById(conn: any, id: string) {
      const r = view(conn, id);
      return r ? { ...r } : null;
    },
    async moveMoneyIn(db: any, id: string, from: string, to: string, patch: Record<string, unknown> = {}) {
      const r = view(db, id);
      if (!r || r.status !== from) return false;
      put(db, id, { ...r, ...patch, status: to });
      return true;
    },
    async moveMoneyInVoice(db: any, id: string, from: string, to: string, patch: Record<string, unknown> = {}) {
      const r = view(db, id);
      if (!r || r.voiceStatus !== from) return false;
      put(db, id, { ...r, ...patch, voiceStatus: to });
      return true;
    },
    async issuedIdsWithVoiceStatus(_db: unknown, statuses: readonly string[]) {
      return [...state.rows.values()].filter((r) => r.status === "issued" && r.form === "cash" && statuses.includes(r.voiceStatus)).map((r) => String(r.id));
    },
    async lockedCarry() {
      return { paidMinor: 0, issuedUnits: 0 };
    },
    async setCarry() {},
    async ensureMemberAccount() {},
    async lockLedgerAccounts(conn: any, faucet: string, to: string) {
      if (faucet === "sys:voice-mint") {
        state.voiceLocks += 1;
        if (state.voiceLosses > 0) {
          state.voiceLosses -= 1;
          throw lost();
        }
      }
      let release!: () => void;
      const mine = new Promise<void>((r) => (release = r));
      const before = state.tail.get(faucet) ?? Promise.resolve();
      state.tail.set(faucet, before.then(() => mine));
      await before;
      conn.unlock.push(release);
      return new Map([[faucet, { faucet: true }], [to, { faucet: false }]]);
    },
    async postTransferOn(conn: any, input: { idempotencyKey: string; amount: number }) {
      if (state.postings.has(input.idempotencyKey) || conn.posts.has(input.idempotencyKey)) return { ok: true, duplicate: true, toBalance: 0 };
      conn.posts.set(input.idempotencyKey, input.amount);
      return { ok: true, duplicate: false, toBalance: input.amount };
    },
  };
});

vi.mock("./repos/moneyIn", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./repos/moneyIn")>()),
  moneyInRowById: h.moneyInRowById,
  lockedMoneyInRowById: h.lockedMoneyInRowById,
  moveMoneyIn: h.moveMoneyIn,
  moveMoneyInVoice: h.moveMoneyInVoice,
  issuedIdsWithVoiceStatus: h.issuedIdsWithVoiceStatus,
  lockedCarry: h.lockedCarry,
  setCarry: h.setCarry,
}));
vi.mock("./lib/ledger", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/ledger")>()),
  ensureMemberAccount: h.ensureMemberAccount,
  lockLedgerAccounts: h.lockLedgerAccounts,
  postTransferOn: h.postTransferOn,
}));

function fakePool() {
  return {
    async getConnection() {
      const conn: any = { isConn: true, view: new Map(), posts: new Map(), unlock: [], released: false };
      return Object.assign(conn, {
        async beginTransaction() {},
        async commit() {
          h.finish(conn, true);
        },
        async rollback() {
          h.finish(conn, false);
        },
        release() {
          if (conn.released) return;
          conn.released = true;
          h.finish(conn, false);
        },
      });
    },
    // The hourly run's own id reads, which these stand-ins do not cover, find nothing.
    async query() {
      return [[]];
    },
  };
}

const SIGNER = "u-signer";
const HOLDERS = [SIGNER];

/** A confirmed investment of cash outside any campaign (never held), its Voice already worked out and `held`. */
function seed(n: number): MoneyInRow {
  const id = `rec-${n}`;
  const fields = {
    id,
    kind: "investment" as const,
    form: "cash" as const,
    userId: `u-person-${n}`,
    amountMinor: 500_00,
    currency: "USD",
    channel: "bank" as const,
    receiptRef: `TX-${n}`,
    agreementRef: null,
    earmark: "",
    commitmentId: null,
    receivedOn: "2026-12-01",
    tokenSlug: EARNED_EQUITY,
    units: 500,
    voiceBasisMinor: null,
    voiceCurrency: null,
    rateSnapshot: canonicalJson({ currencyDigits: 2, tokenDecimals: 0, tokensPerUnit: 1 }),
  };
  const row: MoneyInRow = {
    ...fields,
    dedupeKey: `bank:tx-${n}`,
    issuedUnits: null,
    debtUnits: 0,
    writtenOffUnits: 0,
    writtenOffBy: null,
    writtenOffNote: null,
    writtenOffAt: null,
    writeOffFirstBy: null,
    writeOffFirstKeys: null,
    writeOffFirstNote: null,
    writeOffFirstAt: null,
    fingerprint: createHash("sha256").update(fingerprintInput(fields), "utf8").digest("hex"),
    status: "awaiting_signoff",
    recordedBy: "u-recorder",
    recordedAt: new Date("2026-12-01T10:00:00Z"),
    confirmedAt: new Date("2026-12-01T11:00:00Z"),
    signedBy: null,
    signedAt: null,
    postingKey: keys.moneyIn(villageId(), id),
    voicePostingKey: keys.moneyInVoice(villageId(), id),
    voiceMinor: 25_00,
    voiceStatus: "held",
    voiceRateSnapshot: "{}",
    voiceIssuedAt: null,
    voicePrice: null,
    voiceRef: null,
    voiceRestatedBasisMinor: null,
    voiceRestatedCurrency: null,
    voiceRestatedRef: null,
    voiceRestatedBy: null,
    voiceRestatedAt: null,
    restateFirstBy: null,
    restateFirstKeys: null,
    restateFirstBasisMinor: null,
    restateFirstAt: null,
    noticeEndsAt: null,
    issuedAt: null,
    endedAt: null,
    endedBy: null,
    endReason: null,
  };
  h.state.rows.set(id, row);
  return row;
}

beforeEach(() => {
  h.reset();
  setMembershipSignedCheck(async () => true);
});
afterEach(() => {
  setMembershipSignedCheck(null);
  vi.restoreAllMocks();
});

describe("cash Voice after the units, under lost races (ADV round 3, F3), no database", () => {
  it("waits out lost races on the Voice step and issues the Voice", async () => {
    const r = seed(0);
    h.state.voiceLosses = 3;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = await signOffMoneyIn(fakePool() as unknown as Pool, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS });
    expect(out).toMatchObject({ ok: true, issued: true });
    expect(h.state.rows.get(r.id)).toMatchObject({ status: "issued", voiceStatus: "issued" });
    expect(h.state.postings.get(r.voicePostingKey)).toBe(25_00);
    expect(h.state.voiceLocks).toBe(4);
  }, 20_000);

  it("past the bound answers busy with the units standing, never a throw, and the hourly issue gives the Voice", async () => {
    const r = seed(0);
    h.state.voiceLosses = 1_000;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pool = fakePool() as unknown as Pool;
    const out = await signOffMoneyIn(pool, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS });
    expect(out).toMatchObject({ ok: true, issued: true });
    expect(h.state.rows.get(r.id)).toMatchObject({ status: "issued", voiceStatus: "held" });
    expect(h.state.postings.get(r.postingKey)).toBe(500);
    expect(h.state.postings.has(r.voicePostingKey)).toBe(false);
    expect(h.state.voiceLocks).toBe(ISSUE_ATTEMPTS);
    expect(warn.mock.calls.map((c) => String(c[0]))).toContain(
      `[money-in] the Voice of ${r.id} lost a race at the account locks (ER_LOCK_DEADLOCK), attempt ${ISSUE_ATTEMPTS} of ${ISSUE_ATTEMPTS}`,
    );
    // The race is over: the hourly run's Voice step finds it held and issues it.
    h.state.voiceLosses = 0;
    await issuePendingMoneyIn(pool);
    expect(h.state.rows.get(r.id)).toMatchObject({ voiceStatus: "issued" });
    expect(h.state.postings.get(r.voicePostingKey)).toBe(25_00);
  }, 20_000);
});

describe("a campaign marked TEST never issues Voice (K46 c), no database", () => {
  it("refuses the Voice of a record whose campaign was marked TEST after its units issued, and the hourly run leaves it held", async () => {
    const r = seed(0);
    h.state.rows.set(r.id, { ...h.state.rows.get(r.id)!, status: "issued", earmark: "campaign:c-test", issuedAt: new Date("2026-12-14T09:00:00Z"), issuedUnits: 500 });
    setTestCampaignCheck(async (_db, id) => id === "c-test");
    try {
      const pool = fakePool() as unknown as Pool;
      expect(await issueMoneyInVoice(pool, r.id)).toMatchObject({ ok: false, code: "test_campaign" });
      await issuePendingMoneyIn(pool);
      expect(h.state.rows.get(r.id)).toMatchObject({ voiceStatus: "held" });
      expect(h.state.postings.has(r.voicePostingKey)).toBe(false);
    } finally {
      setTestCampaignCheck(null);
    }
  });
});
