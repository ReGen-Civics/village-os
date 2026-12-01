/**
 * WHO MAY WRITE TO PEOPLE WHO PROPOSED FOR A ROLE (the lead, 1 Dec 2026), on the letters routes, over a provisioned
 * schema. The module gate in front of every route is `requireModule("comms")`, tested where it lives; here the
 * handlers are called directly, and the one capability gate is a fake that answers from each person's powers.
 *
 *   - no applicant desk (`intake.moderate`): no applicant choices, no names, and no applicant audience, chosen or
 *     stored, on any route
 *   - both powers: the choices, in the order the proposals arrived, never a withdrawn or erased one
 *   - an agent: through the connector refused `person_only`, an agent account `agent_account`, whatever it holds
 */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APPLICANT_STAGES, type LetterAudience } from "../../shared/comms/letters";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import type { PostOfficeDeps } from "../lib/comms/postOffice";
import { insertOpenProposal } from "../repos/openProposals";
import { usersRepo } from "../repos/users";
import { APPLICANT_LETTER_WORDS, register } from "./commsLetters";

const configured = testDbConfigured();
if (!configured) console.warn("[commsLetters.applicants] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

let db: TestDb;
let pool: Pool;

type Handler = (req: any, res: any) => Promise<unknown> | unknown;

const COMMS = { id: "u-comms", name: "Cora Comms", email: "cora@example.test" };
const BOTH = { id: "u-both", name: "Bea Both", email: "bea@example.test" };
const BOT = { id: "u-bot", name: "Ops agent", email: "bot@example.test" };
/** Each person's powers, as the one gate would answer them. */
const POWERS: Record<string, string[]> = { [COMMS.id]: ["comms.manage"], [BOTH.id]: ["comms.manage", "intake.moderate"], [BOT.id]: ["comms.manage", "intake.moderate"] };
const PEOPLE = [COMMS, BOTH, BOT];

function setup() {
  const handlers = new Map<string, Handler>();
  const record = (method: string) => (path: string, ...fns: Handler[]) => {
    handlers.set(`${method} ${path}`, fns[fns.length - 1]);
  };
  const app = { get: record("GET"), post: record("POST"), put: record("PUT"), delete: record("DELETE") };
  const office: PostOfficeDeps = {
    getPool: () => pool,
    transport: { name: "resend", send: async () => ({ ok: true, providerId: "p" }) },
    sender: () => "Village <hello@village.example.test>",
    hasApiKey: () => true,
    origin: () => "https://village.example.test",
  };
  const userOf = (req: any) => PEOPLE.find((p) => p.id === req.headers["x-user"]) ?? null;
  const holds = (req: any, cap: string) => (POWERS[String(userOf(req)?.id ?? "")] ?? []).includes(cap);
  register(app as any, {
    authedUser: async (req: any) => userOf(req),
    getPool: () => pool,
    mayStillSee: async (req: any, cap: string) => holds(req, cap),
    guardCapability: async (req: any, res: any, cap: string, refusal: any) => {
      if (holds(req, cap)) return true;
      res.status(refusal.status).json(refusal.body);
      return false;
    },
    commsPostOffice: office,
    members: usersRepo(pool),
  } as any);
  const call = async (method: string, route: string, as: string, opts: { params?: Record<string, string>; body?: unknown; connector?: boolean } = {}) => {
    const handler = handlers.get(`${method} ${route}`);
    if (!handler) throw new Error(`no handler for ${method} ${route}`);
    const out: { status: number; body: any } = { status: 200, body: undefined };
    const res: any = {
      status(code: number) {
        out.status = code;
        return res;
      },
      json(body: any) {
        out.body = body;
        return res;
      },
      set() {
        return res;
      },
    };
    await handler({ params: opts.params ?? {}, body: opts.body ?? {}, headers: { "x-user": as, ...(opts.connector ? { "x-village-connector": "1" } : {}) } }, res);
    return out;
  };
  return { call };
}

const draft = (audience: LetterAudience) => ({ subject: "An evening at the springs", preheader: null, bodyMd: "Come and see the springs on Saturday.", layout: "plain", audience });
const EVERYONE_APPLYING: LetterAudience = { kind: "applicants", pick: "all", roleIds: [], refs: [], stages: [...APPLICANT_STAGES] };

let n = 0;
async function proposal(name: string, status: string, opts: { anonymised?: boolean } = {}): Promise<string> {
  n += 1;
  const id = `op-${String(n).padStart(20, "b")}`;
  const email = `routes-${n}@example.test`;
  await insertOpenProposal(pool, { id, name, email, emailKey: email, targetSeasonId: null, body: { roles: [{ roleId: "role-springs", note: "" }], why: "To tend the water.", aim: "Keep the springs clear." } as any, confirmHash: `h-${id}`, linkId: null, now: new Date(Date.now() + n * 1000) });
  await pool.query("UPDATE open_role_proposals SET status = ? WHERE id = ?", [status, id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  if (opts.anonymised) await pool.query("UPDATE open_role_proposals SET anonymised_at = NOW() WHERE id = ?", [id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  return id;
}

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 4 });
  for (const p of PEOPLE) await usersRepo(pool).add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [] } as any);
  await pool.query("UPDATE users SET is_agent = 1 WHERE id = ?", [BOT.id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  await pool.query("INSERT INTO org_roles (id, name, seats) VALUES ('role-springs', 'Spring Keeper', 1)"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  await proposal("Ana Received", "confirmed");
  await proposal("Ben Accepted", "adopted");
  await proposal("Cal Withdrawn", "withdrawn");
  await proposal("Dee Erased", "declined", { anonymised: true });
});

afterAll(async () => {
  await pool?.end();
  await db?.drop();
});

describe.skipIf(!configured)("a letter to people who proposed for a role, on the routes", () => {
  it("without the applicant desk: no applicant choices and no names; a letter to the village still goes as before", async () => {
    const { call } = setup();
    const list = await call("GET", "/api/admin/comms/letters", COMMS.id);
    expect(list.status).toBe(200);
    expect(list.body.choices.applicants).toBeUndefined();
    expect(JSON.stringify(list.body)).not.toContain("Ana Received");
    const refused = await call("POST", "/api/admin/comms/letters", COMMS.id, { body: draft(EVERYONE_APPLYING) });
    expect(refused.status).toBe(403);
    expect(refused.body.error).toBe(APPLICANT_LETTER_WORDS.intake);
    // Control: the same person writes to everyone who said yes to letters.
    expect((await call("POST", "/api/admin/comms/letters", COMMS.id, { body: draft({ kind: "everyone" }) })).status).toBe(200);
  });

  it("with both powers: the choices in the order they arrived, never a withdrawn or erased proposal, and the letter is made", async () => {
    const { call } = setup();
    const list = await call("GET", "/api/admin/comms/letters", BOTH.id);
    const names = list.body.choices.applicants.people.map((p: any) => p.name);
    expect(names).toEqual(["Ana Received", "Ben Accepted"]);
    expect(list.body.choices.applicants.people.map((p: any) => p.stage)).toEqual(["received", "accepted"]);
    expect(list.body.choices.applicants.roles).toEqual([{ id: "role-springs", name: "Spring Keeper", count: 2 }]);
    const made = await call("POST", "/api/admin/comms/letters", BOTH.id, { body: draft(EVERYONE_APPLYING) });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
  });

  it("a stored letter to applicants is refused on every route to a person without the applicant desk", async () => {
    const { call } = setup();
    const made = await call("POST", "/api/admin/comms/letters", BOTH.id, { body: draft(EVERYONE_APPLYING) });
    const params = { id: made.body.letter.id };
    for (const route of ["preview", "test", "send", "cancel", "reschedule"]) {
      const r = await call("POST", `/api/admin/comms/letters/:id/${route}`, COMMS.id, { params, body: {} });
      expect(r.status, route).toBe(403);
    }
    // Moving it to another audience is refused too: the stored one names applicants.
    expect((await call("PUT", "/api/admin/comms/letters/:id", COMMS.id, { params, body: draft({ kind: "everyone" }) })).status).toBe(403);
    // Control: its writer previews it.
    expect((await call("POST", "/api/admin/comms/letters/:id/preview", BOTH.id, { params })).status).toBe(200);
  });

  it("an agent never chooses applicants: through the connector person_only, an agent account agent_account, and no names either way", async () => {
    const { call } = setup();
    const viaConnector = await call("POST", "/api/admin/comms/letters", BOTH.id, { body: draft(EVERYONE_APPLYING), connector: true });
    expect(viaConnector.status).toBe(403);
    expect(viaConnector.body.error).toBe("person_only");
    expect((await call("GET", "/api/admin/comms/letters", BOTH.id, { connector: true })).body.choices.applicants).toBeUndefined();
    const account = await call("POST", "/api/admin/comms/letters", BOT.id, { body: draft(EVERYONE_APPLYING) });
    expect(account.status).toBe(403);
    expect(account.body.error).toBe("agent_account");
    expect((await call("GET", "/api/admin/comms/letters", BOT.id)).body.choices.applicants).toBeUndefined();
    // Control: an agent may still draft the words of a letter to the village.
    expect((await call("POST", "/api/admin/comms/letters", BOT.id, { body: draft({ kind: "everyone" }) })).status).toBe(200);
  });
});
