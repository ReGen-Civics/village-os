/**
 * THE TWO FAN-OUTS THAT GAINED A TRAILING `words`: the alert to every admin (`notifyAdminRows`, which `notifyAdmins` in
 * server/index.ts is) and the notice to a ballot's whole roll (`notifyRollRows`), against the real notifications table.
 *
 * Both were positional or typed without a place for a notice's `words` (shared/noticeKeys.ts). They now take one, optional, and pass
 * it to each row they write beside the English. NOTHING ELSE MAY MOVE: who is told, the type, the title, the body, the link, the actor and
 * the dedupe key of every row are what they were. So each case runs the fan-out as it was before this change (the two functions are copied
 * below, the loop word for word, as `legacyNotifyAdmins` and `legacyNotifyRollRows`) and the fan-out as it is now over the same members, into the
 * same table, and requires the stored rows to be identical, `words` aside. A retried call is still a no-op (the dedupe key).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import mysql from "mysql2/promise";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "./db/testDb";
import { insertNotification, type NoticeAbout, type NotifyDeps, type NotifyInput } from "./lib/notify";
import { notifyAdminRows } from "./lib/adminAlerts";
import { notifyRollRows } from "./lib/ballotNotices";
import { presenceTest } from "./lib/memberPresence";

const configured = testDbConfigured();
if (!configured) console.warn("[notifyFanout.db] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");

let db: TestDb;
let pool: mysql.Pool;

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the S5 scratch-schema harness pool, as every DB suite holds
});

afterAll(async () => {
  if (!configured) return;
  await pool?.end();
  await db?.drop();
});

afterEach(async () => {
  if (configured) await pool.query("DELETE FROM notifications"); // module-review-ok: a fixture reset in the S5 scratch schema, never a production table
});

const deps = (): NotifyDeps => ({
  pool,
  memberById: async (id: string) => ({ id, email: `${id}@example.test`, passwordHash: "hash", prefs: { notify: { governanceEmail: "off", emailsOff: true } } }),
  sendEmail: async () => ({ accepted: true, status: "queued" }),
  origin: () => "https://example.test",
  projectName: () => "Test village",
  isPresent: presenceTest("notify-fanout-db-test-secret"),
});

const MEMBERS = [
  { id: "u-admin", role: "admin" },
  { id: "u-founder", role: "founder" },
  { id: "u-plain", role: "member" },
  { id: "u-admin2", role: "admin" },
];

/** notifyAdmins in server/index.ts as it was before this change: the body is the one in the main branch, word for word. */
async function legacyNotifyAdmins(notify: (input: NotifyInput) => Promise<unknown>, type: string, title: string, dedupeKey: string, link = "/admin", except: readonly string[] = [], about: { actorUserId?: string | null } = {}): Promise<void> {
  const admins = MEMBERS.filter((u: any) => (u.role === "admin" || u.role === "founder") && !except.includes(String(u.id)));
  for (const a of admins) {
    await notify({ userId: a.id, type, title, link, dedupeKey: `${dedupeKey}:${a.id}`, actorUserId: about.actorUserId ?? null });
  }
}

/** notifyRollRows in server/lib/ballotNotices.ts as it was before this change. */
async function legacyNotifyRollRows(
  d: { notify: (input: NotifyInput) => Promise<unknown>; link: (b: { id: string }) => string },
  b: { id: string },
  input: { type: string; title: string; body?: string | null; keySuffix: string; except?: Array<string | null | undefined>; roll?: string[] },
): Promise<number> {
  let rung = 0;
  const roll = input.roll ?? [];
  const skip = new Set((input.except ?? []).filter((x): x is string => !!x));
  for (const userId of roll) {
    if (skip.has(userId)) continue;
    await d.notify({ userId, type: input.type, title: input.title, body: input.body ?? null, link: d.link(b), dedupeKey: `bal:${b.id}:${input.keySuffix}:u${userId}` });
    rung += 1;
  }
  return rung;
}

const stored = async () => {
  const [rows] = await pool.query<any[]>("SELECT user_id, type, title, body, link, actor_user_id, dedupe_key, words FROM notifications ORDER BY dedupe_key"); // module-review-ok: a fixture read against the S5 scratch schema, never a production table
  return rows.map((r) => ({ userId: r.user_id, type: r.type, title: r.title, body: r.body, link: r.link, actor: r.actor_user_id, key: r.dedupe_key, words: r.words === null ? null : typeof r.words === "string" ? JSON.parse(r.words) : r.words }));
};
const withoutWords = <T extends { words: unknown }>(rows: T[]) => rows.map(({ words, ...rest }) => (void words, rest));
const clear = () => pool.query("DELETE FROM notifications"); // module-review-ok: a fixture reset in the S5 scratch schema, never a production table

const WORDS = { key: "alert.seatingNotLanded", params: { title: "Founding circle" } } as const;
const ROLL_WORDS = { key: "roll.calledOff", params: { title: "Founding circle" } } as const;

