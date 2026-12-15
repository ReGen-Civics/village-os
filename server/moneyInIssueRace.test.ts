/**
 * money_in's issue under a burst of second keys (ADV round 3, F3), with NO database.
 *
 * In 4 of 8 bursts of twelve second keys at once, 1 to 3 issues threw ER_LOCK_DEADLOCK after three tries: the steward
 * got a 500, the record stayed signed off with nothing issued, and pressing again issued nothing until the hourly job.
 *
 * The statements are stood in for (`../repos/moneyIn` and the ledger's lock, account and posting), over an in-memory
 * money_in whose writes on a connection land only at its commit, and a faucet lock that queues every issue in turn,
 * as the faucet row does. A lost race is injected where the test says, at the statement it names. The database test
 * for the same paths is server/moneyIn.test.ts, which CI runs.
 */
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";
import type { MoneyInRow } from "./repos/moneyIn";
import { canonicalJson } from "../shared/canonicalJson";
import { fingerprintInput } from "../shared/moneyIn";
import { EARNED_EQUITY, keys, villageId } from "./lib/economy";
import {
  ISSUE_ATTEMPTS,
  ISSUED_READ_BATCH,
  declinedMoneyInAmong,
  disownedMoneyInAmong,
  issueMoneyIn,
  issuePendingMoneyIn,
  issuedMoneyInAmong,
  openDueSignoffNotices,
  reversedMoneyInAmong,
  setTestCampaignCheck,
  signOffMoneyIn,
} from "./lib/moneyIn";

const h = vi.hoisted(() => {
  type Row = Record<string, any>;
  const lost = (message: string) => Object.assign(new Error(message), { code: "ER_LOCK_DEADLOCK" });
  const state = {
    rows: new Map<string, Row>(),
    postings: new Map<string, number>(),
    accounts: new Set<string>(),
    /** Per account (`mem:<user>`): how many more attempts lose a race at the account lock. */
    lockLosses: new Map<string, number>(),
    /** Per posting key: how many more attempts lose a race at the posting. */
    postLosses: new Map<string, number>(),
    /** In order: `ensure:<account>` and `lock:<account>`, to read which came first. */
    events: [] as string[],
    lockCalls: new Map<string, number>(),
    ensuredOn: [] as unknown[],
    faucetTail: Promise.resolve() as Promise<void>,
  };
  type Conn = { isConn: true; view: Map<string, Row>; posts: Map<string, number>; unlock: Array<() => void>; released: boolean };
  const view = (db: any, id: string): Row | undefined => (db?.isConn ? db.view.get(id) : undefined) ?? state.rows.get(id);
  const fns = {
    reset() {
      state.rows.clear();
      state.postings.clear();
      state.accounts.clear();
      state.lockLosses.clear();
      state.postLosses.clear();
      state.events.length = 0;
      state.lockCalls.clear();
      state.ensuredOn.length = 0;
      state.faucetTail = Promise.resolve();
    },
    newConn(): Conn {
      return { isConn: true, view: new Map(), posts: new Map(), unlock: [], released: false };
    },
    finish(conn: Conn, commit: boolean) {
      if (commit) {
        for (const [id, row] of conn.view) state.rows.set(id, row);
        for (const [k, v] of conn.posts) state.postings.set(k, v);
      }
      conn.view.clear();
      conn.posts.clear();
      for (const u of conn.unlock.splice(0)) u();
    },
    async moneyInIdsInStatus(_db: any, statuses: readonly string[]) {
      return Array.from(state.rows.values()).filter((r) => statuses.includes(r.status)).map((r) => String(r.id)).sort();
    },
    async moneyInIdsWithDebt() {
      return [] as string[];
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
      const next = { ...r, ...patch, status: to };
      if (db?.isConn) db.view.set(id, next);
      else state.rows.set(id, next);
      return true;
    },
    async lockedCarry() {
      return { paidMinor: 0, issuedUnits: 0 };
    },
    async setCarry() {},
    async ensureMemberAccount(pool: unknown, account: string) {
      state.ensuredOn.push(pool);
      state.events.push(`ensure:${account}`);
      state.accounts.add(account);
    },
    async lockLedgerAccounts(conn: any, faucet: string, to: string) {
      state.events.push(`lock:${to}`);
      state.lockCalls.set(to, (state.lockCalls.get(to) ?? 0) + 1);
      const left = state.lockLosses.get(to) ?? 0;
      if (left > 0) {
        state.lockLosses.set(to, left - 1);
        throw lost("Deadlock found when trying to get lock; try restarting transaction");
      }
      // The faucet row: one issue at a time, in arrival order, until its commit or rollback.
      let release!: () => void;
      const mine = new Promise<void>((r) => (release = r));
      const before = state.faucetTail;
      state.faucetTail = before.then(() => mine);
      await before;
      conn.unlock.push(release);
      return new Map([[faucet, { faucet: true }], [to, { faucet: false }]]);
    },
    async postTransferOn(conn: any, input: { idempotencyKey: string; amount: number }) {
      const left = state.postLosses.get(input.idempotencyKey) ?? 0;
      if (left > 0) {
        state.postLosses.set(input.idempotencyKey, left - 1);
        throw lost("Deadlock found when trying to get lock; try restarting transaction");
      }
      if (state.postings.has(input.idempotencyKey) || conn.posts.has(input.idempotencyKey)) return { ok: true, duplicate: true, toBalance: 0 };
      conn.posts.set(input.idempotencyKey, input.amount);
      return { ok: true, duplicate: false, toBalance: input.amount };
    },
  };
  return { state, fns };
});

