/**
 * AN APPLICANT'S PHOTO AND SOCIAL LINKS (the lead, 8 Dec 2026, item 2.1; shared/applicantPhoto.ts), over real HTTP and
 * the scratch schema, with a private folder of the suite's own.
 *
 * What is pinned:
 *
 *   - The photo goes ahead as a part, is checked by its own bytes, and is kept in the proposal's private folder with
 *     its fingerprint; the social links are kept as checked https addresses.
 *   - A photo that is not one, two photos, and a social link that is not https are refused on their own fields.
 *   - The Gate's desk read names the photo's door and the links for a person reviewing, and says nothing of either
 *     through the connector.
 *   - The photo door serves the image to a person reviewing, sandboxed and never cached, and answers the connector,
 *     and anybody outside the gate, as if there were no photo.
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
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { createOrgRole } from "../lib/orgChart";
import { readOpenProposal } from "../repos/openProposals";
import { usersRepo } from "../repos/users";
import { register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[openProposals.photo] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2099-01-01", endsOn: "2099-03-20", goals: [] };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2098-12-31" };


describe.skipIf(!configured)("an applicant's photo and social links, on a real schema", () => {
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
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "proposal-photo-"));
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

  let n = 0;
  const proposal = (over: Record<string, unknown> = {}) => ({
    name: "Rowan Field",
    email: `rowan.photo${++n}@example.test`,
    roles: [{ roleId: gate, note: "I open gates for a living." }],
    why: "I live up the road and the gate is always shut.",
    aim: "The gate opens at dawn every day.",
    ...over,
  });
  const lastId = () => state.sent[state.sent.length - 1].idempotencyKey.split(":")[1];
  const sha = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");
  /** A WebP: RIFF, a size, WEBP, then bytes. */
  const webp = (bytes = 2048) => {
    const b = crypto.randomBytes(bytes);
    Buffer.from("RIFF").copy(b, 0);
    b.writeUInt32LE(bytes - 8, 4);
    Buffer.from("WEBPVP8 ").copy(b, 8);
    return b;
  };
  const postForm = async (fd: FormData, url: string) => {
    const res = await fetch(`${base}${url}`, { method: "POST", body: fd }); // module-review-ok: a test calling its own local server
    return { status: res.status, body: (await res.json()) as any };
  };
  const sendPart = async (kind: string, bytes: Buffer, name: string) => {
    const fd = new FormData();
    fd.append("kind", kind);
    fd.append("part", new Blob([new Uint8Array(bytes)]), name);
    return postForm(fd, "/api/open-proposals/parts");
  };
  const postJson = async (body: unknown) => {
    const res = await fetch(`${base}/api/open-proposals`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); // module-review-ok: a test calling its own local server
    return { status: res.status, body: (await res.json()) as any };
  };
  const get = (url: string, headers: Record<string, string> = {}) => fetch(`${base}${url}`, { headers }); // module-review-ok: a test calling its own local server
  /** Send one application with a photo and two social links, confirm it, and give back its id and the photo's bytes. */
  const sendWithPhoto = async () => {
    const bytes = webp();
    const part = await sendPart("photo", bytes, "me.webp");
    expect(part.status, JSON.stringify(part.body)).toBe(200);
    const r = await postJson(proposal({ socials: ["https://www.instagram.com/rowan.test", "https://social.example.test/rowan"], parts: { photo: [part.body.id] } }));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const id = lastId();
    await q("UPDATE open_role_proposals SET status = 'confirmed', confirmed_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [id]);
    return { id, bytes };
  };

  it("keeps the photo by its own bytes in the proposal's private folder, and the social links as checked addresses", async () => {
    const { id, bytes } = await sendWithPhoto();
    const row = await readOpenProposal(pool, id);
    expect(row?.body.photo?.kind).toBe("webp");
    expect(row?.body.photo?.id).toMatch(/^ph-[0-9a-f]{16}$/);
    expect(row?.body.photo?.sha256).toBe(sha(bytes));
    expect(row?.body.socials).toEqual(["https://www.instagram.com/rowan.test", "https://social.example.test/rowan"]);
    const kept = row!.body.photo!;
    expect(sha(await fs.promises.readFile(path.join(dir, id, `${kept.id}.${kept.kind}`)))).toBe(sha(bytes));
  });

  it("refuses a photo that is not one, two photos, and a social link that is not https, each on its own field", async () => {
    expect(await sendPart("photo", Buffer.from("%PDF-1.7 not a photo"), "me.jpg")).toEqual({ status: 400, body: { error: PHOTO_WORDS.photoWrongType, field: "photo" } });
    const one = await sendPart("photo", webp(), "a.webp");
    const two = await sendPart("photo", webp(), "b.webp");
    expect(await postJson(proposal({ parts: { photo: [one.body.id, two.body.id] } }))).toEqual({ status: 400, body: { error: PHOTO_WORDS.photoUnreadable, field: "photo" } });
    expect(await postJson(proposal({ socials: ["http://plain.example.test/me"] }))).toEqual({ status: 400, body: { error: PHOTO_WORDS.socialNotHttps, field: "socials" } });
    // CONTROL: one photo and https links go.
    expect((await postJson(proposal({ socials: ["https://plain.example.test/me"], parts: { photo: [one.body.id] } }))).status).toBe(200);
  });

  it("the desk names the photo's door and the links for a person reviewing, and neither through the connector", async () => {
    const { id } = await sendWithPhoto();
    state.admin = true;
    state.user = { id: "u-admin-photo", role: "admin" };
    const desk = (await (await get("/api/admin/open-proposals")).json()) as any;
    const row = desk.proposals.find((p: any) => p.id === id);
    expect(row.photo).toBe(`/api/admin/open-proposals/${id}/photo`);
    expect(row.socials).toEqual(["https://www.instagram.com/rowan.test", "https://social.example.test/rowan"]);
    const viaAgent = (await (await get("/api/admin/open-proposals", { "x-village-connector": "1" })).json()) as any;
    const agentRow = viaAgent.proposals.find((p: any) => p.id === id);
    expect(agentRow).toBeTruthy();
    expect("photo" in agentRow).toBe(false);
    expect("socials" in agentRow).toBe(false);
  });

  it("the photo door serves a person reviewing, sandboxed and never cached, and nobody else", async () => {
    const { id, bytes } = await sendWithPhoto();
    // Outside the gate: refused before anything is read.
    expect((await get(`/api/admin/open-proposals/${id}/photo`)).status).toBe(401);
    state.admin = true;
    state.user = { id: "u-admin-photo", role: "admin" };
    const res = await get(`/api/admin/open-proposals/${id}/photo`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
    expect(sha(Buffer.from(await res.arrayBuffer()))).toBe(sha(bytes));
    // Through the connector, whoever's agent it is: as if there were no photo.
    expect((await get(`/api/admin/open-proposals/${id}/photo`, { "x-village-connector": "1" })).status).toBe(404);
    // A proposal with no photo: as if there were none.
    const r = await postJson(proposal());
    expect(r.status).toBe(200);
    expect((await get(`/api/admin/open-proposals/${lastId()}/photo`)).status).toBe(404);
  });
});
