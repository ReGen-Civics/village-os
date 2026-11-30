/**
 * THE LETTERS SCREEN, over real HTTP and the scratch schema (role journey L13).
 *
 *   - only an admin reads, edits, sends or discards
 *   - nothing is sent until a person presses Send; the connector's queue holds it
 *   - Send goes to the mail door once, with the EDITED words, and the letter leaves the queue
 *   - an address on the suppression list gets nothing, and the letter stays waiting
 *   - a refused mail door leaves the letter waiting; a discard sends nothing
 *   - an application with no address cannot be sent
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { emailKeyOf } from "../../shared/comms/address";
import { letterTitle } from "../../shared/agentProposals";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { addSuppression } from "../lib/comms/suppressions";
import { addProposal, proposalById } from "../repos/agentProposals";
import { insertOpenProposal } from "../repos/openProposals";
import { insertApplication } from "../repos/seatApplications";
import { usersRepo } from "../repos/users";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { loadVariables } from "../lib/variables";
import { register } from "./letterDrafts";

const configured = testDbConfigured();
if (!configured) console.warn("[letterDrafts] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ADMIN = { id: "u-admin", name: "Fern Oak", email: "fern@example.test" };
const ANA = { id: "u-ana", name: "Ana Reed", email: "ana@example.test" };
const REF = "op-aaaaaaaaaaaaaaaaaaaa";
const REF_SUPPRESSED = "op-bbbbbbbbbbbbbbbbbbbb";
const REF_NO_ADDRESS = "op-cccccccccccccccccccc";
const BODY = "Thank you for applying. We read your proposal with care.\n\nWe will be in touch about the next step soon.";

describe.skipIf(!configured)("the letters screen, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  const state = { viewer: null as string | null, sent: [] as OutgoingEmail[], answer: { status: "sent", messageId: "m-1" } as PostResult };

  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  const draft = (ref: string, kind: "first_reply" | "decision" = "first_reply") =>
    addProposal(pool, { kind: "letter", proposedBy: ANA.id, applicationRef: ref, title: letterTitle(kind, "Thank you"), body: BODY });

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    const users = usersRepo(pool);
    for (const p of [ADMIN, ANA]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [] } as any);
    const now = new Date();
    const one = (id: string, email: string) => insertOpenProposal(pool, { id, name: "Pat Rowan", email, emailKey: emailKeyOf(email), targetSeasonId: null, body: {} as any, confirmHash: "h", linkId: null, now });
    await one(REF, "pat@example.test");
    await one(REF_SUPPRESSED, "gone@example.test");
    await q("INSERT INTO open_role_proposals (id, name, email, email_key, status, body_json, confirm_hash, created_at) VALUES (?, 'No Address', NULL, NULL, 'unconfirmed', '{}', 'h', NOW())", [REF_NO_ADDRESS]).catch(() => undefined);
    await addSuppression(pool, "gone@example.test", "manual", "asked to stop");

    const app = express();
    app.use(express.json());
    register(app, {
      authedUser: async () => (state.viewer ? await usersRepo(pool).byId(state.viewer) : null),
      getPool: () => pool,
      isAdmin: async () => state.viewer === ADMIN.id,
      overLimit: async () => false,
      members: usersRepo(pool),
      escapeHtml,
      postEmail: async (email: OutgoingEmail) => {
        state.sent.push(email);
        return state.answer;
      },
    } as any);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("the test server did not report a port");
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    state.viewer = ADMIN.id;
    state.sent.length = 0;
    state.answer = { status: "sent", messageId: "m-1" };
    await q("DELETE FROM agent_proposals");
  });

  const call = async (method: string, path: string, body?: unknown, as: string | null = state.viewer) => {
    const before = state.viewer;
    state.viewer = as;
    try {
      const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
        method,
        headers: body === undefined ? {} : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json()) as any };
    } finally {
      state.viewer = before;
    }
  };

  it("is for an admin only, and sends nothing to anyone else", async () => {
    const id = await draft(REF);
    for (const [m, p, b] of [["GET", "/api/admin/letter-drafts", undefined], ["PUT", `/api/admin/letter-drafts/${id}`, { subject: "s", body: BODY }], ["POST", `/api/admin/letter-drafts/${id}/send`, undefined], ["POST", `/api/admin/letter-drafts/${id}/discard`, undefined]] as const) {
      expect((await call(m, p, b, ANA.id)).status).toBe(401);
      expect((await call(m, p, b, null)).status).toBe(401);
    }
    expect(state.sent).toEqual([]);
    expect((await proposalById(pool, id))?.status).toBe("waiting");
  });

  it("lists the waiting letters with where each would go, and sends nothing by listing", async () => {
    await draft(REF, "decision");
    await draft(REF_SUPPRESSED);
    const r = await call("GET", "/api/admin/letter-drafts");
    expect(r.status).toBe(200);
    expect(r.body.letters).toHaveLength(2);
    const first = r.body.letters.find((l: any) => l.applicationRef === REF);
    expect(first).toMatchObject({ kind: "decision", subject: "Thank you", to: { email: "pat@example.test" }, suppressed: false });
    expect(r.body.letters.find((l: any) => l.applicationRef === REF_SUPPRESSED).suppressed).toBe(true);
    expect(state.sent).toEqual([]);
  });

  it("a person edits and sends: the mail door gets the edited words once, and the letter leaves the queue", async () => {
    const id = await draft(REF);
    const edited = "Thank you for applying, Pat. We would like to talk.\n\nSomeone will write to you this week to find a time.";
    expect((await call("PUT", `/api/admin/letter-drafts/${id}`, { subject: "Next step", body: edited })).status).toBe(200);
    expect(state.sent).toEqual([]);
    const r = await call("POST", `/api/admin/letter-drafts/${id}/send`);
    expect(r.status).toBe(200);
    expect(state.sent).toHaveLength(1);
    expect(state.sent[0]).toMatchObject({ subject: "Next step", text: edited, to: { email: "pat@example.test" }, origin: "role.letter" });
    expect(state.sent[0].html).toContain("We would like to talk.");
    const row = await proposalById(pool, id);
    expect(row?.status).toBe("sent");
    expect((await call("POST", `/api/admin/letter-drafts/${id}/send`)).status).toBe(404);
    expect(state.sent).toHaveLength(1);
  });

  it("A FIRST REPLY SENT FROM LETTERS IS THE FIRST REPLY (the lead, 30 Nov 2026): the review records it with its sender; a decision letter and a refused send record nothing", async () => {
    const steps = () => q("SELECT kind, actor_user_id FROM application_steps WHERE application_ref = ? AND kind = 'first_reply'", [REF]);
    await q("INSERT IGNORE INTO application_steps (application_ref, kind, subject, stamped_at, detail_json) VALUES (?, 'confirmed', '', NOW(3), ?)", [REF, JSON.stringify({ roleIds: [] })]);
    await q("DELETE FROM application_steps WHERE application_ref = ? AND kind = 'first_reply'", [REF]);
    // A decision letter is no first reply.
    const decision = await draft(REF, "decision");
    expect((await call("POST", `/api/admin/letter-drafts/${decision}/send`)).status).toBe(200);
    expect(await steps()).toEqual([]);
    // The mail door refuses: nothing went, so nothing is recorded.
    state.answer = { status: "failed", reason: "provider_error" } as any;
    const refused = await draft(REF);
    expect((await call("POST", `/api/admin/letter-drafts/${refused}/send`)).status).toBe(503);
    expect(await steps()).toEqual([]);
    state.answer = { status: "sent", messageId: "m-1" } as PostResult;
    // The first reply goes: recorded once, by the person who sent it.
    expect((await call("POST", `/api/admin/letter-drafts/${refused}/send`)).status).toBe(200);
    expect(await steps()).toEqual([{ kind: "first_reply", actor_user_id: state.viewer }]);
  });

  it("an address on the suppression list gets nothing, and the letter stays waiting", async () => {
    const id = await draft(REF_SUPPRESSED);
    const r = await call("POST", `/api/admin/letter-drafts/${id}/send`);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("suppressed");
    expect(state.sent).toEqual([]);
    expect((await proposalById(pool, id))?.status).toBe("waiting");
  });

  it("a mail door that does not take the letter leaves it waiting", async () => {
    const id = await draft(REF);
    state.answer = { status: "failed", messageId: null } as unknown as PostResult;
    const r = await call("POST", `/api/admin/letter-drafts/${id}/send`);
    expect(r.status).toBe(503);
    expect((await proposalById(pool, id))?.status).toBe("waiting");
  });

  it("an application with no address cannot be sent", async () => {
    const id = await draft(REF_NO_ADDRESS);
    const r = await call("POST", `/api/admin/letter-drafts/${id}/send`);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("no_address");
    expect(state.sent).toEqual([]);
  });

  it("a discard sends nothing and takes the letter off the list", async () => {
    const id = await draft(REF);
    expect((await call("POST", `/api/admin/letter-drafts/${id}/discard`)).status).toBe(200);
    expect(state.sent).toEqual([]);
    expect((await proposalById(pool, id))?.status).toBe("dismissed");
    expect((await call("GET", "/api/admin/letter-drafts")).body.letters).toEqual([]);
  });

  it("refuses to edit to nothing", async () => {
    const id = await draft(REF);
    expect((await call("PUT", `/api/admin/letter-drafts/${id}`, { subject: "", body: "short" })).status).toBe(400);
  });

  /*
   * THE ROLE THAT WELCOMES PEOPLE SENDS THE REPLIES (Rye, 29 Nov 2026: "full ability to ... send replies"). Three
   * people: a person holding the onboarding role (passes), Ana who holds nothing (refused), an agent account seated in
   * the role (refused). Only the letters that name an application are hers.
   */
  describe("the role that welcomes people (Rye, 29 Nov 2026)", () => {
    const WELCOMER = { id: "u-welcomer", name: "Dee Gatewell", email: "dee-letters@example.test" };
    const AGENT = { id: "u-welcome-agent", name: "Oro Connector", email: "oro-letters@example.test" };
    const variable = async (value: string) => {
      await q("INSERT INTO game_variables (config_key, value) VALUES ('org.onboarding_role', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [value]);
      await loadVariables(pool);
    };

    beforeAll(async () => {
      for (const p of [WELCOMER, AGENT]) await usersRepo(pool).add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [] } as any);
      const welcome = await createOrgRole(pool, { id: "ld-role-welcome", name: "Welcome Keeper", seats: 4, aim: "Welcome the people who apply." });
      expect(await seatHolder(pool, welcome, { userId: WELCOMER.id, seasonId: "s-now" })).toMatchObject({ ok: true });
      // An agent account cannot be seated: seated as a person, then marked an agent's, is the case to refuse.
      expect(await seatHolder(pool, welcome, { userId: AGENT.id, seasonId: "s-now" })).toMatchObject({ ok: true });
      await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT.id]);
      await variable(welcome);
    });

    afterAll(async () => {
      await variable("");
    });

  it("the community role's holder reads, edits, sends and discards no letter", async () => {
    const COMMONER = { id: "u-ld-commoner", name: "Cy Commons", email: "cy-letters@example.test" };
    await usersRepo(pool).add({ id: COMMONER.id, name: COMMONER.name, email: COMMONER.email, passwordHash: "x", paths: [] } as any);
    const community = await createOrgRole(pool, { id: "ld-role-community", name: "Community Building Steward", seats: 4, aim: "Build the community." });
    expect(await seatHolder(pool, community, { userId: COMMONER.id, seasonId: "s-now" })).toMatchObject({ ok: true });
    await q("INSERT INTO game_variables (config_key, value) VALUES ('org.community_role', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [community]);
    await loadVariables(pool);
    try {
      const id = await draft(REF);
      for (const [m, path, b] of [["GET", "/api/admin/letter-drafts", undefined], ["PUT", `/api/admin/letter-drafts/${id}`, { subject: "x", body: BODY }], ["POST", `/api/admin/letter-drafts/${id}/send`, undefined], ["POST", `/api/admin/letter-drafts/${id}/discard`, undefined]] as const) {
        expect((await call(m, path, b, COMMONER.id)).status, `${m} ${path}`).toBe(401);
      }
      expect(state.sent).toEqual([]);
      expect((await proposalById(pool, id))?.status).toBe("waiting");
    } finally {
      await q("INSERT INTO game_variables (config_key, value) VALUES ('org.community_role', '') ON DUPLICATE KEY UPDATE value = VALUES(value)");
      await loadVariables(pool);
    }
  });

    it("reads, edits, sends and discards a letter to an applicant; never a member without the role or an agent seated in it; her own agent reads and changes nothing", async () => {
      const id = await draft(REF);
      const other = await draft(REF, "decision");
      const doors = (letter: string) =>
        [["GET", "/api/admin/letter-drafts", undefined], ["PUT", `/api/admin/letter-drafts/${letter}`, { subject: "Thank you", body: BODY }], ["POST", `/api/admin/letter-drafts/${letter}/send`, undefined], ["POST", `/api/admin/letter-drafts/${letter}/discard`, undefined]] as const;
      for (const [m, p, b] of doors(id)) expect((await call(m, p, b, ANA.id)).status, `${ANA.id} ${m} ${p}`).toBe(401);
      // An agent account is refused at the door, whatever role it sits in (Rye: "Actually 2 is no").
      for (const [m, p, b] of doors(id)) {
        const agent = await call(m, p, b, AGENT.id);
        expect(agent.status, `${AGENT.id} ${m} ${p}`).toBe(403);
        expect(agent.body, `${AGENT.id} ${m} ${p}`).toMatchObject({ error: "agent_account" });
      }
      state.viewer = WELCOMER.id;
      // Her own agent through the connector reads the letters, as she may (the lead, 30 Nov 2026: "yes" to "every person's
      // own agent reads what that person may read"), and changes none of them: the applicant door refuses a write first.
      const viaConnector = await fetch(`${base}/api/admin/letter-drafts`, { headers: { "x-village-connector": "1" } }); // module-review-ok: a test calling its own local server, never an outside host
      expect(viaConnector.status).toBe(200);
      const editViaConnector = await fetch(`${base}/api/admin/letter-drafts/${id}`, { method: "PUT", headers: { "x-village-connector": "1", "content-type": "application/json" }, body: JSON.stringify({ subject: "x", body: BODY }) }); // module-review-ok: a test calling its own local server, never an outside host
      expect(editViaConnector.status).toBe(403);
      const sendViaConnector = await fetch(`${base}/api/admin/letter-drafts/${id}/send`, { method: "POST", headers: { "x-village-connector": "1" } }); // module-review-ok: a test calling its own local server, never an outside host
      expect(sendViaConnector.status).toBe(403);
      expect(state.sent).toEqual([]);

      const list = await call("GET", "/api/admin/letter-drafts", undefined, WELCOMER.id);
      expect(list.status).toBe(200);
      expect(list.body.letters.map((l: any) => l.id).sort()).toEqual([id, other].sort());
      expect((await call("PUT", `/api/admin/letter-drafts/${id}`, { subject: "Welcome, Pat", body: BODY }, WELCOMER.id)).status).toBe(200);
      const sent = await call("POST", `/api/admin/letter-drafts/${id}/send`, undefined, WELCOMER.id);
      expect(sent.status, JSON.stringify(sent.body)).toBe(200);
      expect(state.sent.map((m) => m.subject)).toEqual(["Welcome, Pat"]);
      expect((await proposalById(pool, id))?.status).toBe("sent");
      expect((await call("POST", `/api/admin/letter-drafts/${other}/discard`, undefined, WELCOMER.id)).status).toBe(200);
    });

    it("never a letter about her own application (review of train 154): it is not listed and reads as missing", async () => {
      // Her own member application, for a role she applies to while she holds the welcoming role.
      const own = "sa-ld-own-application";
      await insertApplication(pool, {
        id: own, candidateUserId: WELCOMER.id, proposedBy: WELCOMER.id, seatIds: [], note: null, deliverables: null,
        settings: { v: 1 } as any, settingsHash: "h", termEndsAt: new Date("2027-01-01T00:00:00Z"), termSeasonId: null,
        termFollowsSeason: false, startsAt: null, status: "awaiting-holder",
      } as any);
      const mine = await draft(own);
      const theirs = await draft(REF);
      const list = await call("GET", "/api/admin/letter-drafts", undefined, WELCOMER.id);
      expect(list.body.letters.map((l: any) => l.id)).toContain(theirs);
      expect(list.body.letters.map((l: any) => l.id)).not.toContain(mine);
      expect((await call("PUT", `/api/admin/letter-drafts/${mine}`, { subject: "Me", body: BODY }, WELCOMER.id)).status).toBe(404);
      expect((await call("POST", `/api/admin/letter-drafts/${mine}/send`, undefined, WELCOMER.id)).status).toBe(404);
      expect((await call("POST", `/api/admin/letter-drafts/${mine}/discard`, undefined, WELCOMER.id)).status).toBe(404);
      expect((await proposalById(pool, mine))?.status).toBe("waiting");
      // CONTROL: the admin sees it.
      expect((await call("GET", "/api/admin/letter-drafts", undefined, ADMIN.id)).body.letters.map((l: any) => l.id)).toContain(mine);
    });

    it("a letter naming no application stays an admin's: she does not see it, and it reads as missing", async () => {
      const loose = await addProposal(pool, { kind: "letter", proposedBy: ANA.id, applicationRef: null, title: letterTitle("first_reply", "Hello"), body: BODY });
      expect((await call("GET", "/api/admin/letter-drafts", undefined, WELCOMER.id)).body.letters.map((l: any) => l.id)).not.toContain(loose);
      expect((await call("PUT", `/api/admin/letter-drafts/${loose}`, { subject: "Hello", body: BODY }, WELCOMER.id)).status).toBe(404);
      expect((await call("POST", `/api/admin/letter-drafts/${loose}/discard`, undefined, WELCOMER.id)).status).toBe(404);
      // CONTROL: the admin still sees it.
      expect((await call("GET", "/api/admin/letter-drafts", undefined, ADMIN.id)).body.letters.map((l: any) => l.id)).toContain(loose);
    });
  });
});
