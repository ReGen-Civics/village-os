/**
 * THE APPLICANT EDITS THEIR WHOLE APPLICATION, AND EVERY EDIT IS NOTED (the lead, 8 Dec 2026: "Can we change it that
 * they can edit EVERYTHING and this is accessible in their profile - and that any edits are noted.";
 * shared/proposalEdits.ts). Over real HTTP and the S5 scratch schema; nothing is sent for real.
 *
 * What is pinned, each with a control that fails for the reason claimed:
 *   - an edit by the emailed link changes the answers in place, keeps what the village keeps, and notes each change
 *   - a partial edit leaves every answer it does not carry as it was
 *   - the locks: the roles, the address, a full proposal's kind, and terms once a counter-offer exists
 *   - the same checks as a new application, and the freeze at the anchor circle (ruling 7)
 *   - who may edit: the link, a verified visit at the same address, the applicant's own account; nobody else
 *   - files kept, added and taken off, the taken ones deleted from disk
 *   - the team reads what changed since they last read it, once
 *   - erasing the application erases the record of edits
 *   - the applicant reads back their own answers to change them, by the same proofs, never what the village keeps
 *   - the applicant follows their offers and counter-offers (59a), by the same proofs, with no decider's name
 *   - an edit keeps the answers today's form doesn't show, so a save that changes nothing records nothing on an older card
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { emailKeyOf } from "../../shared/comms/address";
import { EDIT_REFUSALS } from "../../shared/proposalEdits";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { loadVariables } from "../lib/variables";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { usersRepo } from "../repos/users";
import { register } from "./openProposals";
import { signLink } from "../lib/comms/links";

const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n" + "x".repeat(200));

const configured = testDbConfigured();
if (!configured) console.warn("[applicationEdit] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2037-01-01" };
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01", endsOn: "2037-03-20" };
const person = (id: string, name: string) => ({ id, name, email: `${id}@example.test` });
const FOUNDER = person("u-ae-founder", "Fern Oak");
const IA = person("u-ae-ia", "Iva Alder");
const IB = person("u-ae-ib", "Ivo Birch");
const FINAL = person("u-ae-final", "Flor Lima");
const OUTSIDER = person("u-ae-out", "Olly Out");

describe.skipIf(!configured)("the applicant edits their whole application, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  let roleA = "";
  let roleB = "";
  let roleFinal = "";
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "applicationedit-"));

  const state = {
    viewer: null as string | null,
    sent: [] as OutgoingEmail[],
    notices: [] as Array<{ userId: string; type: string; title: string; body?: string; dedupeKey: string; link?: string | null }>,
  };

  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  const variable = async (key: string, value: string) => {
    await q("INSERT INTO game_variables (config_key, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [key, value]);
    await loadVariables(pool);
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    const have = new Set((await q("SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'org_roles'")).map((r: any) => String(r.c)));
    for (const col of ["conversations", "selection_criteria", "conversation_mode"]) if (!have.has(col)) await q(`ALTER TABLE org_roles ADD COLUMN ${col} text NULL`);
    const users = usersRepo(pool);
    for (const p of [FOUNDER, IA, IB, FINAL, OUTSIDER]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-ae', 'Core Circle', '[]', 0), ('c-ae-people', 'People Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "ae-role-lead", name: "Lead Steward", seats: 1, circleId: "c-ae", aim: "Hold the money." });
    roleA = await createOrgRole(pool, { id: "ae-role-ops", name: "Operations Role", seats: 1, circleId: "c-ae", aim: "Hold operations." });
    roleB = await createOrgRole(pool, { id: "ae-role-data", name: "Data Role", seats: 1, circleId: "c-ae-people", aim: "Hold data." });
    roleFinal = await createOrgRole(pool, { id: "ae-role-final", name: "Final Call Role", seats: 1, circleId: "c-ae-people", aim: "Make the final call." });
    const until = new Date("2036-12-01T00:00:00Z");
    for (const [r, u] of [[roleA, IA], [roleB, IB], [roleFinal, FINAL]] as const) await seatHolder(pool, r, { userId: u.id, seasonId: "s-now", termEndsAt: until });
    // One conversation, held by the operations role.
    await q("UPDATE org_roles SET conversations = ? WHERE id = ?", [JSON.stringify([{ roleId: roleA, minutes: 30, final: false }]), gate]);
    await variable("org.final_call_role", roleFinal);

    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      proposalFileDir: path.join(dataDir, "private-proposal-files"),
      guardCapability: async (_req: any, res: any, cap: string, refusal?: { status: number; body: unknown }) => {
        const ok = !!state.viewer && (cap === "terms.read" ? true : state.viewer === FOUNDER.id);
        if (ok) return true;
        if (refusal) res.status(refusal.status).json(refusal.body);
        else res.status(state.viewer ? 403 : 401).json({ error: state.viewer ? "forbidden" : "auth_required" });
        return false;
      },
      authedUser: async () => (state.viewer ? await usersRepo(pool).byId(state.viewer) : null),
      commsPostOffice: { getPool: () => pool },
      deploymentOrigin: () => ORIGIN,
      projectName: () => "Test Village",
      escapeHtml,
      seasonState: () => ({ current: NOW_SEASON, seasons: [NOW_SEASON, NEXT], timezone: "UTC" }),
      postEmail: async (email: OutgoingEmail) => {
        state.sent.push(email);
        return { status: "sent", messageId: "m-1" } as PostResult;
      },
      governanceLifecycle: () => "public",
      notify: async (n: any) => {
        state.notices.push(n);
        return { fresh: true };
      },
      notifyAdmins: async () => {},
      members: usersRepo(pool),
      firstName: (name: string) => String(name ?? "").trim().split(/\s+/)[0] ?? "",
      liveHoldersOf: async () => [FOUNDER.id],
      rolesCarrying: () => [],
      loadRoleHolders: () => [],
      seatCalendar: () => ({ seasons: [NOW_SEASON, NEXT], currentSeasonId: "s-now", timezone: "UTC" }),
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      stageOf: async () => "guest",
      recordStageEvent: async () => {},
      sessionsOn: () => false,
      verifiedAddress: async (req: any) => (typeof req.headers["x-test-proved"] === "string" ? req.headers["x-test-proved"] : null),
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
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    state.viewer = null;
    state.sent.length = 0;
    state.notices.length = 0;
  });

  const call = async (method: string, p: string, body?: unknown, as: string | null = null, proved: string | null = null) => {
    state.viewer = as;
    try {
      const res = await fetch(`${base}${p}`, { // module-review-ok: a test calling its own local server, never an outside host
        method,
        headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(proved ? { "x-test-proved": proved } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      return { status: res.status, body: json, text, headers: res.headers };
    } finally {
      state.viewer = null;
    }
  };

  const tokenOf = (mail: OutgoingEmail) => {
    const line = mail.text.split("\n").find((l) => /https:\/\/village\.example\.test\//.test(l)) as string;
    return new URL(/(https:\/\/\S+)/.exec(line)![1]).searchParams.get("token") as string;
  };

  const confirmed = async (email: string, roleId = gate) => {
    const before = state.sent.length;
    const r = await call("POST", "/api/open-proposals", { name: "Rowan Field", email, locale: "en", roles: [{ roleId, note: "I keep books." }], why: "I want to hold the money well.", aim: "A clear budget." });
    expect(r.status, r.text).toBe(200);
    const mail = state.sent[before];
    const id = mail.idempotencyKey.split(":")[1];
    expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) })).status).toBe(200);
    return id;
  };

  const app = (id: string) => `/api/governance/applications/${id}`;
  const interviewOf = async (id: string) => Number((await q("SELECT id FROM application_interviews WHERE application_ref = ? ORDER BY position LIMIT 1", [id]))[0].id);
  const status = async (id: string) => {
    const r = await call("GET", `/api/application-status/${id}?token=${encodeURIComponent(signLink("application_status", { ref: id }, 1))}`);
    expect(r.status, r.text).toBe(200);
    return r.body.status;
  };
  const refine = (id: string, body: unknown) => call("POST", `/api/application-status/${id}/proposal?token=${encodeURIComponent(signLink("application_status", { ref: id }, 1))}`, body);
  const nowOf = async (id: string) => (await status(id)).sixStages.now;
  /** Shortlisted, the first conversation written up, references asked: References and proposal. */
  const atReferences = async (email: string) => {
    const id = await confirmed(email);
    expect((await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, FOUNDER.id)).status).toBe(200);
    await q("UPDATE application_interviews SET state = 'scored' WHERE id = ?", [await interviewOf(id)]);
    expect((await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id)).status).toBe(200);
    return id;
  };

  /**
   * Everything References and proposal asks (QA round 4): the references asked if they were not, given by the
   * applicant's own link, and each followed up (fixture SQL: the follow-up door is tested in applicantOnboarding.test).
   */
  const readyForFinal = async (id: string) => {
    const [asked] = await q("SELECT COUNT(*) AS n FROM application_steps WHERE application_ref = ? AND kind = 'refs_asked'", [id]);
    if (!Number(asked.n)) expect((await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id)).status).toBe(200);
    const given = await call("POST", `/api/application-status/${id}/references?token=${encodeURIComponent(signLink("application_status", { ref: id }, 1))}`, {
      references: [
        { name: "Ana Reference", email: "ana.reference@example.test", whatsapp: "+506 8888 1234", how: "We kept the books of a farm together.", ally: "" },
        { name: "Ben Reference", email: "ben.reference@example.test", whatsapp: "+506 8888 1234", how: "He hired me for two harvests.", ally: "" },
      ],
    });
    expect(given.status, given.text).toBe(200);
    await q("UPDATE application_references SET followed_up_at = NOW(3) WHERE application_ref = ?", [id]);
  };

  const link = (id: string) => `?token=${encodeURIComponent(signLink("application_status", { ref: id }, 1))}`;
  const edit = (id: string, body: unknown) => call("POST", `/api/application-status/${id}/edit${link(id)}`, body);
  const bodyOf = async (id: string) => {
    const [row] = await q("SELECT name, body_json FROM open_role_proposals WHERE id = ?", [id]);
    return { name: row.name as string, body: typeof row.body_json === "string" ? JSON.parse(row.body_json) : row.body_json };
  };
  const fileDir = path.join(dataDir, "private-proposal-files");
  const sendPart = async (bytes: Buffer, name: string) => {
    const fd = new FormData();
    fd.append("kind", "files");
    fd.append("part", new Blob([new Uint8Array(bytes)]), name);
    const res = await fetch(`${base}/api/open-proposals/parts`, { method: "POST", body: fd }); // module-review-ok: a test calling its own local server
    const json = (await res.json()) as any;
    expect(res.status, JSON.stringify(json)).toBe(200);
    return String(json.id);
  };

  it("an edit by the link changes the answers in place, keeps what the village keeps, and notes each change", async () => {
    const id = await confirmed("edit-basic@example.test");
    const was = await bodyOf(id);
    const r = await edit(id, {
      name: "Rowan Fields",
      roles: [{ roleId: gate, note: "I keep books, and I teach it." }],
      why: "I kept the books of two farms for six years.",
      aim: "A clear budget.",
      selfKnowledge: "Projector, 2/4.",
      links: [{ label: "My work", url: "https://example.test/work" }],
    });
    expect(r.status, r.text).toBe(200);
    expect(r.body.changed).toEqual(["name", "roles", "why", "selfKnowledge", "links"]);
    const now = await bodyOf(id);
    expect(now.name).toBe("Rowan Fields");
    expect(now.body.why).toBe("I kept the books of two farms for six years.");
    expect(now.body.selfKnowledge).toBe("Projector, 2/4.");
    // What the village keeps on the application is untouched: its language and its term.
    expect(now.body.locale).toBe(was.body.locale);
    expect(now.body.term).toEqual(was.body.term);
    // Noted: one entry, what each answer said before; the why and aim versions the walkthrough shows grew too.
    expect(now.body.edits).toHaveLength(1);
    expect(now.body.edits[0].keys).toEqual(["name", "roles", "why", "selfKnowledge", "links"]);
    expect(now.body.edits[0].before).toMatchObject({ name: "Rowan Field", why: "I want to hold the money well." });
    expect(now.body.edits[0].before.selfKnowledge).toBeUndefined();
    expect(now.body.proposalVersions.map((v: any) => v.why)).toEqual(["I want to hold the money well."]);
    // CONTROL: the same answers again change nothing and note nothing.
    const again = await edit(id, { why: "I kept the books of two farms for six years." });
    expect([again.status, again.body.error, again.body.message]).toEqual([400, "unchanged", EDIT_REFUSALS.unchanged]);
    expect((await bodyOf(id)).body.edits).toHaveLength(1);
  });

  it("a partial edit leaves every answer it does not carry as it was", async () => {
    const id = await confirmed("edit-partial@example.test");
    expect((await edit(id, { selfKnowledge: "Generator." })).status).toBe(200);
    const now = await bodyOf(id);
    expect([now.body.why, now.body.aim, now.body.roles[0].note, now.body.selfKnowledge]).toEqual(["I want to hold the money well.", "A clear budget.", "I keep books.", "Generator."]);
    // An edit that carries another answer keeps this one as it was.
    expect((await edit(id, { aim: "A budget in one page." })).status).toBe(200);
    expect((await bodyOf(id)).body.selfKnowledge).toBe("Generator.");
    // An answer carried empty is an answer: it is taken off.
    expect((await edit(id, { selfKnowledge: "" })).status).toBe(200);
    expect((await bodyOf(id)).body.selfKnowledge).toBeUndefined();
  });

  it("an edit keeps the photo and what they declined, and their social links unless it sends new ones", async () => {
    const id = await confirmed("edit-faces@example.test");
    const photo = { id: "ph-0123456789abcdef", kind: "webp", size: 10, sha256: "a".repeat(64) };
    const before = (await bodyOf(id)).body;
    const faced = { ...before, photo, socials: ["https://social.example.test/fern"], facesDeclined: { photo: "2099-01-05T00:00:00.000Z" } };
    await q("UPDATE open_role_proposals SET body_json = ? WHERE id = ?", [JSON.stringify(faced), id]);
    expect((await edit(id, { aim: "A budget in one page." })).status).toBe(200);
    const kept = (await bodyOf(id)).body;
    expect([kept.photo, kept.socials, kept.facesDeclined, kept.aim]).toEqual([photo, ["https://social.example.test/fern"], { photo: "2099-01-05T00:00:00.000Z" }, "A budget in one page."]);
    // Links sent with the edit are the links now; the photo stays.
    expect((await edit(id, { socials: [] })).status).toBe(200);
    const after = (await bodyOf(id)).body;
    expect([after.socials, after.photo]).toEqual([undefined, photo]);
    // The change is noted, and the record never keeps the old links: they are for people's eyes alone.
    const last = after.edits[after.edits.length - 1];
    expect([last.keys, last.before]).toEqual([["socials"], { socials: { socialLinks: true } }]);
    expect(JSON.stringify(after.edits)).not.toContain("social.example.test");
  });

  it("THEIR PHOTO AND LINKS CHANGE TOO (the lead, 8 Dec 2026: \"they can edit EVERYTHING\"): read back, replaced, taken off, by them alone", async () => {
    const id = await confirmed("edit-photo@example.test");
    const firstPic = Buffer.alloc(64, 7);
    Buffer.from("RIFF").copy(firstPic, 0);
    Buffer.from("WEBP").copy(firstPic, 8);
    const sendPhoto = async (bytes: Buffer) => {
      const fd = new FormData();
      fd.append("kind", "photo");
      fd.append("part", new Blob([new Uint8Array(bytes)]), "me.webp");
      const res = await fetch(`${base}/api/open-proposals/parts`, { method: "POST", body: fd }); // module-review-ok: a test calling its own local server
      expect(res.status).toBe(200);
      return String(((await res.json()) as any).id);
    };
    // A photo and links sent with a change are kept in the application's own private folder.
    expect((await edit(id, { socials: ["https://social.example.test/fern"], parts: { photo: [await sendPhoto(firstPic)] } })).status).toBe(200);
    const one = (await bodyOf(id)).body;
    expect(one.photo.id).toMatch(/^ph-[0-9a-f]{16}$/);
    const firstFile = path.join(fileDir, id, `${one.photo.id}.${one.photo.kind}`);
    expect(fs.existsSync(firstFile)).toBe(true);
    // Read back for the form: the links, and that a photo is there; never its bytes or its id.
    const own = await call("GET", `/api/application-status/${id}/answers${link(id)}`);
    expect(own.body.faces).toEqual({ socials: ["https://social.example.test/fern"], photo: true });
    expect(own.text).not.toContain(one.photo.id);
    // Another photo takes its place, and the one before is deleted.
    const secondPic = Buffer.alloc(80, 9);
    Buffer.from("RIFF").copy(secondPic, 0);
    Buffer.from("WEBP").copy(secondPic, 8);
    expect((await edit(id, { parts: { photo: [await sendPhoto(secondPic)] } })).status).toBe(200);
    const two = (await bodyOf(id)).body;
    expect(two.photo.id).not.toBe(one.photo.id);
    expect(fs.existsSync(firstFile)).toBe(false);
    // The record says the photo changed, never which one it was.
    const record = JSON.stringify(two.edits);
    expect(two.edits[two.edits.length - 1]).toMatchObject({ keys: ["photo"], before: { photo: { photo: true } } });
    expect(record).not.toContain(one.photo.id);
    expect(record).not.toContain(one.photo.sha256);
    // A change that does not touch the photo keeps it; taking it off deletes it.
    expect((await edit(id, { aim: "A budget in one page." })).status).toBe(200);
    expect((await bodyOf(id)).body.photo.id).toBe(two.photo.id);
    expect((await edit(id, { removePhoto: true })).status).toBe(200);
    expect((await bodyOf(id)).body.photo).toBeUndefined();
    expect(fs.existsSync(path.join(fileDir, id, `${two.photo.id}.${two.photo.kind}`))).toBe(false);
    // Through an agent, whoever's it is: the answers carry no links or photo, and neither can be changed.
    const viaAgent = (p: string, body?: unknown) =>
      fetch(`${base}${p}`, { method: body === undefined ? "GET" : "POST", headers: { "x-village-connector": "1", ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) }); // module-review-ok: a test calling its own local server
    const agentRead = (await (await viaAgent(`/api/application-status/${id}/answers${link(id)}`)).json()) as any;
    expect(agentRead.faces).toBeNull();
    const refused = await viaAgent(`/api/application-status/${id}/edit${link(id)}`, { socials: ["https://social.example.test/other"] });
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as any).message).toBe(EDIT_REFUSALS.faces_by_you);
    expect((await bodyOf(id)).body.socials).toEqual(["https://social.example.test/fern"]);
  });

  it("an edit keeps the answers today's form doesn't show: a save that changes nothing records nothing on an older card", async () => {
    const id = await confirmed("edit-older-card@example.test");
    // An application sent through an older form: a love-letter tick, hours, terms to talk about, a role's moves, a
    // goal's moves and date. Today's form asks none of these and sends each back empty (shared/editKeepsUnshown.ts).
    const older = {
      roles: [{ roleId: gate, moves: [{ text: "Open the books", target: "every week" }], firstMoon: [{ quest: "Balance the books", doneWhen: "they balance", moves: "Open the books", date: "2026-12-20" }] }],
      serves: [],
      hours: "ten a week",
      commitmentPct: 60,
      agreed: { loveLetter: true, nda: true },
      timeZone: "America/Costa_Rica",
      windows: ["weekday-mornings"],
      terms: { choice: "talk", note: "About the pay." },
    };
    await q("UPDATE open_role_proposals SET body_json = ? WHERE id = ?", [JSON.stringify({ ...(await bodyOf(id)).body, card: older }), id]);
    // What today's form sends back for it, changing nothing: each role's note empty, the card without what it never asks.
    const form = (why: string, goals = [{ quest: "Balance the books", doneWhen: "they balance" }]) => ({
      roles: [{ roleId: gate, note: "" }],
      why,
      aim: "A clear budget.",
      card: { roles: [{ roleId: gate, moves: [], firstMoon: goals }], timeZone: "America/Costa_Rica", windows: ["weekday-mornings"], earliestStart: "", terms: { answers: {} }, commitmentPct: 60, serves: [], agreed: { nda: true } },
    });
    const same = await edit(id, form("I want to hold the money well."));
    expect([same.status, same.body.error]).toEqual([400, "unchanged"]);
    const untouched = (await bodyOf(id)).body;
    expect([untouched.card, untouched.roles[0].note, untouched.edits ?? []]).toEqual([older, "I keep books.", []]);
    // A real change through the form changes what it shows, and carries every part it does not.
    const goals = [{ quest: "Balance the books", doneWhen: "they balance" }, { quest: "Write the budget", doneWhen: "it is one page" }];
    const r = await edit(id, form("I kept the books of two farms.", goals));
    expect(r.status, r.text).toBe(200);
    expect(r.body.changed).toEqual(["why", "card"]);
    const now = (await bodyOf(id)).body;
    expect(now.roles[0].note).toBe("I keep books.");
    expect([now.card.hours, now.card.agreed, now.card.terms]).toEqual(["ten a week", { loveLetter: true, nda: true }, { choice: "talk", note: "About the pay." }]);
    expect(now.card.roles[0].moves).toEqual([{ text: "Open the books", target: "every week" }]);
    expect(now.card.roles[0].firstMoon).toEqual([
      { quest: "Balance the books", doneWhen: "they balance", moves: "Open the books", date: "2026-12-20" },
      { quest: "Write the budget", doneWhen: "it is one page" },
    ]);
  });

  it("roles changing on an older card: the roles that stay keep their notes and card, a role taken off goes with its own, a new one starts empty", async () => {
    const id = await confirmed("edit-older-roles@example.test");
    // An older application for two roles, each with its note, its card and the season goal it serves.
    const card = {
      roles: [
        { roleId: gate, moves: [{ text: "Open the books", target: "every week" }], firstMoon: [{ quest: "Balance the books", doneWhen: "they balance", moves: "Open the books", date: "2026-12-20" }] },
        { roleId: roleA, moves: [], firstMoon: [{ quest: "Run the week", doneWhen: "the week runs" }] },
      ],
      serves: [
        { goalId: "g-older", how: "Balance the books", roleId: gate, goal: "Hold the money" },
        { goalId: "g-older", how: "Run the week", roleId: roleA, goal: "Hold the money" },
      ],
      hours: "ten a week",
      commitmentPct: 50,
      agreed: { loveLetter: true, nda: true },
      timeZone: "America/Costa_Rica",
      windows: ["weekday-mornings"],
      terms: { choice: "talk", note: "About the pay." },
    };
    const was = (await bodyOf(id)).body;
    const roles = [{ ...was.roles[0], commitmentPct: 50 }, { roleId: roleA, note: "I run the week.", commitmentPct: 50 }];
    await q("UPDATE open_role_proposals SET body_json = ? WHERE id = ?", [JSON.stringify({ ...was, roles, card }), id]);
    // Today's form takes the second role off and adds another: every note sent empty, the first role's card and goal as they were.
    const r = await edit(id, {
      roles: [{ roleId: gate, note: "", commitmentPct: 50 }, { roleId: roleB, note: "", commitmentPct: 50 }],
      card: { roles: [{ roleId: gate, moves: [], firstMoon: [{ quest: "Balance the books", doneWhen: "they balance" }] }], timeZone: "America/Costa_Rica", windows: ["weekday-mornings"], earliestStart: "", terms: { answers: {} }, commitmentPct: 50, serves: [{ goalId: "g-older", how: "Balance the books", roleId: gate }], agreed: { nda: true } },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.changed).toEqual(expect.arrayContaining(["appliedFor", "roles"]));
    const now = (await bodyOf(id)).body;
    // The role that stays keeps its note; the new role has none to keep; the role taken off goes with its note.
    expect(now.roles.map((x: any) => [x.roleId, x.note])).toEqual([[gate, "I keep books."], [roleB, ""]]);
    // The card names only the roles applied for now, and keeps every answer the form doesn't show for the one that stays.
    expect(now.card.roles).toEqual([card.roles[0]]);
    expect(now.card.serves).toEqual([card.serves[0]]);
    expect([now.card.hours, now.card.agreed, now.card.terms]).toEqual(["ten a week", { loveLetter: true, nda: true }, { choice: "talk", note: "About the pay." }]);
  });

  it("the locks: the address, the kind, and terms (the roles among them) once a counter-offer exists, each said in words", async () => {
    const id = await confirmed("edit-locks@example.test");
    const address = await edit(id, { email: "someone-else@example.test", why: "New why." });
    expect([address.status, address.body.error]).toEqual([409, "address_fixed"]);
    // CONTROL: the same address, said in capitals, is the same address.
    expect((await edit(id, { email: "EDIT-LOCKS@example.test", why: "New why." })).status).toBe(200);
    const kind = await edit(id, { kind: "conversation", why: "Just a chat." });
    expect([kind.status, kind.body.error]).toEqual([409, "kind_fixed"]);
    // A counter-offer on the table: the terms change there, everything else here.
    await q("UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.counterOffer', JSON_EXTRACT(?, '$')) WHERE id = ?", [JSON.stringify({ revisions: [{ at: "2026-12-01T00:00:00Z", byId: FOUNDER.id, by: "Fern", changes: [{ key: "rhythm", from: "weekly", to: "monthly" }] }], replies: {} }), id]);
    const terms = await edit(id, { rampUp: true });
    expect([terms.status, terms.body.error, terms.body.message]).toEqual([409, "terms_in_offer", EDIT_REFUSALS.terms_in_offer]);
    // The roles are terms in a counter-offer (lane C3): no role changes while one is open.
    const roles = await edit(id, { roles: [{ roleId: roleA, note: "Another role." }] });
    expect([roles.status, roles.body.error]).toEqual([409, "terms_in_offer"]);
    expect((await edit(id, { aim: "A budget anyone can read." })).status).toBe(200);
    // Nothing a refused edit carried was written.
    const now = await bodyOf(id);
    expect([now.body.rampUp, now.body.roles.map((r: any) => r.roleId)]).toEqual([undefined, [gate]]);
  });

  it("ROLES MAY CHANGE (lane C3): a role offered now is taken, the record names the roles before, and a role already waiting from this address is refused", async () => {
    const id = await confirmed("edit-roles@example.test");
    const swapped = await edit(id, { roles: [{ roleId: roleA, note: "I run the week." }] });
    expect(swapped.status, JSON.stringify(swapped.body)).toBe(200);
    expect(swapped.body.changed).toEqual(expect.arrayContaining(["appliedFor", "roles"]));
    const now = await bodyOf(id);
    expect(now.body.roles.map((r: any) => [r.roleId, r.note])).toEqual([[roleA, "I run the week."]]);
    const entry = now.body.edits.at(-1);
    expect(entry.before.appliedFor).toEqual(["Lead Steward"]);
    // The review's own copy follows: the status page names the role applied for now.
    expect((await status(id)).roles).toEqual(["Operations Role"]);
    // An unknown role is refused as on a first send, and nothing is written.
    const unknown = await edit(id, { roles: [{ roleId: "no-such-role", note: "x" }] });
    expect(unknown.status).toBe(400);
    expect((await bodyOf(id)).body.roles.map((r: any) => r.roleId)).toEqual([roleA]);
    // Another application from the same address waits for the Lead Steward role: this one cannot take it too.
    const other = await confirmed("edit-roles@example.test", gate);
    expect(other).not.toBe(id);
    const twice = await edit(id, { roles: [{ roleId: roleA, note: "I run the week.", commitmentPct: 50 }, { roleId: gate, note: "And the books.", commitmentPct: 50 }] });
    expect([twice.status, twice.body.error, twice.body.message], JSON.stringify(twice.body)).toEqual([409, "role_waiting", EDIT_REFUSALS.role_waiting]);
    // CONTROL: the other application, from the same address, may take a role nobody else from it waits for.
    const control = await edit(other, { roles: [{ roleId: gate, note: "I keep books.", commitmentPct: 50 }, { roleId: roleB, note: "And data.", commitmentPct: 50 }] });
    expect(control.status, JSON.stringify(control.body)).toBe(200);
  });

  it("THE REVIEW FOLLOWS A CHANGE OF ROLES (the lead, 9 Dec 2026, Q79 to Q82): unbooked conversations move to the new path, booked ones stay, the circle's asks follow, and the holders hear it in the app only", async () => {
    // The operations role's own path: one conversation, with the data role.
    await q("UPDATE org_roles SET conversations = ? WHERE id = ?", [JSON.stringify([{ roleId: roleB, minutes: 20, final: false }]), roleA]);
    try {
      const ivs = (ref: string) => q("SELECT position, interviewer_role_id AS role, state, booked_at AS booked FROM application_interviews WHERE application_ref = ? AND is_final = 0 ORDER BY position", [ref]);
      // Not yet booked: the operations conversation is skipped and the data role's opens, its holder told.
      const id = await confirmed("edit-route@example.test");
      expect((await ivs(id)).map((r: any) => [r.role, r.state])).toEqual([[roleA, "open"]]);
      const mails = state.sent.length;
      const notices = state.notices.length;
      expect((await edit(id, { roles: [{ roleId: roleA, note: "I run the week." }] })).status).toBe(200);
      expect((await ivs(id)).map((r: any) => [r.position, r.role, r.state])).toEqual([[1, roleA, "skipped"], [2, roleB, "open"]]);
      const heard = state.notices.slice(notices);
      expect(heard.some((n) => n.userId === IB.id && n.type === "application_interview_turn" && n.dedupeKey === `app:${id}:iv:2:${IB.id}`)).toBe(true);
      expect(heard.some((n) => n.userId === IA.id && n.type === "application_roles_changed" && /now applies for Operations Role/.test(n.title))).toBe(true);
      // In the app only: no letter to the applicant, none to a holder.
      expect(state.sent.length).toBe(mails);
      const step = (await q("SELECT detail_json AS d FROM application_steps WHERE application_ref = ? AND kind = 'roles_changed'", [id]))[0];
      expect(JSON.parse(step.d)).toMatchObject({ from: [gate], to: [roleA] });

      // Booked: the conversation stays on the record as it is, and the new path's waits behind it.
      const booked = await confirmed("edit-route-booked@example.test");
      await q("UPDATE application_interviews SET booked_at = NOW(3) WHERE application_ref = ? AND position = 1", [booked]);
      expect((await edit(booked, { roles: [{ roleId: roleA, note: "I run the week." }] })).status).toBe(200);
      expect((await ivs(booked)).map((r: any) => [r.position, r.role, r.state])).toEqual([[1, roleA, "open"], [2, roleB, "waiting"]]);

      // Asked at confirm (a role with no conversations first): the data role's circle is asked; moving to the
      // operations role closes its open asks, tells those holders, and asks the core circle.
      const asked = await confirmed("edit-route-asked@example.test", roleB);
      const asksOf = async (ref: string) => (await q("SELECT user_id AS u, circle_id AS c FROM role_proposal_asks WHERE proposal_id = ? ORDER BY user_id", [ref])).map((r: any) => [r.u, r.c]);
      expect((await asksOf(asked)).map(([, c]: any) => c)).toEqual(expect.arrayContaining(["c-ae-people"]));
      const before = state.notices.length;
      expect((await edit(asked, { roles: [{ roleId: roleA, note: "I run the week." }] })).status).toBe(200);
      expect(await asksOf(asked)).toEqual([[IA.id, "c-ae"]]);
      const told = state.notices.slice(before);
      expect(told.some((n) => n.userId === IA.id && n.type === "open_role_proposal_consent_ask")).toBe(true);
      expect(told.some((n) => n.userId === IB.id && n.type === "application_roles_changed" && /no longer applies for Data Role/.test(n.title))).toBe(true);
    } finally {
      await q("UPDATE org_roles SET conversations = NULL WHERE id = ?", [roleA]);
    }
  });

  it("an edit meets the same checks as a new application, and the freeze at the anchor circle (ruling 7)", async () => {
    const id = await confirmed("edit-checks@example.test");
    const empty = await edit(id, { why: "" });
    expect([empty.status, empty.body.field]).toEqual([400, "why"]);
    const badLink = await edit(id, { links: [{ label: "x", url: "http://not-https.example.test" }] });
    expect([badLink.status, badLink.body.field]).toEqual([400, "links"]);
    expect((await bodyOf(id)).body.edits).toBeUndefined();
    // Sent to the anchor circle: fixed, as refining is (fixture SQL stands for the whole road there, tested in applicantFlow).
    await q("INSERT INTO application_steps (application_ref, kind, detail_json) VALUES (?, 'to_circle', '{}')", [id]);
    const frozen = await edit(id, { why: "After the send." });
    expect([frozen.status, frozen.body.error, frozen.body.message]).toEqual([409, "closed", EDIT_REFUSALS.closed]);
    // CONTROL: the same edit on an application still waiting is saved.
    const open = await confirmed("edit-checks-open@example.test");
    expect((await edit(open, { why: "Before any send." })).status).toBe(200);
  });

  it("who may edit: the link, a verified visit at the same address, the applicant's own account; nobody else", async () => {
    const id = await confirmed("edit-who@example.test");
    expect((await call("POST", `/api/application-status/${id}/edit?token=nope`, { why: "x" })).status).toBe(404);
    expect((await call("POST", `/api/application-status/${id}/edit`, { why: "No proof." })).status).toBe(404);
    expect((await call("POST", `/api/application-status/${id}/edit`, { why: "Another visit." }, null, emailKeyOf("someone@example.test"))).status).toBe(404);
    const visit = await call("POST", `/api/application-status/${id}/edit`, { why: "From my visit." }, null, emailKeyOf("edit-who@example.test"));
    expect(visit.status, visit.text).toBe(200);
    // A member who is not the applicant reads the same 404 as a stranger; the applicant's own account edits.
    expect((await call("POST", `/api/governance/applications/${id}/edit`, { why: "Not mine." }, OUTSIDER.id)).status).toBe(404);
    expect((await call("POST", `/api/governance/applications/${id}/edit`, { why: "Signed out." })).status).toBe(401);
    await usersRepo(pool).add({ id: "u-ae-applicant", name: "Rowan Field", email: "edit-who@example.test", passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    const mine = await call("POST", `/api/governance/applications/${id}/edit`, { why: "From my account." }, "u-ae-applicant");
    expect(mine.status, mine.text).toBe(200);
    expect((await bodyOf(id)).body.why).toBe("From my account.");
  });

  it("the applicant reads back their own answers to change them: by the same proofs, never what the village keeps", async () => {
    const id = await confirmed("own-answers@example.test");
    const link = `/api/application-status/${id}/answers?token=${encodeURIComponent(signLink("application_status", { ref: id }, 1))}`;
    // What the village keeps on the application is never part of the answers: the decider's note, the counter-offer.
    await q("UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.note', 'TEST a note for the applicant') WHERE id = ?", [id]);
    const first = await call("GET", link);
    expect(first.status, first.text).toBe(200);
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(first.body).toMatchObject({ open: true, name: "Rowan Field", email: "own-answers@example.test", termsFixed: false, files: [], voice: null, edits: [] });
    expect(first.body.answers).toMatchObject({ why: "I want to hold the money well.", aim: "A clear budget.", roles: [{ roleId: gate }], checkConsent: false });
    expect(first.body.answers.note).toBeUndefined();
    expect(first.body.answers.counterOffer).toBeUndefined();
    // Their own record comes back with their answers.
    expect((await call("POST", `/api/application-status/${id}/edit?token=${encodeURIComponent(signLink("application_status", { ref: id }, 1))}`, { why: "TEST better words." })).status).toBe(200);
    const after = await call("GET", link);
    expect(after.body.edits.map((e: any) => e.keys)).toEqual([["why"]]);
    expect(after.body.edits[0].before.why).toBe("I want to hold the money well.");
    // Who may read: the link, a verified visit at the same address, the applicant's own account; nobody else.
    expect((await call("GET", `/api/application-status/${id}/answers?token=nope`)).status).toBe(404);
    expect((await call("GET", `/api/application-status/${id}/answers`)).status).toBe(404);
    expect((await call("GET", `/api/application-status/${id}/answers`, undefined, null, emailKeyOf("someone@example.test"))).status).toBe(404);
    expect((await call("GET", `/api/application-status/${id}/answers`, undefined, null, emailKeyOf("own-answers@example.test"))).status).toBe(200);
    expect((await call("GET", `/api/governance/applications/${id}/answers`, undefined, OUTSIDER.id)).status).toBe(404);
    expect((await call("GET", `/api/governance/applications/${id}/answers`)).status).toBe(401);
    await usersRepo(pool).add({ id: "u-ae-own-answers", name: "Rowan Field", email: "own-answers@example.test", passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    expect((await call("GET", `/api/governance/applications/${id}/answers`, undefined, "u-ae-own-answers")).status).toBe(200);
    // A counter-offer on the table: the terms are fixed, said to the form. Sent to the anchor circle: closed.
    await q("UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.counterOffer', JSON_EXTRACT(?, '$')) WHERE id = ?", [JSON.stringify({ revisions: [{ at: "2026-12-01T00:00:00Z", byId: FOUNDER.id, by: "Fern", changes: [{ key: "rhythm", from: "weekly", to: "monthly" }] }], replies: {} }), id]);
    expect((await call("GET", link)).body.termsFixed).toBe(true);
    await q("INSERT INTO application_steps (application_ref, kind, detail_json) VALUES (?, 'to_circle', '{}')", [id]);
    expect((await call("GET", link)).body.open).toBe(false);
  });

  it("the applicant follows every offer and counter-offer: who, when, what waits on whom; by the same proofs, never a name", async () => {
    const id = await confirmed("own-offers@example.test");
    const token = encodeURIComponent(signLink("application_status", { ref: id }, 1));
    const link = `/api/application-status/${id}/offers?token=${token}`;
    // Before any counter-offer: their own proposal, waiting on nobody's reply.
    const first = await call("GET", link);
    expect(first.status, first.text).toBe(200);
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(first.body.trail).toMatchObject({ countered: false, agreed: false, open: true, onYou: [], onUs: [] });
    expect(first.body.trail.items.map((i: any) => [i.who, i.kind])).toEqual([["you", "proposed"]]);
    expect(first.body.trail.items[0].lines).toContainEqual({ label: "Price for Lead Steward", to: "The suggested price" });
    // We offer twice, after it was sent: two settings, then the role's price. The trail names no person.
    const at1 = new Date(Date.now() + 1000).toISOString();
    const at2 = new Date(Date.now() + 2000).toISOString();
    const co = {
      revisions: [{ at: at1, byId: FOUNDER.id, by: FOUNDER.name, changes: [{ key: "rhythm", from: "weekly", to: "monthly" }, { key: "ending", from: null, to: "TEST a gentle ending" }] }],
      replies: {},
      roles: { revisions: [{ n: 1, at: at2, byId: FOUNDER.id, by: FOUNDER.name, changes: [{ roleId: gate, key: "price", from: null, to: "5000" }] }], replies: {} },
    };
    await q("UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.counterOffer', JSON_EXTRACT(?, '$')) WHERE id = ?", [JSON.stringify(co), id]);
    const offered = await call("GET", link);
    expect(offered.body.trail.items.map((i: any) => [i.who, i.kind, i.at])).toEqual([
      ["us", "offered", at2],
      ["us", "offered", at1],
      ["you", "proposed", expect.any(String)],
    ]);
    expect(offered.body.trail.items[0].lines).toEqual([{ label: "Price for Lead Steward", from: null, to: "5000" }]);
    expect(offered.body.trail.items[1].lines).toEqual([{ label: "Rhythm", from: "weekly", to: "monthly" }, { label: "Ending", from: null, to: "TEST a gentle ending" }]);
    expect(offered.body.trail).toMatchObject({ countered: true, agreed: false, onUs: [] });
    expect(offered.body.trail.onYou).toEqual(expect.arrayContaining(["Rhythm", "Ending", "Price for Lead Steward"]));
    expect(offered.text).not.toContain(FOUNDER.name);
    expect(offered.text).not.toContain(FOUNDER.id);
    // They answer: one accepted, one to talk about. Their reply is on the trail, and the talk waits on us.
    await new Promise((r) => setTimeout(r, 2100));
    const replied = await call("POST", `/api/application-status/${id}/terms?token=${token}`, { replies: { rhythm: { choice: "talk", note: "TEST fortnightly?" }, ending: { choice: "accept", note: "" } } });
    expect(replied.status, replied.text).toBe(200);
    const after = await call("GET", link);
    expect(after.body.trail.items[0]).toMatchObject({ who: "you", kind: "answered", lines: [{ label: "Rhythm", choice: "talk", note: "TEST fortnightly?" }, { label: "Ending", choice: "accept", note: "" }] });
    expect(after.body.trail.onUs).toEqual(["Rhythm"]);
    expect(after.body.trail.onYou).toEqual(["Price for Lead Steward"]);
    // Who may read: the link, a verified visit at the same address, the applicant's own account; nobody else.
    expect((await call("GET", `/api/application-status/${id}/offers?token=nope`)).status).toBe(404);
    expect((await call("GET", `/api/application-status/${id}/offers`)).status).toBe(404);
    expect((await call("GET", `/api/application-status/${id}/offers`, undefined, null, emailKeyOf("someone@example.test"))).status).toBe(404);
    expect((await call("GET", `/api/application-status/${id}/offers`, undefined, null, emailKeyOf("own-offers@example.test"))).status).toBe(200);
    expect((await call("GET", `/api/governance/applications/${id}/offers`, undefined, OUTSIDER.id)).status).toBe(404);
    expect((await call("GET", `/api/governance/applications/${id}/offers`, undefined, FOUNDER.id)).status).toBe(404);
    expect((await call("GET", `/api/governance/applications/${id}/offers`)).status).toBe(401);
    await usersRepo(pool).add({ id: "u-ae-own-offers", name: "Rowan Field", email: "own-offers@example.test", passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    expect((await call("GET", `/api/governance/applications/${id}/offers`, undefined, "u-ae-own-offers")).status).toBe(200);
  });

  it("a long application's edit comes as the multipart post's one field, as the form sends one past the JSON limit", async () => {
    const id = await confirmed("edit-long@example.test");
    const url = `${base}/api/application-status/${id}/edit?token=${encodeURIComponent(signLink("application_status", { ref: id }, 1))}`;
    const one = new FormData();
    one.append("proposal", JSON.stringify({ why: "TEST long words, sent as one field." }));
    const sent = await fetch(url, { method: "POST", body: one }); // module-review-ok: a test calling its own local server, never an outside host
    expect(sent.status, await sent.clone().text()).toBe(200);
    expect((await bodyOf(id)).body.why).toBe("TEST long words, sent as one field.");
    const bad = new FormData();
    bad.append("proposal", "not json");
    expect((await fetch(url, { method: "POST", body: bad })).status).toBe(400); // module-review-ok: a test calling its own local server, never an outside host
  });

  it("files are kept, added and taken off, and a taken file is deleted from disk", async () => {
    const id = await confirmed("edit-files@example.test");
    const first = await sendPart(PDF, "cv.pdf");
    expect((await edit(id, { parts: { files: [first] } })).status).toBe(200);
    const one = (await bodyOf(id)).body.files;
    expect(one.map((f: any) => f.name)).toEqual(["cv.pdf"]);
    const onDisk = path.join(fileDir, id, `${one[0].id}.${one[0].kind}`);
    expect(fs.existsSync(onDisk)).toBe(true);
    // Another added, the first kept by id.
    const second = await sendPart(PDF, "portfolio.pdf");
    expect((await edit(id, { keepFiles: [one[0].id], parts: { files: [second] } })).status).toBe(200);
    expect((await bodyOf(id)).body.files.map((f: any) => f.name)).toEqual(["cv.pdf", "portfolio.pdf"]);
    // The first taken off: gone from the application and from disk; the record keeps its name, never its bytes.
    const two = (await bodyOf(id)).body.files;
    expect((await edit(id, { keepFiles: [two[1].id] })).status).toBe(200);
    const now = await bodyOf(id);
    expect(now.body.files.map((f: any) => f.name)).toEqual(["portfolio.pdf"]);
    expect(fs.existsSync(onDisk)).toBe(false);
    expect(now.body.edits.at(-1).before.files).toEqual([{ name: "cv.pdf" }, { name: "portfolio.pdf" }]);
    // CONTROL: an edit that is refused leaves the file it brought nowhere on disk.
    const third = await sendPart(PDF, "refused.pdf");
    const before = fs.readdirSync(path.join(fileDir, id)).sort();
    expect((await edit(id, { why: "", parts: { files: [third] } })).status).toBe(400);
    expect(fs.readdirSync(path.join(fileDir, id)).sort()).toEqual(before);
  });

  it("the team reads what changed since they last read it, once; an outsider reads nothing", async () => {
    const id = await confirmed("edit-team@example.test");
    const read = async (who: string) => (await call("GET", `/api/governance/applications/${id}/walkthrough`, undefined, who)).body.walkthrough;
    // The first read marks nothing: everything is new to them.
    expect((await read(FOUNDER.id)).changedSinceRead).toEqual([]);
    await new Promise((r) => setTimeout(r, 20));
    expect((await edit(id, { selfKnowledge: "Reflector." })).status).toBe(200);
    expect((await edit(id, { aim: "A budget in one page." })).status).toBe(200);
    const second = await read(FOUNDER.id);
    expect(second.changedSinceRead).toEqual(["aim", "selfKnowledge"]);
    expect(second.proposalEdits.map((e: any) => e.keys)).toEqual([["selfKnowledge"], ["aim"]]);
    // Read now: nothing new on the next visit.
    expect((await read(FOUNDER.id)).changedSinceRead).toEqual([]);
    expect((await call("GET", `/api/governance/applications/${id}/walkthrough`, undefined, OUTSIDER.id)).status).toBe(404);
  });

  it("erasing the application erases the record of its edits", async () => {
    const id = await confirmed("edit-erase@example.test");
    expect((await edit(id, { selfKnowledge: "Manifestor." })).status).toBe(200);
    expect((await bodyOf(id)).body.edits).toHaveLength(1);
    expect((await call("POST", `/api/application-status/${id}/erase${link(id)}`)).status).toBe(200);
    const gone = await bodyOf(id);
    expect([gone.body.edits, gone.body.selfKnowledge]).toEqual([undefined, undefined]);
  });
});
