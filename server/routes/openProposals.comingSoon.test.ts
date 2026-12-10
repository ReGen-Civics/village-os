/**
 * COMING SOON AT THE NO-ACCOUNT DOOR (Rye, 16 Nov 2026), over real HTTP and the
 * scratch schema.
 *
 * What is pinned: a coming-soon role is applied for early through the same
 * form, even while unlisted, and the form is told it is coming soon so it and
 * its confirmation can say interviews may take a while. An unlisted role
 * without the mark is offered nowhere.
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { checkConsentVersion } from "../../shared/proposalAbout";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { createOrgRole } from "../lib/orgChart";
import { usersRepo } from "../repos/users";
import { register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[openProposals.comingSoon] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2099-01-01", endsOn: "2099-03-20", goals: [] };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2098-12-31" };


describe.skipIf(!configured)("a coming-soon role at the no-account door, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  let well = "";
  let dir = "";
  const state = { sent: [] as OutgoingEmail[], answer: { status: "sent", messageId: "m-1" } as PostResult };
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "proposal-soon-"));
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-land', 'Land Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "ops-role-soon", name: "Gate Keeper", seats: 2, circleId: "c-land", aim: "Open the gate at dawn." });
    well = await createOrgRole(pool, { id: "ops-role-well", name: "Well Keeper", seats: 1, circleId: "c-land", aim: "Keep the well." });
    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any) => {
        res.status(401).json({ error: "auth_required" });
        return false;
      },
      authedUser: async () => null,
      commsPostOffice: { getPool: () => pool },
      deploymentOrigin: () => ORIGIN,
      projectName: () => "Test Village",
      escapeHtml,
      seasonState: () => ({ current: NOW_SEASON, seasons: [NOW_SEASON, NEXT], timezone: "UTC" }),
      postEmail: async (email: OutgoingEmail) => {
        state.sent.push(email);
        return state.answer;
      },
      governanceLifecycle: () => "public",
      notify: async () => ({ fresh: true }),
      notifyAdmins: async () => undefined,
      members: usersRepo(pool),
      liveHoldersOf: async () => [],
      rolesCarrying: () => [],
      loadRoleHolders: () => [],
      seatCalendar: () => ({ seasons: [NOW_SEASON, NEXT], currentSeasonId: "s-now", timezone: "UTC" }),
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      stageOf: async () => "guest",
      recordStageEvent: async () => undefined,
      proposalFileDir: dir,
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
    if (dir) await fs.promises.rm(dir, { recursive: true, force: true });
  });

  beforeEach(() => {
    state.sent.length = 0;
    state.answer = { status: "sent", messageId: "m-1" };
  });

  let n = 0;
  const proposal = (over: Record<string, unknown> = {}) => ({
    name: "Rowan Field",
    email: `rowan${++n}@example.test`,
    roles: [{ roleId: gate, note: "I open gates for a living." }],
    why: "I live up the road and the gate is always shut.",
    aim: "The gate opens at dawn every day.",
    ...over,
  });

  const postJson = async (body: unknown) => {
    const res = await fetch(`${base}/api/open-proposals`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); // module-review-ok: a test calling its own local server
    return { status: res.status, body: (await res.json()) as any };
  };

  /** The roles kept with the application this address sent, as stored. */
  const keptRoles = async (email: string): Promise<any[]> => {
    const [row] = await q("SELECT body_json AS body FROM open_role_proposals WHERE email = ? ORDER BY created_at DESC LIMIT 1", [email]);
    return (typeof row.body === "string" ? JSON.parse(row.body) : row.body).roles;
  };
  const consent = () => ({ given: true, version: checkConsentVersion() });
  const form = async () => (await fetch(`${base}/api/open-proposals/form`)).json() as Promise<any>; // module-review-ok: a test calling its own local server

  it("offers an unlisted coming-soon role on the form, flagged so the form sends its waitlist, and refuses an application for it; unmarked, it is offered nowhere", async () => {
    await q("UPDATE org_roles SET listed = 0 WHERE id = ?", [gate]);
    // CONTROL: unlisted and unmarked, the role is not offered and a proposal naming it is not taken.
    expect((await form()).roles.map((r: any) => r.id)).not.toContain(gate);
    expect((await postJson(proposal({ checkConsent: consent() }))).status).toBe(400);

    await q("UPDATE org_roles SET coming_soon = 1 WHERE id = ?", [gate]);
    try {
      const offered = (await form()).roles.find((r: any) => r.id === gate);
      expect(offered).toMatchObject({ id: gate, comingSoon: true });
      state.sent.length = 0;
      // A coming-soon role keeps its waitlist first and still takes an EARLY application (the lead, 20 Nov 2026),
      // marked as one in what is kept so reviewers can tell.
      const sent = proposal({ checkConsent: consent() });
      const early = await postJson(sent);
      expect(early.status, JSON.stringify(early.body)).toBe(200);
      expect(state.sent).toHaveLength(1);
      expect(await keptRoles(sent.email as string)).toEqual([{ roleId: gate, note: "I open gates for a living.", early: true }]);
      // REHEARSAL FINDING 18: the confirmation says it is for when the role opens, never this moon's dates, which
      // read as if the role were open now.
      expect(state.sent[0].text).toContain("Gate Keeper in Test Village for when it opens.");
      expect(state.sent[0].text).not.toContain("this moon");
    } finally {
      await q("UPDATE org_roles SET coming_soon = 0, listed = NULL WHERE id = ?", [gate]);
    }
    // A future venture is offered the same way, flagged as one.
    await q("UPDATE org_roles SET listed = 0, future_venture = 1 WHERE id = ?", [gate]);
    try {
      expect((await form()).roles.find((r: any) => r.id === gate)).toMatchObject({ futureVenture: true });
      expect((await postJson(proposal({ checkConsent: consent() }))).status).toBe(200);
    } finally {
      await q("UPDATE org_roles SET future_venture = 0, listed = NULL WHERE id = ?", [gate]);
    }
    // Held: every place taken, the role is marked for the chooser, and a direct application is still taken (audit B3).
    await q("INSERT INTO org_role_assignments (id, org_role_id, holder_kind, display_name, holder_key) VALUES ('ops-held-1', ?, 'documented', 'Kyra', 'documented:kyra'), ('ops-held-2', ?, 'documented', 'Via', 'documented:via')", [gate, gate]);
    try {
      expect((await form()).roles.find((r: any) => r.id === gate)).toMatchObject({ held: true });
      // Held and still recruiting (the lead, 17 Nov 2026): not marked, so the chooser offers it.
      await q("UPDATE org_roles SET recruiting = 1 WHERE id = ?", [gate]);
      expect("held" in (await form()).roles.find((r: any) => r.id === gate)).toBe(false);
    } finally {
      await q("UPDATE org_roles SET recruiting = 0 WHERE id = ?", [gate]);
      await q("DELETE FROM org_role_assignments WHERE id IN ('ops-held-1', 'ops-held-2')");
    }
    // CONTROL: a plain listed role carries no flag.
    expect("comingSoon" in (await form()).roles.find((r: any) => r.id === gate)).toBe(false);
  });

  it("REHEARSAL FINDING 19: a role whose holders already give its whole commitment is offered marked full; adoption keeps its own check", async () => {
    // One holder of two places, seated through an application that gave 100% of the role's 100% limit.
    await q("INSERT INTO seat_applications (id, candidate_user_id, proposed_by, seat_ids, note, deliverables, settings_json, settings_hash, term_ends_at, term_follows_season, status, answers) VALUES ('sa-full-1', 'u-holder', 'u-holder', ?, NULL, NULL, '{}', 'h', '2037-01-01', 0, 'adopted', ?)", [
      JSON.stringify([gate]),
      JSON.stringify({ terms: { choice: "accept", note: "", answers: {}, commitmentPct: 100 } }),
    ]);
    await q("INSERT INTO org_role_assignments (id, org_role_id, holder_kind, display_name, holder_key, application_id) VALUES ('full-held-1', ?, 'documented', 'Kyra', 'documented:kyra-full', 'sa-full-1')", [gate]);
    try {
      const offered = (await form()).roles.find((r: any) => r.id === gate);
      expect(offered, "still offered: a direct application is still taken").toBeTruthy();
      expect(offered).toMatchObject({ full: true });
      expect("held" in offered).toBe(false);
      // CONTROL: the same holder giving 40% leaves room, and the role is not marked.
      await q("UPDATE seat_applications SET answers = ? WHERE id = 'sa-full-1'", [JSON.stringify({ terms: { choice: "accept", note: "", answers: {}, commitmentPct: 40 } })]);
      expect("full" in (await form()).roles.find((r: any) => r.id === gate)).toBe(false);
    } finally {
      await q("DELETE FROM org_role_assignments WHERE id = 'full-held-1'");
      await q("DELETE FROM seat_applications WHERE id = 'sa-full-1'");
    }
  });

  it("a coming-soon role ADDED after the first is kept as an early application (the lead, 20 Nov 2026)", async () => {
    await q("UPDATE org_roles SET coming_soon = 1 WHERE id = ?", [well]);
    try {
      const body = proposal({ checkConsent: consent(), roles: [{ roleId: gate, note: "" }, { roleId: well, note: "", commitmentPct: 40 }] });
      const added = await postJson(body);
      expect(added.status, JSON.stringify(added.body)).toBe(200);
      const roles = await keptRoles(body.email as string);
      expect(roles[0].early).toBeUndefined();
      expect(roles[1]).toMatchObject({ roleId: well, early: true });
    } finally {
      await q("UPDATE org_roles SET coming_soon = 0 WHERE id = ?", [well]);
    }
    // CONTROL: the same two roles, the second open, carry no mark.
    const body = proposal({ checkConsent: consent(), roles: [{ roleId: gate, note: "" }, { roleId: well, note: "", commitmentPct: 40 }] });
    const open = await postJson(body);
    expect(open.status, JSON.stringify(open.body)).toBe(200);
    expect((await keptRoles(body.email as string)).some((r) => r.early)).toBe(false);
  });

  it("START A CONVERSATION (the lead, 20 Nov 2026): kept through the same door, confirmation sent, no commitment asked even where the role sets a minimum", async () => {
    await q("UPDATE org_roles SET commitment_min = 50 WHERE id = ?", [gate]);
    try {
      // CONTROL: a full application with no commitment is refused below the role's minimum.
      expect((await postJson(proposal({ checkConsent: consent() }))).status).toBe(400);
      const email = `talk${++n}@example.test`;
      const talk = await postJson({ kind: "conversation", name: "Rowan Field", email, why: "Ten years keeping gates.", roles: [{ roleId: gate, note: "" }], links: [{ label: "My work", url: "https://example.test/rowan" }] });
      expect(talk.status, JSON.stringify(talk.body)).toBe(200);
      expect(talk.body).toMatchObject({ sent: true });
      expect(state.sent).toHaveLength(1);
      const [row] = await q("SELECT body_json AS body FROM open_role_proposals WHERE email = ? LIMIT 1", [email]);
      const kept = typeof row.body === "string" ? JSON.parse(row.body) : row.body;
      expect(kept).toMatchObject({ kind: "conversation", why: "Ten years keeping gates.", roles: [{ roleId: gate, note: "" }], links: [{ label: "My work", url: "https://example.test/rowan" }] });
      expect(kept.card).toBeUndefined();
    } finally {
      await q("UPDATE org_roles SET commitment_min = NULL WHERE id = ?", [gate]);
    }
  });
});
