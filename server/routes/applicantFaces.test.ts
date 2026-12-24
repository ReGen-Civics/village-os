/**
 * AN APPLICANT ADDS THEIR SOCIAL LINKS, THEN A HEADSHOT, LATER, OR DECLINES (the lead, 8 Dec 2026; routes/applicantFaces.ts),
 * over real HTTP and the scratch schema.
 *
 * What is pinned:
 *
 *   - The page asks for the social links first, then a headshot, then nothing; a decline moves it on as an answer does.
 *   - Only the applicant: a wrong token, another member, and anything through the connector change nothing.
 *   - The photo is checked by its bytes and kept in the proposal's private folder; one sent again replaces the first.
 *   - A decline never shows in review: the desk says "not given" exactly as for one never asked.
 *   - Nothing is emailed by any of it.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { PHOTO_WORDS } from "../../shared/applicantPhoto";
import { hashToken } from "../lib/applicationReview";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { createOrgRole } from "../lib/orgChart";
import { readOpenProposal } from "../repos/openProposals";
import { usersRepo } from "../repos/users";
import { register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[applicantFaces] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2099-01-01", endsOn: "2099-03-20", goals: [] };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2098-12-31" };


describe.skipIf(!configured)("an applicant adds their links and photo later, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  let dir = "";
  const state = { sent: [] as OutgoingEmail[], answer: { status: "sent", messageId: "m-1" } as PostResult, admin: false, free: null as number | null, user: null as { id: string; role: string } | null };
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "applicant-faces-"));
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-land', 'Land Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "opd-role-gate", name: "Gate Keeper", seats: 2, circleId: "c-land", aim: "Open the gate at dawn." });
    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any) => {
        if (state.admin) return true;
        res.status(401).json({ error: "auth_required" });
        return false;
      },
      authedUser: async () => state.user,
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
      // The real volume, unless a case fills it.
      freeBytes: async (d: string) => (state.free === null ? (await fs.promises.statfs(fs.existsSync(d) ? d : os.tmpdir()).then((s) => Number(s.bavail) * Number(s.bsize))) : state.free),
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
    state.admin = false;
    state.free = null;
    state.user = null;
  });

  const sha = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");
  const webp = (bytes = 2048) => {
    const b = crypto.randomBytes(bytes);
    Buffer.from("RIFF").copy(b, 0);
    b.writeUInt32LE(bytes - 8, 4);
    Buffer.from("WEBPVP8 ").copy(b, 8);
    return b;
  };
  let n = 0;
  /** A confirmed TEST application sent before the form asked for links or a photo, with its status link's token. */
  const older = async (applicantUserId: string | null = null, sentAt = "2026-12-01 12:00:00") => {
    const id = `op-${crypto.randomBytes(10).toString("hex")}`;
    const token = crypto.randomBytes(16).toString("hex");
    await q("INSERT INTO open_role_proposals (id, name, email, email_key, status, target_season_id, body_json, confirm_hash, created_at, confirmed_at) VALUES (?, 'Rowan Field', ?, ?, 'confirmed', 's-next', ?, 'h', ?, ?)", [id, `rowan.faces${++n}@example.test`, `rowan.faces${n}@example.test`, JSON.stringify({ roles: [{ roleId: gate, note: "TEST" }], why: "TEST", aim: "TEST" }), sentAt, sentAt]);
    await q("INSERT INTO application_steps (application_ref, kind, subject, stamped_at, detail_json) VALUES (?, 'confirmed', '', NOW(3), ?)", [id, JSON.stringify({ roleIds: [gate], statusHash: hashToken(token), applicantUserId })]);
    return { id, token };
  };
  const send = async (url: string, init: RequestInit = {}) => {
    const res = await fetch(`${base}${url}`, init); // module-review-ok: a test calling its own local server
    return { status: res.status, body: (await res.json().catch(() => null)) as any };
  };
  const json = (body: unknown, headers: Record<string, string> = {}) => ({ method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const photoForm = (bytes: Buffer, name = "me.webp") => {
    const fd = new FormData();
    fd.append("photo", new Blob([new Uint8Array(bytes)]), name);
    return { method: "POST", body: fd };
  };

  it("asks for the social links first, then a headshot, then nothing, and keeps each where review reads it", async () => {
    const { id, token } = await older();
    const at = (p: string) => `/api/application-status/${id}/${p}?token=${token}`;
    expect((await send(at("faces"))).body).toEqual({ ask: "socials" });
    expect(await send(at("socials"), json({ socials: ["http://plain.example.test"] }))).toEqual({ status: 400, body: { error: PHOTO_WORDS.socialNotHttps, field: "socials" } });
    expect((await send(at("socials"), json({ socials: ["https://www.instagram.com/rowan.test"] }))).status).toBe(200);
    expect((await send(at("faces"))).body).toEqual({ ask: "photo" });
    const first = webp();
    expect((await send(at("photo"), photoForm(first))).status).toBe(200);
    expect((await send(at("faces"))).body).toEqual({ ask: null });
    const row = await readOpenProposal(pool, id);
    expect(row?.body.socials).toEqual(["https://www.instagram.com/rowan.test"]);
    expect(row?.body.photo?.sha256).toBe(sha(first));
    const kept = row!.body.photo!;
    expect(sha(await fs.promises.readFile(path.join(dir, id, `${kept.id}.${kept.kind}`)))).toBe(sha(first));
    // Sent again: the new one takes the first one's place, whose bytes go.
    const second = webp(3000);
    expect((await send(at("photo"), photoForm(second))).status).toBe(200);
    const again = (await readOpenProposal(pool, id))!.body.photo!;
    expect(again.sha256).toBe(sha(second));
    expect(fs.existsSync(path.join(dir, id, `${kept.id}.${kept.kind}`))).toBe(false);
    // A file that is not a photo is refused by its bytes.
    expect(await send(at("photo"), photoForm(Buffer.from("%PDF-1.7 no"), "me.jpg"))).toEqual({ status: 400, body: { error: PHOTO_WORDS.photoWrongType, field: "photo" } });
    // Nothing was emailed by any of it.
    expect(state.sent).toEqual([]);
  });

  it("a proposal sent since the form asks for both is asked nothing again: leaving them empty was the answer (23 Dec 2026)", async () => {
    const since = await older(null, "2026-12-10 00:00:00");
    expect((await send(`/api/application-status/${since.id}/faces?token=${since.token}`)).body).toEqual({ ask: null });
    // CONTROL: the same proposal sent the day before is asked.
    const before = await older(null, "2026-12-08 23:00:00");
    expect((await send(`/api/application-status/${before.id}/faces?token=${before.token}`)).body).toEqual({ ask: "socials" });
  });

  it("uploads sent at the same moment leave exactly one photo in the folder, the one review reads (Technical Operations' privacy review)", async () => {
    const { id, token } = await older();
    const at = `/api/application-status/${id}/photo?token=${token}`;
    expect((await send(at, photoForm(webp()))).status).toBe(200);
    // Six at once, each replacing whatever stood before it.
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => send(at, photoForm(webp(2048 + i * 64)))));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    const kept = (await readOpenProposal(pool, id))!.body.photo!;
    const photos = (await fs.promises.readdir(path.join(dir, id))).filter((f) => f.endsWith(".webp"));
    expect(photos).toEqual([`${kept.id}.${kept.kind}`]);
  });

  it("a decline moves the asking on and never shows in review: the desk reads not given, as for one never asked", async () => {
    const { id, token } = await older();
    const at = (p: string) => `/api/application-status/${id}/${p}?token=${token}`;
    expect((await send(at("socials"), json({ decline: true }))).body).toEqual({ success: true, declined: true });
    expect((await send(at("faces"))).body).toEqual({ ask: "photo" });
    expect((await send(at("photo"), json({ decline: true }))).body).toEqual({ success: true, declined: true });
    expect((await send(at("faces"))).body).toEqual({ ask: null });
    state.admin = true;
    state.user = { id: "u-admin-faces", role: "admin" };
    const desk = (await (await fetch(`${base}/api/admin/open-proposals`)).json()) as any; // module-review-ok: a test calling its own local server
    const card = desk.proposals.find((p: any) => p.id === id);
    expect(card.photo).toBeNull();
    expect(card.socials).toEqual([]);
    expect(JSON.stringify(card)).not.toContain("declined");
    expect(JSON.stringify(card)).not.toContain("facesDeclined");
  });

  it("only the applicant: a wrong token, another member, the connector and a closed application change nothing", async () => {
    const { id, token } = await older("u-rowan");
    expect((await send(`/api/application-status/${id}/socials?token=wrong`, json({ decline: true }))).status).toBe(404);
    expect((await send(`/api/application-status/${id}/socials?token=${token}`, json({ decline: true }, { "x-village-connector": "1" }))).status).toBe(404);
    // Signed in as somebody who is not its applicant (the applicant's own account is the one isApplicant trusts, as
    // every applicant door reads it): nothing; signed out: asked to sign in.
    state.user = { id: "u-other", role: "member" };
    expect((await send(`/api/governance/applications/${id}/socials`, json({ decline: true }))).status).toBe(404);
    expect((await send(`/api/governance/applications/${id}/faces`)).status).toBe(404);
    state.user = null;
    expect((await send(`/api/governance/applications/${id}/faces`)).status).toBe(401);
    expect((await readOpenProposal(pool, id))?.body.facesDeclined).toBeUndefined();
    // CONTROL: the right token takes the links.
    expect((await send(`/api/application-status/${id}/socials?token=${token}`, json({ socials: ["https://www.linkedin.com/in/rowan-test"] }))).status).toBe(200);
    expect((await readOpenProposal(pool, id))?.body.socials).toEqual(["https://www.linkedin.com/in/rowan-test"]);
    // Adopted (rehearsal finding 13): the asking stops after the yes.
    await q("UPDATE open_role_proposals SET status = 'adopted', decided_at = NOW(3) WHERE id = ?", [id]);
    expect((await send(`/api/application-status/${id}/faces?token=${token}`)).body).toEqual({ ask: null });
    // Closed: the asking stops and nothing more is taken.
    await q("UPDATE open_role_proposals SET status = 'declined', decided_at = NOW(3) WHERE id = ?", [id]);
    expect((await send(`/api/application-status/${id}/faces?token=${token}`)).body).toEqual({ ask: null });
    expect((await send(`/api/application-status/${id}/photo?token=${token}`, photoForm(webp()))).status).toBe(404);
    expect((await readOpenProposal(pool, id))?.body.photo).toBeUndefined();
  });
});