describe.skipIf(!configured)("notifyAdminRows tells the same admins, under the same keys, with or without words", () => {
  const notify = (input: NotifyInput) => insertNotification(deps(), input);
  const members = async () => MEMBERS;
  type AdminArgs = [type: string, title: string, key: string, link?: string, except?: readonly string[], about?: { actorUserId?: string | null }];
  const cases: Array<[string, AdminArgs]> = [
    ["the three required arguments", ["governance", "A carried seating could not land: Founding circle", "bal:b1:seat-held"]],
    ["a link", ["governance", "A carried seating could not land: Founding circle", "bal:b2:seat-held", "/admin?tab=submissions"]],
    ["an except list", ["governance", "A carried seating could not land: Founding circle", "bal:b3:seat-held", "/admin", ["u-admin"]]],
    ["an actor", ["governance", "A carried seating could not land: Founding circle", "bal:b4:seat-held", "/admin", [], { actorUserId: "u-plain" }]],
  ];

  for (const [name, args] of cases) {
    it(`${name}: the stored rows are what the pre-change function wrote`, async () => {
      await legacyNotifyAdmins(notify, ...args);
      const before = await stored();
      await clear();
      await notifyAdminRows({ members, notify }, ...args);
      const now = await stored();
      expect(now).toEqual(before);
      expect(now.every((r) => r.words === null)).toBe(true);
      const except = args[4] ?? [];
      expect(now.map((r) => r.userId).sort()).toEqual(MEMBERS.filter((m) => m.role !== "member" && !except.includes(m.id)).map((m) => m.id).sort());
    });

    it(`${name}: with words, every row is the same plus the words`, async () => {
      await legacyNotifyAdmins(notify, ...args);
      const before = await stored();
      await clear();
      const [type, title, key, link, except, about] = args;
      await notifyAdminRows({ members, notify }, type, title, key, link, except, { ...(about as NoticeAbout | undefined), words: WORDS });
      const now = await stored();
      expect(withoutWords(now)).toEqual(withoutWords(before));
      for (const r of now) expect(r.words).toEqual({ key: "alert.seatingNotLanded", params: { title: "Founding circle" }, own: [], title: "A carried seating could not land: Founding circle" });
    });
  }

  it("an omitted link, except list and about stand for undefined: the defaults apply", async () => {
    await notifyAdminRows({ members, notify }, "governance", "A carried seating could not land: X", "bal:b9:seat-held", undefined, undefined, { words: WORDS });
    const rows = await stored();
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.link === "/admin" && r.actor === null)).toBe(true);
  });

  it("a retried call inserts nothing new, with words or without", async () => {
    await notifyAdminRows({ members, notify }, "governance", "T", "bal:b5:seat-held", undefined, undefined, { words: WORDS });
    await notifyAdminRows({ members, notify }, "governance", "T", "bal:b5:seat-held");
    expect(await stored()).toHaveLength(3);
  });

  it("a key of another type stores no words, and the notice lands in English all the same", async () => {
    await notifyAdminRows({ members, notify }, "moderation", "A reported message is waiting for review", "mod:1", undefined, undefined, { words: WORDS });
    const rows = await stored();
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.words === null && r.title === "A reported message is waiting for review")).toBe(true);
  });
});

describe.skipIf(!configured)("notifyRollRows tells the same roll, under the same keys, with or without words", () => {
  const notify = (input: NotifyInput) => insertNotification(deps(), input);
  const link = (b: { id: string }) => `/decisions/${b.id}`;
  const ballot = { id: "bal-7" };
  const roll = ["u-1", "u-2", "u-3"];

  it("the stored rows are what the pre-change function wrote, and words ride on top", async () => {
    const input = { type: "ballot_withdrawn", title: "Called off: Founding circle", body: null, keySuffix: "withdrawn", except: ["u-2"], roll };
    expect(await legacyNotifyRollRows({ notify, link }, ballot, input)).toBe(2);
    const before = await stored();
    await clear();
    expect(await notifyRollRows({ pool, notify, link }, ballot, input)).toBe(2);
    expect(await stored()).toEqual(before);
    await clear();
    expect(await notifyRollRows({ pool, notify, link }, ballot, { ...input, words: ROLL_WORDS })).toBe(2);
    const now = await stored();
    expect(withoutWords(now)).toEqual(withoutWords(before));
    expect(now.map((r) => r.key)).toEqual(["bal:bal-7:withdrawn:uu-1", "bal:bal-7:withdrawn:uu-3"]);
    for (const r of now) expect(r.words).toEqual({ key: "roll.calledOff", params: { title: "Founding circle" }, own: [], title: "Called off: Founding circle" });
  });

  it("a retried ring is a no-op", async () => {
    const input = { type: "ballot_withdrawn", title: "Called off: Founding circle", keySuffix: "withdrawn", roll, words: ROLL_WORDS };
    await notifyRollRows({ pool, notify, link }, ballot, input);
    await notifyRollRows({ pool, notify, link }, ballot, { ...input, words: undefined });
    expect(await stored()).toHaveLength(3);
  });
});