vi.mock("./repos/moneyIn", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./repos/moneyIn")>()),
  moneyInRowById: h.fns.moneyInRowById,
  moneyInIdsInStatus: h.fns.moneyInIdsInStatus,
  moneyInIdsWithDebt: h.fns.moneyInIdsWithDebt,
  // This branch's hourly job also asks after issued records' Voice (X6); none of these tests' records has any.
  issuedIdsWithVoiceStatus: async () => [] as string[],
  lockedMoneyInRowById: h.fns.lockedMoneyInRowById,
  moveMoneyIn: h.fns.moveMoneyIn,
  lockedCarry: h.fns.lockedCarry,
  setCarry: h.fns.setCarry,
}));
vi.mock("./lib/ledger", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/ledger")>()),
  ensureMemberAccount: h.fns.ensureMemberAccount,
  lockLedgerAccounts: h.fns.lockLedgerAccounts,
  postTransferOn: h.fns.postTransferOn,
}));

/** A pool of connections over the in-memory money_in. */
function fakePool() {
  let out = 0;
  const p = {
    /** How many connections are lent right now. */
    get out() {
      return out;
    },
    async getConnection() {
      out += 1;
      const conn = h.fns.newConn();
      return Object.assign(conn, {
        async beginTransaction() {},
        async commit() {
          h.fns.finish(conn, true);
        },
        async rollback() {
          h.fns.finish(conn, false);
        },
        release() {
          if (conn.released) return;
          conn.released = true;
          h.fns.finish(conn, false);
          out -= 1;
        },
      });
    },
  };
  return p;
}

const SIGNER = "u-signer";
const HOLDERS = [SIGNER, "u-signer-2"];
const RATE = canonicalJson({ currencyDigits: 2, tokenDecimals: 0, tokensPerUnit: 1 });

/**
 * What a branch adds to a record: to the fields its fingerprint covers, and to the rest of its row. Empty on #2493;
 * #2500 sets its Voice fields here, so this file is otherwise the same on both branches.
 */
const BRANCH_FIELDS = { voiceBasisMinor: null, voiceCurrency: null };
const BRANCH_ROW = {
  voicePostingKey: "",
  voiceMinor: null,
  voiceStatus: "none",
  voiceRateSnapshot: null,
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
};

