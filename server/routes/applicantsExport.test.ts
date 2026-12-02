/**
 * THE APPLICANTS SPREADSHEET ON ITS ROUTE (the lead, 2 Dec 2026), over a provisioned schema. The handlers are called
 * directly; `isAdmin` is a fake that answers from each person's role, as the real gate would.
 *
 *   - an admin gets the file: exactly the eight columns, one row per person per proposal, in arrival order, never an
 *     unconfirmed, anonymised or agent's proposal, letters read from the post office's answer now, members' own
 *     applications marked already a member, and an accepted outsider's placement never a second row
 *   - a formula-shaped name is made text
 *   - a role filter keeps that role's proposals and no joining form
 *   - signed out 401; a member who is not an admin 403; an agent account and the connector 403, before anything is read
 *   - each download writes one admin audit event, with the row count and never an address
 */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { insertOpenProposal } from "../repos/openProposals";
import { upsertContact } from "../repos/commsContacts";
import { upsertPermission } from "../repos/commsPermissions";
import { usersRepo } from "../repos/users";
import { APPLICANTS_EXPORT_PATH, register } from "./applicantsExport";

const configured = testDbConfigured();
if (!configured) console.warn("[applicantsExport] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

let db: TestDb;
let pool: Pool;

type Handler = (req: any, res: any) => Promise<unknown> | unknown;

const ADMIN = { id: "u-admin", name: "Ada Admin", email: "ada@example.test", role: "admin" };
const MEMBER = { id: "u-member", name: "Mo Member", email: "mo@example.test", role: "member" };
const BOT = { id: "u-bot", name: "Ops agent", email: "bot@example.test", role: "admin" };
const JOINER = { id: "u-joiner", name: "Jo Joiner", email: "jo@example.test", role: "member" };
/** An outsider the village accepted: their proposal made them an account and a member's application for its roles. */
const FORMULA = { id: "u-formula", name: "Formula Person", email: "formula@example.test", role: "member" };
const PEOPLE = [ADMIN, MEMBER, BOT, JOINER, FORMULA];

function setup() {
  const handlers = new Map<string, Handler>();
  const app: any = {
    use: () => undefined,
    get: (path: string, ...fns: Handler[]) => handlers.set(`GET ${path}`, fns[fns.length - 1]),
  };
  const userOf = (req: any) => PEOPLE.find((p) => p.id === req.headers["x-user"]) ?? null;
  register(app, {
    getPool: () => pool,
    authedUser: async (req: any) => userOf(req),
    isAdmin: async (req: any) => userOf(req)?.role === "admin",
    now: () => new Date("2026-12-02T20:00:00Z"),
  });
  const call = async (path: string, as: string | null, opts: { query?: Record<string, string>; connector?: boolean } = {}) => {
    const handler = handlers.get(`GET ${path}`);
    if (!handler) throw new Error(`no handler for GET ${path}`);
    const out: { status: number; body: any; headers: Record<string, string> } = { status: 200, body: undefined, headers: {} };
    const res: any = {
      status(code: number) {
        out.status = code;
        return res;
      },
      json(body: any) {
        out.body = body;
        return res;
      },
      send(body: any) {
        out.body = body;
        return res;
      },
      set(k: string, v: string) {
        out.headers[k.toLowerCase()] = v;
        return res;
      },
    };
    await handler({ query: opts.query ?? {}, headers: { ...(as ? { "x-user": as } : {}), ...(opts.connector ? { "x-village-connector": "1" } : {}) } }, res);
    return out;
  };
  return { call };
}

let n = 0;
async function proposal(name: string, email: string, status: string, roleIds: string[], opts: { anonymised?: boolean; agent?: boolean } = {}): Promise<string> {
  n += 1;
  const id = `op-${String(n).padStart(20, "e")}`;
  const body: any = { roles: roleIds.map((roleId) => ({ roleId, note: "" })), why: "To tend the water.", aim: "Keep the springs clear.", about: { story: "A private answer that never leaves." } };
  if (opts.agent) body.agent = { keeperUserId: ADMIN.id };
  await insertOpenProposal(pool, { id, name, email, emailKey: email, targetSeasonId: null, body, confirmHash: `h-${id}`, linkId: null, now: new Date(Date.UTC(2026, 10, n)) });
  await pool.query("UPDATE open_role_proposals SET status = ? WHERE id = ?", [status, id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  if (opts.anonymised) await pool.query("UPDATE open_role_proposals SET anonymised_at = NOW() WHERE id = ?", [id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  return id;
}

async function seatApplication(id: string, who: string, roleIds: string[], status: string, at: string): Promise<void> {
  await pool.query( // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    "INSERT INTO seat_applications (id, candidate_user_id, proposed_by, seat_ids, settings_json, settings_hash, term_ends_at, status, created_at) VALUES (?, ?, ?, ?, '{}', 'h', '2027-06-01 00:00:00', ?, ?)",
    [id, who, who, JSON.stringify(roleIds), status, at],
  );
}

async function lettersYes(email: string): Promise<void> {
  const c = await upsertContact(pool, { id: `ct_${email.replace(/\W/g, "")}`, emailKey: email, email, name: null, userId: null, source: "test", timezone: null });
  await upsertPermission(pool, { contactId: c.id, kind: "letters", state: "yes", basis: "asked", source: "test", evidence: {} });
}

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 4 });
  for (const p of PEOPLE) await usersRepo(pool).add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [], ...(p === MEMBER ? { membershipGranted: true } : {}) } as any);
  await pool.query("UPDATE users SET is_agent = 1 WHERE id = ?", [BOT.id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  await pool.query("INSERT INTO org_roles (id, name, seats) VALUES ('role-springs', 'Spring Keeper', 1), ('role-bakery', 'Bakery Founder', 1)"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  await pool.query("UPDATE org_roles SET future_venture = 1 WHERE id = 'role-bakery'"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  await proposal("Inés Peña", "ines@example.test", "confirmed", ["role-springs"]);
  await proposal("=HYPERLINK(\"http://x\",\"click\")", "formula@example.test", "adopted", ["role-springs"]);
  await proposal("Bo Baker", "bo@example.test", "declined", ["role-bakery"]);
  await proposal("Una Unconfirmed", "una@example.test", "unconfirmed", ["role-springs"]);
  await proposal("Eve Erased", "eve@example.test", "confirmed", ["role-springs"], { anonymised: true });
  await proposal("Kept By Agent", "keeper@example.test", "confirmed", ["role-springs"], { agent: true });
  await pool.query("INSERT INTO submissions (id, type, status, data, user_id, user_name, submitted_at) VALUES (?, 'membership-request', 'reviewing', ?, ?, ?, '2026-11-20 10:00:00')", ["sub-join-1", JSON.stringify({ name: "Jo Joiner" }), JOINER.id, JOINER.name]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  await pool.query("INSERT INTO submissions (id, type, status, data, submitted_at) VALUES ('sub-q-1', 'contact', 'new', ?, '2026-11-21 10:00:00')", [JSON.stringify({ name: "Not A Joiner", email: "question@example.test" })]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  // A member's own application for a role, and the application an accepted outsider's adoption wrote for theirs.
  await seatApplication("sa-member-1", MEMBER.id, ["role-springs"], "awaiting-holder", "2026-11-10 09:00:00");
  await seatApplication("sa-placed-1", FORMULA.id, ["role-springs"], "awaiting-holder", "2026-11-04 09:00:00");
  await lettersYes("ines@example.test");
  await lettersYes("jo@example.test");
});

afterAll(async () => {
  await pool?.end();
  await db?.drop();
});

const lines = (csv: string) => csv.replace(/^\uFEFF/, "").split("\r\n").filter(Boolean);

describe.skipIf(!configured)("the applicants spreadsheet, on its route", () => {
  it("an admin gets exactly the eight columns, one row per person per proposal, in arrival order, nothing private", async () => {
    const { call } = setup();
    const r = await call(APPLICANTS_EXPORT_PATH, ADMIN.id);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(r.headers["content-disposition"]).toBe('attachment; filename="applicants-2026-12-02.csv"');
    expect(String(r.body).charCodeAt(0)).toBe(0xfeff);
    expect(lines(r.body)).toEqual([
      '"name","email","proposed_for","kind","stage","proposed_on","letters","already_member"',
      '"Inés Peña","ines@example.test","Spring Keeper","role","Received","2026-11-01","yes","no"',
      // A formula-shaped name is made text. Their adoption's own application (4 Nov) is this proposal, never a second row.
      '"\'=HYPERLINK(""http://x"",""click"")","formula@example.test","Spring Keeper","role","Start","2026-11-02","no","no"',
      '"Bo Baker","bo@example.test","Bakery Founder","venture","Declined","2026-11-03","no","no"',
      // A member's own application: the list is complete, and the last column tells them apart.
      '"Mo Member","mo@example.test","Spring Keeper","role","Waiting for a role holder","2026-11-10","no","yes"',
      '"Jo Joiner","jo@example.test","Membership request","joining form","Reviewing","2026-11-20","yes","no"',
    ]);
    // Never an answer, the unconfirmed, the erased, an agent's proposal, or a question form.
    for (const absent of ["A private answer", "una@example.test", "eve@example.test", "keeper@example.test", "question@example.test"]) expect(r.body).not.toContain(absent);
  });

  it("a role filter keeps that role's proposals and no joining form", async () => {
    const { call } = setup();
    const r = await call(APPLICANTS_EXPORT_PATH, ADMIN.id, { query: { role: "role-bakery" } });
    expect(lines(r.body).slice(1)).toEqual(['"Bo Baker","bo@example.test","Bakery Founder","venture","Declined","2026-11-03","no","no"']);
    // A member's application for the role is in its list; no joining form is.
    const springs = lines((await call(APPLICANTS_EXPORT_PATH, ADMIN.id, { query: { role: "role-springs" } })).body).slice(1);
    // The address column, read by its shape: a name's own quotes (the formula row's) would break a split on '","'.
    expect(springs.map((l) => /"([^"]+@example\.test)"/.exec(l)?.[1])).toEqual(["ines@example.test", "formula@example.test", "mo@example.test"]);
    expect((await call(APPLICANTS_EXPORT_PATH, ADMIN.id, { query: { role: "not a role!" } })).status).toBe(400);
    // The role choices are the Comms Tower's: the roles a proposal names.
    const roles = await call(`${APPLICANTS_EXPORT_PATH}/roles`, ADMIN.id);
    expect(roles.body.roles).toEqual([
      { id: "role-bakery", name: "Bakery Founder" },
      { id: "role-springs", name: "Spring Keeper" },
    ]);
  });

  it("signed out 401, a member 403, an agent account and the connector 403, on both routes", async () => {
    const { call } = setup();
    for (const path of [APPLICANTS_EXPORT_PATH, `${APPLICANTS_EXPORT_PATH}/roles`]) {
      expect((await call(path, null)).status).toBe(401);
      const member = await call(path, MEMBER.id);
      expect(member.status).toBe(403);
      expect(member.body.error).toBe("not_admin");
      const agent = await call(path, BOT.id);
      expect(agent.status).toBe(403);
      expect(agent.body.error).toBe("agent_account");
      const connector = await call(path, ADMIN.id, { connector: true });
      expect(connector.status).toBe(403);
      expect(connector.body.error).toBe("person_only");
    }
  });

  it("each download writes one admin audit event: who, the filter and the count, never an address", async () => {
    const { call } = setup();
    await pool.query("DELETE FROM health_events WHERE entity_type = 'applicants_export'"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    await call(APPLICANTS_EXPORT_PATH, ADMIN.id);
    await call(APPLICANTS_EXPORT_PATH, ADMIN.id, { query: { role: "role-bakery" } });
    // A refused download writes nothing.
    await call(APPLICANTS_EXPORT_PATH, MEMBER.id);
    const [events]: any = await pool.query("SELECT kind, text, actor_user_id, entity_ref, audience FROM health_events WHERE entity_type = 'applicants_export' ORDER BY at, id"); // module-review-ok: the stored rows, read back raw from the scratch schema this suite provisioned
    expect(events).toEqual([
      { kind: "audit", text: "Applicants list downloaded: 5 row(s), every role and joining form.", actor_user_id: ADMIN.id, entity_ref: "all", audience: "admin" },
      { kind: "audit", text: "Applicants list downloaded: 1 row(s), one role (role-bakery).", actor_user_id: ADMIN.id, entity_ref: "role-bakery", audience: "admin" },
    ]);
    expect(JSON.stringify(events)).not.toContain("@");
  });
});
