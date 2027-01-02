/**
 * Every address holds its own answer about email (./answersByAddress.ts): a no that applies to an address is filed for it
 * once, a yes never is, and a link in an email stops email for the address that email went to.
 *
 * Runs against a scratch schema with every real migration applied. No TEST_DATABASE_URL and it skips (harness rule).
 */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PermissionKind } from "../../shared/comms/kinds";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { alsoStopFor, permissionFor, stopEverything, suppressionsPortFor, unsubscribe, type PeopleDeps } from "../lib/comms/permissions";
import { linkSignedAt, signLink } from "../lib/comms/links";
import { post, type CommsMode } from "../lib/comms/postOffice";
import { fileAnswersByAddress } from "./answersByAddress";
import { contactByEmailKey, contactById } from "./commsContacts";
import { suppressionByKey } from "./commsSuppressions";
import { exportCommsForMember, forgetCommsPerson } from "./commsPeople";
import { attachAddress, detachAddress, makeMainAddress } from "./memberEmails";
import { usersRepo } from "./users";

const MEMBER = "noel@example.test";
const EXTRA = "noel@second.test";
const NEIGHBOUR = "noël@example.test";
const NEIGHBOUR_OF_EXTRA = "noel@sécond.test";

describe.skipIf(!testDbConfigured())("every address holds its own answer about email", () => {
  let db: TestDb;
  let pool: Pool;
  let deps: PeopleDeps;

  const q = async (sql: string, params: unknown[] = []): Promise<any[]> => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: seeding and reading back the scratch schema this suite provisioned
  const contact = (id: string, email: string, userId: string | null = null) =>
    q("INSERT INTO comms_contacts (id, email_key, email, name, user_id, first_source) VALUES (?, ?, ?, 'Somebody', ?, 'test')", [id, email, email, userId]);
  const answer = (contactId: string, kind: PermissionKind, state: "yes" | "no", evidence: unknown = null) =>
    q("INSERT INTO comms_permissions (contact_id, kind, state, basis, source, evidence) VALUES (?, ?, ?, 'asked', 'test', ?)", [contactId, kind, state, evidence ? JSON.stringify(evidence) : null]);
  const stop = (emailKey: string, reason: string) => q("INSERT INTO comms_suppressions (email_key, reason, detail) VALUES (?, ?, 'their word')", [emailKey, reason]);
  const email = (id: string, contactId: string, to: string, userId: string | null = null, at = "2026-01-02 00:00:00") =>
    q("INSERT INTO comms_messages (id, idempotency_key, contact_id, user_id, to_email, email_key, kind, origin, subject, status, created_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, 'events', 'test', 'x', 'sent', ?, ?)", [id, id, contactId, userId, to, to, at, at]);
  const may = async (address: string, kind: PermissionKind) => (await permissionFor(deps, address, kind)).allowed;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
    deps = { getPool: () => pool, members: usersRepo(pool) as any, suppressions: suppressionsPortFor(() => pool), mailRefusal: async () => null };
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop?.();
  });
  beforeEach(async () => {
    for (const t of ["users", "member_emails", "comms_contacts", "comms_permissions", "comms_suppressions", "comms_messages", "comms_enrollments", "path_enrollments"]) await q(`DELETE FROM ${t}`);
    await usersRepo(pool).add({ id: "u-noel", name: "Noel Marsh", email: MEMBER, emailVerifiedAt: "2026-01-01T00:00:00.000Z", passwordHash: "x", paths: [], membershipGranted: true } as any);
  });

  it.each(["unsubscribed_all", "manual"])("a stop that applies to an address is filed for it: %s", async (reason) => {
    await contact("ct-1", NEIGHBOUR, "u-noel");
    await stop(NEIGHBOUR, reason);
    await fileAnswersByAddress(pool);
    expect(await suppressionByKey(pool, MEMBER)).toMatchObject({ emailKey: MEMBER, reason, detail: "their word" });
    expect(await suppressionByKey(pool, NEIGHBOUR)).toMatchObject({ emailKey: NEIGHBOUR, reason });
    for (const kind of ["events", "paths"] as const) expect([await may(MEMBER, kind), await may(NEIGHBOUR, kind)]).toEqual([false, false]);
  });

  /** Whether an email asked for from this address goes to it now. */
  async function essentialGoes(address: string): Promise<boolean> {
    const live: CommsMode = { lifecycle: "members", paused: false, rehearsalTo: [] };
    const office = { getPool: () => pool, transport: { name: "test", send: async () => ({ ok: true as const, providerId: "p" }) }, sender: () => "Village <hello@village.example.test>", hasApiKey: () => true, origin: () => "https://village.example.test", mode: async () => live } as any;
    return (await post(office, { to: { email: address }, kind: "essential", origin: "auth.reset", subject: "x", html: "x", text: "x", urgent: true, idempotencyKey: `reset:${address}:${Math.random()}` } as any)).status === "sent";
  }

  it("a complaint is filed as a stop of everything but what the person asks for, and as a complaint where it was made", async () => {
    await contact("ct-1", NEIGHBOUR, "u-noel");
    await stop(NEIGHBOUR, "complained");
    await contact("ct-b", "äsh@example.test");
    await stop("äsh@example.test", "complained");
    await email("m-1", "ct-b", "ash@example.test");
    await q("UPDATE comms_messages SET status = 'complained'");
    await fileAnswersByAddress(pool);
    expect(await suppressionByKey(pool, MEMBER)).toMatchObject({ emailKey: MEMBER, reason: "unsubscribed_all", detail: "their word" });
    expect([await may(MEMBER, "events"), await may(MEMBER, "paths"), await essentialGoes(MEMBER)]).toEqual([false, false, true]);
    expect((await suppressionByKey(pool, "ash@example.test"))?.reason).toBe("complained");
    expect(await essentialGoes("ash@example.test")).toBe(false);
  });

  it("wherever the village knows the address from: an extra one, the address book, an email that went there", async () => {
    await attachAddress(pool, { userId: "u-noel", email: EXTRA, verifiedAt: new Date() });
    await stop(NEIGHBOUR_OF_EXTRA, "manual");
    await contact("ct-b", "ash@example.test");
    await stop("äsh@example.test", "manual");
    await email("m-1", "ct-b", "rowan@example.test");
    await stop("rowän@example.test", "manual");
    await fileAnswersByAddress(pool);
    for (const a of [EXTRA, "ash@example.test", "rowan@example.test"]) expect((await suppressionByKey(pool, a))?.emailKey, a).toBe(a);
    expect(await suppressionByKey(pool, MEMBER)).toBeNull();
  });

  it("a bounce stays with the mailbox it came from", async () => {
    await stop(NEIGHBOUR, "bounced");
    await fileAnswersByAddress(pool);
    expect(await suppressionByKey(pool, MEMBER)).toBeNull();
  });

  it("a stop that stood behind a bounce is filed: an account's by its own settings, and any other address keeps receiving nothing", async () => {
    await usersRepo(pool).update("u-noel", (u: any) => { u.prefs = { notify: { emailsOff: true } }; });
    await stop(NEIGHBOUR, "bounced");
    await contact("ct-b", "ash@example.test");
    await stop("äsh@example.test", "bounced");
    await fileAnswersByAddress(pool);
    expect(await suppressionByKey(pool, MEMBER)).toMatchObject({ emailKey: MEMBER, reason: "unsubscribed_all" });
    expect(await suppressionByKey(pool, "ash@example.test")).toMatchObject({ emailKey: "ash@example.test", reason: "manual" });
    for (const a of [MEMBER, "ash@example.test"]) expect([await may(a, "events"), await may(a, "paths"), await essentialGoes(a)], a).toEqual([false, false, true]);
  });

  it("a no and a pause are filed, a yes never is, and a pause that ended is not", async () => {
    const later = new Date(Date.now() + 86_400_000).toISOString();
    await contact("ct-1", NEIGHBOUR);
    await answer("ct-1", "paths", "no");
    await answer("ct-1", "letters", "yes", { words: "Yes please", pausedUntil: later });
    await answer("ct-1", "events", "no", { holdOnly: true, pausedUntil: "2026-01-01T00:00:00.000Z" });
    await fileAnswersByAddress(pool);
    const own = (await contactByEmailKey(pool, MEMBER))!;
    expect(own).toMatchObject({ email: MEMBER, userId: "u-noel" });
    expect(await q("SELECT kind, state, evidence FROM comms_permissions WHERE contact_id = ? ORDER BY kind", [own.id])).toEqual([
      { kind: "letters", state: "no", evidence: { pausedUntil: later, holdOnly: true } },
      { kind: "paths", state: "no", evidence: null },
    ]);
    expect([await may(MEMBER, "paths"), await may(MEMBER, "letters"), await may(MEMBER, "events")]).toEqual([false, false, true]);
    // The first address keeps its own answers as they were.
    expect(await q("SELECT kind, state FROM comms_permissions WHERE contact_id = 'ct-1' ORDER BY kind")).toEqual([{ kind: "events", state: "no" }, { kind: "letters", state: "yes" }, { kind: "paths", state: "no" }]);
  });

  it("run again it changes nothing, and an answer the address gave itself stands", async () => {
    await contact("ct-1", NEIGHBOUR);
    await answer("ct-1", "paths", "no");
    await contact("ct-own", "@noel-own", null);
    await q("UPDATE comms_contacts SET email_key = '@noel@example.test', email = ? WHERE id = 'ct-own'", [MEMBER]);
    await answer("ct-own", "paths", "yes");
    await fileAnswersByAddress(pool);
    await fileAnswersByAddress(pool);
    expect(await may(MEMBER, "paths")).toBe(true);
    expect(await q("SELECT COUNT(*) AS n FROM comms_contacts")).toEqual([{ n: 2 }]);
    expect(await q("SELECT COUNT(*) AS n FROM comms_permissions")).toEqual([{ n: 2 }]);
  });

  it("run again after a run that stopped, it files the answers from before the first and none given since", async () => {
    await contact("ct-1", NEIGHBOUR);
    await answer("ct-1", "paths", "no");
    await contact("ct-b", "ash@example.test");
    await stop("äsh@example.test", "manual");
    const stopping = new Proxy(pool, {
      get: (target, prop) => {
        const value = Reflect.get(target, prop, target);
        if (prop !== "query") return typeof value === "function" ? value.bind(target) : value;
        return (sql: any, params?: any) => (/INSERT INTO comms_(contacts|suppressions)/.test(String(sql)) ? Promise.reject(new Error("the run was stopped")) : (target.query as any)(sql, params));
      },
    }) as Pool;
    await expect(fileAnswersByAddress(stopping)).rejects.toThrow("stopped");
    // Later, one of the two stops everything, and says no to letters.
    await q("INSERT INTO comms_suppressions (email_key, reason, created_at) VALUES (?, 'unsubscribed_all', NOW() + INTERVAL 1 MINUTE)", [NEIGHBOUR]);
    await q("INSERT INTO comms_permissions (contact_id, kind, state, basis, source, changed_at) VALUES ('ct-1', 'letters', 'no', 'asked', 'test', NOW() + INTERVAL 1 MINUTE)");
    await fileAnswersByAddress(pool);
    expect(await suppressionByKey(pool, MEMBER)).toBeNull();
    const own = (await contactByEmailKey(pool, MEMBER))!;
    expect(await q("SELECT kind, state FROM comms_permissions WHERE contact_id = ?", [own.id])).toEqual([{ kind: "paths", state: "no" }]);
    expect((await suppressionByKey(pool, "ash@example.test"))?.reason).toBe("manual");
    // A run that finished leaves no note behind.
    expect(await q("SELECT config_key FROM app_config WHERE config_key LIKE 'answers-by-address%'")).toEqual([]);
  });

  it("a journey an account is on is at the account's own address, and nobody else's moves", async () => {
    await contact("ct-1", NEIGHBOUR);
    for (const [id, facts] of [["e-noel", { userId: "u-noel" }], ["e-other", { userId: "u-other" }], ["e-nobody", {}]] as const)
      await q("INSERT INTO comms_enrollments (id, journey_key, journey_version, contact_id, subject_ref, facts) VALUES (?, 'path.resident', 1, 'ct-1', ?, ?)", [id, id, JSON.stringify(facts)]);
    await fileAnswersByAddress(pool);
    const own = (await contactByEmailKey(pool, MEMBER))!;
    expect(await q("SELECT id, contact_id FROM comms_enrollments ORDER BY id")).toEqual([{ id: "e-nobody", contact_id: "ct-1" }, { id: "e-noel", contact_id: own.id }, { id: "e-other", contact_id: "ct-1" }]);
    expect(await q("SELECT COUNT(*) AS n FROM comms_permissions")).toEqual([{ n: 0 }]);
  });

  it("with nothing to file it files nothing", async () => {
    await contact("ct-1", MEMBER, "u-noel");
    await answer("ct-1", "paths", "no");
    await stop(MEMBER, "manual");
    expect(await fileAnswersByAddress(pool)).toEqual({ stops: 0, answers: 0 });
  });

  it("the contact and the emails of an address name the account that holds it", async () => {
    await usersRepo(pool).add({ id: "u-before", name: "Before", email: "before@example.test", passwordHash: "x", paths: [] } as any);
    await contact("ct-1", MEMBER, "u-before");
    await email("m-before", "ct-1", MEMBER, "u-before", "2025-12-01 00:00:00");
    await email("m-since", "ct-1", MEMBER, "u-before", "2026-02-01 00:00:00");
    await fileAnswersByAddress(pool);
    expect(await q("SELECT user_id, name FROM comms_contacts")).toEqual([{ user_id: "u-noel", name: null }]);
    expect(await q("SELECT id, user_id FROM comms_messages ORDER BY id")).toEqual([{ id: "m-before", user_id: "u-before" }, { id: "m-since", user_id: "u-noel" }]);
  });

  it("a yes from before the account held the address goes, one given since stays, and so does the account's own name", async () => {
    await usersRepo(pool).add({ id: "u-before", name: "Before", email: "before@example.test", passwordHash: "x", paths: [] } as any);
    await contact("ct-1", MEMBER, "u-before");
    await q("UPDATE comms_contacts SET name = 'Noel Marsh'");
    for (const [kind, state, at] of [["letters", "yes", "2025-12-01"], ["events", "yes", "2026-02-01"], ["paths", "no", "2025-12-01"]])
      await q("INSERT INTO comms_permissions (contact_id, kind, state, basis, source, changed_at) VALUES ('ct-1', ?, ?, 'asked', 'test', ?)", [kind, state, at]);
    await fileAnswersByAddress(pool);
    expect(await q("SELECT user_id, name FROM comms_contacts")).toEqual([{ user_id: "u-noel", name: "Noel Marsh" }]);
    expect(await q("SELECT kind, state FROM comms_permissions ORDER BY kind")).toEqual([{ kind: "events", state: "yes" }, { kind: "paths", state: "no" }]);
    expect(await may(MEMBER, "letters")).toBe(false);
  });

  it("a yes given in the second the address was proved stays", async () => {
    await usersRepo(pool).add({ id: "u-before", name: "Before", email: "before@example.test", passwordHash: "x", paths: [] } as any);
    await contact("ct-1", MEMBER, "u-before");
    // Proved at 12:00:00.6, kept as 12:00:01; the answer of that moment is kept as 12:00:00.
    await q("UPDATE users SET email_verified_at = '2026-01-01 12:00:01' WHERE id = 'u-noel'");
    for (const [kind, at] of [["letters", "2026-01-01 12:00:00"], ["events", "2026-01-01 11:59:50"]])
      await q("INSERT INTO comms_permissions (contact_id, kind, state, basis, source, changed_at) VALUES ('ct-1', ?, 'yes', 'asked', 'test', ?)", [kind, at]);
    await fileAnswersByAddress(pool);
    expect(await q("SELECT kind FROM comms_permissions")).toEqual([{ kind: "letters" }]);
  });

  it("a contact and an email at an address that is not the account's name no account, whatever the account's addresses become", async () => {
    await contact("ct-1", NEIGHBOUR, "u-noel");
    await contact("ct-own", "noel@third.test", "u-noel");
    await email("m-1", "ct-1", NEIGHBOUR, null);
    await email("m-2", "ct-1", NEIGHBOUR, "u-noel");
    await fileAnswersByAddress(pool);
    await attachAddress(pool, { userId: "u-noel", email: "marsh@example.test", verifiedAt: new Date() });
    expect((await makeMainAddress(pool, "u-noel", "marsh@example.test")).ok).toBe(true);
    expect(await detachAddress(pool, "u-noel", MEMBER)).toBe(true);
    expect((await contactById(pool, "ct-1"))!.userId).toBeNull();
    const mine: any = await exportCommsForMember(pool, (await usersRepo(pool).byId("u-noel")) as any);
    expect([mine.contacts.map((c: any) => c.email), mine.emails]).toEqual([["noel@third.test"], []]);
    await forgetCommsPerson(pool, { userId: "u-noel", emailKeys: ["marsh@example.test"] });
    expect(await q("SELECT email, name FROM comms_contacts")).toEqual([{ email: NEIGHBOUR, name: "Somebody" }]);
    expect(await q("SELECT to_email FROM comms_messages")).toEqual([{ to_email: NEIGHBOUR }, { to_email: NEIGHBOUR }]);
  });

  describe("a link in an email", () => {
    const DAYS = 365;
    /** The press the route makes: the contact the link names, and then whoever else the email can have gone to. */
    async function press(signed: string, kind: "events" | "all"): Promise<unknown> {
      const c = (await contactById(pool, "ct-1"))!;
      const act = (contactId: string) => (kind === "all" ? stopEverything(deps, { contactId }) : unsubscribe(deps, { contactId, kind, basis: "asked", source: "unsubscribe" }));
      expect((await act(c.id)).ok).toBe(true);
      return alsoStopFor(deps, c, linkSignedAt(signLink("unsubscribe", { c: c.id }, DAYS, { now: Date.parse(signed) }), DAYS), act);
    }
    beforeEach(async () => {
      await contact("ct-1", NEIGHBOUR);
      await email("m-1", "ct-1", MEMBER, "u-noel", "2026-01-02 00:00:00");
    });

    it("stops email for the address it was written to", async () => {
      expect(await press("2026-01-02T00:00:00Z", "events")).toEqual({ ok: true });
      expect([await may(MEMBER, "events"), await may(NEIGHBOUR, "events")]).toEqual([false, false]);
    });

    it("stops everything there, with the member's own notices", async () => {
      await press("2026-01-02T00:00:00Z", "all");
      expect((await suppressionByKey(pool, MEMBER))!.reason).toBe("unsubscribed_all");
      expect((await usersRepo(pool).byId("u-noel"))!.prefs).toMatchObject({ notify: { emailsOff: true } });
    });

    it("signed after the last of those emails, stops the contact's own address alone", async () => {
      await press("2026-01-03T00:00:00Z", "all");
      expect(await suppressionByKey(pool, MEMBER)).toBeNull();
      expect((await usersRepo(pool).byId("u-noel"))!.prefs?.notify?.emailsOff).toBeUndefined();
    });

    it("says so when the other stop was refused", async () => {
      deps = { ...deps, mailRefusal: async () => "Your seat's mail stays on." };
      expect(await press("2026-01-02T00:00:00Z", "all")).toEqual({ ok: false, status: 409, error: "Your seat's mail stays on." });
      deps = { ...deps, mailRefusal: async () => null };
    });
  });
});