/** A confirmed goods contribution (goods are never held), waiting for its sign-off. */
function seed(n: number, status = "awaiting_signoff", earmark = "campaign:c-burst"): MoneyInRow {
  const id = `rec-${n}`;
  const fields = {
    id,
    kind: "contribution" as const,
    form: "goods" as const,
    userId: `u-person-${n}`,
    amountMinor: 500_00,
    currency: "USD",
    channel: "other" as const,
    receiptRef: `crowdpool:delivery:d-${n}`,
    agreementRef: null,
    earmark,
    commitmentId: null,
    receivedOn: "2026-12-01",
    tokenSlug: EARNED_EQUITY,
    units: 500,
    rateSnapshot: RATE,
    ...BRANCH_FIELDS,
  };
  const row: MoneyInRow = {
    ...fields,
    ...BRANCH_ROW,
    dedupeKey: `delivery:d-${n}`,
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
    status,
    recordedBy: "u-recorder",
    recordedAt: new Date("2026-12-01T10:00:00Z"),
    confirmedAt: new Date("2026-12-01T11:00:00Z"),
    signedBy: status === "awaiting_signoff" ? null : SIGNER,
    signedAt: null,
    postingKey: keys.moneyIn(villageId(), id),
    noticeEndsAt: null,
    issuedAt: null,
    endedAt: null,
    endedBy: null,
    endReason: null,
  };
  h.state.rows.set(id, row);
  return row;
}

const account = (r: MoneyInRow) => `mem:${r.userId}`;
const statusOf = (r: MoneyInRow) => h.state.rows.get(r.id)?.status;

beforeEach(() => {
  h.fns.reset();
  setTestCampaignCheck(null);
});
afterEach(() => vi.restoreAllMocks());

describe("money_in's issue under a burst of second keys (ADV round 3, F3), no database", () => {
  it("issues all twelve second keys pressed at once, each losing up to five races, under a deadline", async () => {
    const pool = fakePool();
    const losses = [0, 1, 2, 3, 4, 5, 5, 4, 3, 2, 1, 0];
    const recs = losses.map((n, i) => {
      const r = seed(i);
      h.state.lockLosses.set(account(r), n);
      return r;
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const started = Date.now();
    const outs = await Promise.all(recs.map((r) => signOffMoneyIn(pool as unknown as Pool, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS })));
    const took = Date.now() - started;
    for (const out of outs) expect(out).toMatchObject({ ok: true, issued: true });
    for (const r of recs) expect(statusOf(r)).toBe("issued");
    // Each record posted once, under its own key, and nothing else posted.
    expect([...h.state.postings.keys()].sort()).toEqual(recs.map((r) => r.postingKey).sort());
    expect(took).toBeLessThan(5_000);
  }, 20_000);

  it("past the bound says so and leaves the sign-off standing, never a 500 (it does not throw)", async () => {
    const pool = fakePool();
    const r = seed(0);
    h.state.lockLosses.set(account(r), 1_000);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = await signOffMoneyIn(pool as unknown as Pool, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS });
    expect(out).toMatchObject({ ok: true, duplicate: false, issued: false });
    expect(out.ok && out.issueError).toMatch(new RegExp(`lost ${ISSUE_ATTEMPTS} database races at the account locks \\(ER_LOCK_DEADLOCK\\)`));
    expect(statusOf(r)).toBe("signed_off");
    expect(h.state.lockCalls.get(account(r))).toBe(ISSUE_ATTEMPTS);
    expect(h.state.postings.size).toBe(0);
  }, 20_000);

  it("pressing again issues a signed-off record whose issue was lost, once, by its signer or another holder", async () => {
    const pool = fakePool();
    const mine = seed(0, "signed_off");
    const other = seed(1, "signed_off");
    const again = await signOffMoneyIn(pool as unknown as Pool, { id: mine.id, signerId: SIGNER, signoffHolders: HOLDERS });
    expect(again).toMatchObject({ ok: true, duplicate: true, issued: true, record: { status: "issued", issuedUnits: 500 } });
    // A third press answers issued and posts nothing more.
    expect(await signOffMoneyIn(pool as unknown as Pool, { id: mine.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, duplicate: true, issued: true });
    // Another holder's press issues it too; the sign-off stays the first signer's.
    const theirs = await signOffMoneyIn(pool as unknown as Pool, { id: other.id, signerId: "u-signer-2", signoffHolders: HOLDERS });
    expect(theirs).toMatchObject({ ok: true, duplicate: true, issued: true, record: { status: "issued", signedBy: SIGNER } });
    expect([...h.state.postings.entries()].sort()).toEqual([[mine.postingKey, 500], [other.postingKey, 500]].sort());
    // The person themselves may not press it.
    const third = seed(2, "signed_off");
    expect(await signOffMoneyIn(pool as unknown as Pool, { id: third.id, signerId: third.userId, signoffHolders: [...HOLDERS, third.userId] })).toMatchObject({ ok: false, code: "signoff_self" });
    expect(statusOf(third)).toBe("signed_off");
  });

  it("names the statement each lost race lost at", async () => {
    const pool = fakePool();
    const atLock = seed(0);
    const atPost = seed(1);
    h.state.lockLosses.set(account(atLock), 1);
    h.state.postLosses.set(atPost.postingKey, 1);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const r of [atLock, atPost]) {
      expect(await signOffMoneyIn(pool as unknown as Pool, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
    }
    const said = warn.mock.calls.map((c) => String(c[0]));
    expect(said).toContain(`[money-in] the issue of ${atLock.id} lost a race at the account locks (ER_LOCK_DEADLOCK), attempt 1 of ${ISSUE_ATTEMPTS}`);
    expect(said).toContain(`[money-in] the issue of ${atPost.id} lost a race at the posting (ER_LOCK_DEADLOCK), attempt 1 of ${ISSUE_ATTEMPTS}`);
  });

  it("makes the person's account on the pool before the transaction locks it", async () => {
    const pool = fakePool();
    const recs = Array.from({ length: 12 }, (_, i) => seed(i));
    for (const r of recs) h.state.lockLosses.set(account(r), 2);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await Promise.all(recs.map((r) => signOffMoneyIn(pool as unknown as Pool, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS })));
    for (const r of recs) {
      const made = h.state.events.indexOf(`ensure:${account(r)}`);
      expect(made).toBeGreaterThanOrEqual(0);
      expect(made).toBeLessThan(h.state.events.indexOf(`lock:${account(r)}`));
      expect(statusOf(r)).toBe("issued");
    }
    expect(h.state.ensuredOn.length).toBe(12);
    expect(h.state.ensuredOn.every((db) => db === pool)).toBe(true);
  }, 20_000);

  it("waits out a lost race with its connection given back", async () => {
    const pool = fakePool();
    const r = seed(0);
    h.state.lockLosses.set(account(r), 3);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // Sample how many connections are lent while the issue runs: three waits of 20 ms and more each, all with none.
    const lent: number[] = [];
    const sampler = setInterval(() => lent.push(pool.out), 2);
    try {
      expect(await signOffMoneyIn(pool as unknown as Pool, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
    } finally {
      clearInterval(sampler);
    }
    expect(lent.length).toBeGreaterThan(5);
    expect(lent.filter((n) => n === 0).length).toBeGreaterThanOrEqual(lent.length - 1);
    expect(pool.out).toBe(0);
  }, 20_000);
});

describe("which of these issued: the reader for FLOW's issued heal (ADV round 3), no database", () => {
  it("asks in batches with the filter in the database, each id once, and gives the issue time money_in keeps", async () => {
    const asked: Array<{ sql: string; args: unknown[] }> = [];
    const at = new Date("2026-12-13T09:30:00Z");
    const pool = {
      async query(sql: string, args: unknown[]) {
        asked.push({ sql, args });
        return [args.filter((id) => String(id).endsWith("7")).map((id) => ({ id, issued_at: at, issued_units: 70 }))];
      },
    };
    const ids = Array.from({ length: 1_201 }, (_, i) => `r-${i}`);
    const out = await issuedMoneyInAmong(pool as unknown as Pool, [...ids, "r-7", "", "r-17"]);
    expect(asked.map((q) => q.args.length)).toEqual([ISSUED_READ_BATCH, ISSUED_READ_BATCH, 201]);
    for (const q of asked) expect(q.sql).toMatch(/WHERE status = 'issued' AND id IN \(/);
    expect(asked.flatMap((q) => q.args)).toEqual(ids);
    expect(out.length).toBe(ids.filter((id) => id.endsWith("7")).length);
    expect(out[0]).toEqual({ id: "r-7", issuedAt: "2026-12-13T09:30:00.000Z", issuedUnits: 70 });
    expect(await issuedMoneyInAmong(pool as unknown as Pool, [])).toEqual([]);
  });
});

describe("which of these were reversed: the twin reader for FLOW's heal (K36 c; ADV round 4, H2), no database", () => {
  it("asks in batches with the reversed filter in the database, each id once, and tells a record reversed before it issued", async () => {
    const asked: Array<{ sql: string; args: unknown[] }> = [];
    const ended = new Date("2026-12-13T10:00:00Z");
    const issuedBefore = new Date("2026-12-12T08:00:00Z");
    const pool = {
      async query(sql: string, args: unknown[]) {
        asked.push({ sql, args });
        // Every id ending in 3 was reversed; of those, the ones ending in 13 had issued first.
        return [args.filter((id) => String(id).endsWith("3")).map((id) => ({ id, ended_at: ended, issued_at: String(id).endsWith("13") ? issuedBefore : null }))];
      },
    };
    const ids = Array.from({ length: 1_001 }, (_, i) => `r-${i}`);
    const out = await reversedMoneyInAmong(pool as unknown as Pool, [...ids, "r-3", "", "r-13"]);
    expect(asked.map((q) => q.args.length)).toEqual([ISSUED_READ_BATCH, ISSUED_READ_BATCH, 1]);
    for (const q of asked) expect(q.sql).toMatch(/WHERE status = 'reversed' AND id IN \(/);
    expect(asked.flatMap((q) => q.args)).toEqual(ids);
    expect(out.map((r) => r.id)).toEqual(ids.filter((id) => id.endsWith("3")));
    expect(out.find((r) => r.id === "r-3")).toEqual({ id: "r-3", endedAt: "2026-12-13T10:00:00.000Z", issuedAt: null });
    expect(out.find((r) => r.id === "r-13")).toEqual({ id: "r-13", endedAt: "2026-12-13T10:00:00.000Z", issuedAt: "2026-12-12T08:00:00.000Z" });
    expect(await reversedMoneyInAmong(pool as unknown as Pool, [])).toEqual([]);
    expect(asked).toHaveLength(3);
  });
});

describe("which of these were declined: the twin reader for FLOW's heal (K39 e), no database", () => {
  it("asks in batches with the declined filter in the database, each id once, and gives when each ended", async () => {
    const asked: Array<{ sql: string; args: unknown[] }> = [];
    const ended = new Date("2026-12-14T07:15:00Z");
    const pool = {
      async query(sql: string, args: unknown[]) {
        asked.push({ sql, args });
        // Every id ending in 5 was declined.
        return [args.filter((id) => String(id).endsWith("5")).map((id) => ({ id, ended_at: ended }))];
      },
    };
    const ids = Array.from({ length: 1_002 }, (_, i) => `r-${i}`);
    const out = await declinedMoneyInAmong(pool as unknown as Pool, [...ids, "r-5", "", "r-15"]);
    expect(asked.map((q) => q.args.length)).toEqual([ISSUED_READ_BATCH, ISSUED_READ_BATCH, 2]);
    for (const q of asked) expect(q.sql).toMatch(/WHERE status = 'declined' AND id IN \(/);
    expect(asked.flatMap((q) => q.args)).toEqual(ids);
    expect(out.map((r) => r.id)).toEqual(ids.filter((id) => id.endsWith("5")));
    expect(out[0]).toEqual({ id: "r-5", endedAt: "2026-12-14T07:15:00.000Z" });
    expect(await declinedMoneyInAmong(pool as unknown as Pool, [])).toEqual([]);
    expect(asked).toHaveLength(3);
  });
});

describe("which of these their person disowned: the twin reader for FLOW's heal (K39 e), no database", () => {
  it("asks in batches with the disowned filter in the database, each id once, and gives when each ended", async () => {
    const asked: Array<{ sql: string; args: unknown[] }> = [];
    const ended = new Date("2026-12-14T08:40:00Z");
    const pool = {
      async query(sql: string, args: unknown[]) {
        asked.push({ sql, args });
        // Every id ending in 9 was disowned.
        return [args.filter((id) => String(id).endsWith("9")).map((id) => ({ id, ended_at: ended }))];
      },
    };
    const ids = Array.from({ length: 1_003 }, (_, i) => `r-${i}`);
    const out = await disownedMoneyInAmong(pool as unknown as Pool, [...ids, "r-9", "", "r-19"]);
    expect(asked.map((q) => q.args.length)).toEqual([ISSUED_READ_BATCH, ISSUED_READ_BATCH, 3]);
    for (const q of asked) expect(q.sql).toMatch(/WHERE status = 'disowned' AND id IN \(/);
    expect(asked.flatMap((q) => q.args)).toEqual(ids);
    expect(out.map((r) => r.id)).toEqual(ids.filter((id) => id.endsWith("9")));
    expect(out[0]).toEqual({ id: "r-9", endedAt: "2026-12-14T08:40:00.000Z" });
    expect(await disownedMoneyInAmong(pool as unknown as Pool, [])).toEqual([]);
    expect(asked).toHaveLength(3);
  });
});

describe("a campaign marked TEST never signs off or issues in money_in (K46 c), no database", () => {
  const TEST = "campaign:c-test";
  const wire = (pool: unknown, asked: Array<[boolean, string]>) =>
    setTestCampaignCheck(async (db, campaignId) => {
      asked.push([db === pool, campaignId]);
      return campaignId === "c-test";
    });

  it("refuses the issue and the sign-off of a TEST campaign's record, opening no connection, and issues another campaign's", async () => {
    const pool = fakePool();
    const asked: Array<[boolean, string]> = [];
    wire(pool, asked);
    const signed = seed(1, "signed_off", TEST);
    expect(await issueMoneyIn(pool as unknown as Pool, signed.id)).toMatchObject({ ok: false, code: "test_campaign" });
    expect(statusOf(signed)).toBe("signed_off");
    const waiting = seed(2, "awaiting_signoff", TEST);
    expect(await signOffMoneyIn(pool as unknown as Pool, { id: waiting.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: false, code: "test_campaign" });
    expect(statusOf(waiting)).toBe("awaiting_signoff");
    expect(h.state.postings.size).toBe(0);
    expect(pool.out).toBe(0);
    expect(asked).toEqual([[true, "c-test"], [true, "c-test"]]);
    // Another campaign's record issues as ever: the check names one campaign, not all of them.
    const real = seed(3, "signed_off");
    expect(await issueMoneyIn(pool as unknown as Pool, real.id)).toMatchObject({ ok: true, record: { status: "issued" } });
    expect(h.state.postings.size).toBe(1);
  });

  it("opens no member notice for a TEST record, and the hourly job neither moves nor issues one, held, signed off or past its notice", async () => {
    const pool = fakePool();
    wire(pool, []);
    const testWaiting = seed(4, "awaiting_signoff", TEST);
    const realWaiting = seed(5, "awaiting_signoff");
    // No sign-off holder at all, so every record waiting is due its member notice.
    expect(await openDueSignoffNotices(pool as unknown as Pool, { signoffHolders: [] })).toEqual([realWaiting.id]);
    expect(statusOf(testWaiting)).toBe("awaiting_signoff");

    const noticeOver = seed(6, "in_notice", TEST);
    h.state.rows.set(noticeOver.id, { ...h.state.rows.get(noticeOver.id), noticeEndsAt: new Date(Date.now() - 60_000) });
    const signed = seed(7, "signed_off", TEST);
    const held = seed(8, "held", TEST);
    const out = await issuePendingMoneyIn(pool as unknown as Pool);
    expect([...out.test].sort()).toEqual([noticeOver.id, signed.id, held.id].sort());
    expect(out.issued).not.toEqual(expect.arrayContaining([signed.id]));
    expect([statusOf(noticeOver), statusOf(signed), statusOf(held)]).toEqual(["in_notice", "signed_off", "held"]);
    expect(h.state.postings.size).toBe(0);
  });

  it("reads no campaign as TEST until composition hands it ENGINE's check", async () => {
    const pool = fakePool();
    const r = seed(9, "signed_off", TEST);
    expect(await issueMoneyIn(pool as unknown as Pool, r.id)).toMatchObject({ ok: true, record: { status: "issued" } });
  });
});
