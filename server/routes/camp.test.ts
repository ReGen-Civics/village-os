/**
 * THE CAMP'S ROUTES, every door, against a real scratch schema.
 *
 * What is proved here, each by name:
 *   - a stranger reads nothing past the door, and the door answers an invited address and any other alike
 *   - a private link and an emailed code let a guest in; a replaced link, a spent code and a withdrawn yes do not
 *   - the guest's view carries exactly the keys it is meant to, and no address, vote, decision, role or note
 *   - the desk plans and only a host decides, reads private answers, makes links and sends
 *   - the words and the week change from what stands there, whole or not at all, and never over a guest's own
 *   - an answer given by email fills only an empty one, names whoever is left out and never why, and a guest's own wins
 *   - an offer is placed, merged and taken down with its interest following it
 *   - a new link puts every older device out
 *   - the open link: a host alone opens and reads it, nothing is written before a code is proved, a code is bound to the
 *     link, the address and the name, everybody gets one answer, a no stays a no, and sixty may come by it
 *   - erasure takes a person's row and leaves what they gave the camp with no name on it
 *
 * Every person here is invented, and no email leaves: the mail door is a list.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { exportCampPerson, forgetCampPerson, readPass, signPass, sweepCamp } from "../lib/camp";
import { signLink } from "../lib/comms/links";
import { loadModuleSettings } from "../lib/modules";
import * as repo from "../repos/camp";
import { register } from "./camp";

type Handler = (req: any, res: any) => Promise<unknown> | unknown;
const handlers = new Map<string, Handler>();
const on = (m: string) => (p: string, ...h: Handler[]) => handlers.set(`${m} ${p}`, h[h.length - 1]);

interface Who { id: string; name: string; email: string; emailVerifiedAt: string | null; caps: string[] }
const HOST: Who = { id: "u-host", name: "Nia Host", email: "nia@example.test", emailVerifiedAt: "2026-01-01", caps: ["camp.host"] };
const PLANNER: Who = { id: "u-plan", name: "Pat Planner", email: "pat@example.test", emailVerifiedAt: "2026-01-01", caps: ["camp.desk"] };
const MEMBER: Who = { id: "u-mem", name: "Mo Member", email: "mo@example.test", emailVerifiedAt: "2026-01-01", caps: [] };
const UNPROVED: Who = { id: "u-un", name: "Uma", email: "gale@example.test", emailVerifiedAt: null, caps: [] };
const ALL = [HOST, PLANNER, MEMBER, UNPROVED];

const mail: { to: string[]; subject: string; html: string; text?: string; replyTo?: string }[] = [];
let mailReady = true;
/** The entrance's dials, as the village set them. */
const film: Record<string, string> = {};
/** Why the mail door sends nothing: the provider refused, or never answered. */
let mailFails: "" | "rejected" | "failed" = "";
let mailSlow = 0;
let pool: mysql.Pool;
let testDb: TestDb | undefined;
const limited = new Set<string>();
/** Budgets are counted for real only in the case about them. */
let counting = false;
const hits = new Map<string, number>();

interface Answer { status: number; body: any; cookies: string[]; headers: Record<string, unknown> }
async function call(route: string, o: { as?: Who | null; jar?: Record<string, string>; body?: unknown; params?: Record<string, string>; query?: Record<string, string>; /** The call comes through the connector, from somebody's agent. */ agent?: boolean } = {}): Promise<Answer> {
  const h = handlers.get(route);
  if (!h) throw new Error(`no route ${route}`);
  const out: Answer = { status: 200, body: undefined, cookies: [], headers: {} };
  const res: any = {
    status(c: number) { out.status = c; return res; },
    json(b: unknown) { out.body = JSON.parse(JSON.stringify(b)); return res; },
    send(b: unknown) { out.body = b; return res; },
    setHeader(k: string, v: string | string[]) { out.headers[k.toLowerCase()] = v; if (k.toLowerCase() === "set-cookie") out.cookies = Array.isArray(v) ? v : [v]; },
  };
  const req: any = { body: o.body ?? {}, params: o.params ?? {}, query: o.query ?? {}, headers: { cookie: Object.entries(o.jar ?? {}).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; "), ...(o.agent ? { "x-village-connector": "1" } : {}) }, who: o.as ?? null, ip: "10.0.0.1" };
  await h(req, res);
  if (o.jar) for (const c of out.cookies) { const [pair] = c.split(";"); const i = pair.indexOf("="); const v = decodeURIComponent(pair.slice(i + 1)); if (v) o.jar[pair.slice(0, i)] = v; else delete o.jar[pair.slice(0, i)]; }
  return out;
}

/** A camp a month from now, whatever today is, so no case here goes red on a date. */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const DAYS = [30, 31, 32, 33, 34].map(inDays);
const host = (route: string, body?: unknown, params?: Record<string, string>) => call(route, { as: HOST, body, params });
const add = async (p: Record<string, unknown>): Promise<string> => (await host("POST /api/camp/desk/people", p)).body.id;
/** A choir of so many, coming with no days named: enough people for the page to say who is coming, and no count of a day moves. */
const choir = async (seats: number): Promise<string> => { const id = await add({ name: "The Choir", decision: "invite", seats }); await host("PATCH /api/camp/desk/people/:id", { reply: "coming" }, { id }); return id; };
const keyFor = async (id: string, fresh = false): Promise<string> => new URLSearchParams(new URL((await host("POST /api/camp/desk/people/:id/link", { fresh }, { id })).body.link).hash.slice(1)).get("k")!;
const enter = async (id: string): Promise<Record<string, string>> => { const jar = {}; expect((await call("POST /api/camp/enter", { jar, body: { key: await keyFor(id) } })).status).toBe(200); return jar; };

const DB = testDbConfigured();

describe.skipIf(!DB)("the camp's routes", () => {
  let gale = "";
  let finn = "";
  let maybe = "";
  let openBlock = "";

  beforeAll(async () => {
    testDb = await provisionTestDb();
    pool = testPool(testDb, { connectionLimit: 4 });
    await loadModuleSettings(pool);
    register({ get: on("GET"), post: on("POST"), put: on("PUT"), patch: on("PATCH"), delete: on("DELETE"), use: () => undefined } as any, {
      authedUser: async (req: any) => req.who,
      getPool: () => pool,
      mayAct: async (req: any, cap: string) => ({ ok: !!req.who?.caps.includes(cap) }) as any,
      guardCapability: async (req: any, res: any, cap: string, refusal?: { status: number; body: unknown }) => { if (req.who?.caps.includes(cap)) return true; res.status(refusal?.status ?? 401).json(refusal?.body ?? { error: "auth_required" }); return false; },
      stopped: async (key: string) => key === "stopped@example.test",
      overLimit: async (bucket: string, max: number) => {
        if (limited.has(bucket.split(":")[0])) return true;
        if (!counting) return false;
        hits.set(bucket, (hits.get(bucket) ?? 0) + 1);
        return hits.get(bucket)! > max;
      },
      clientIp: () => "10.0.0.1",
      members: { byId: async (id: string) => ALL.find((u) => u.id === id) ?? null } as any,
      secret: "camp-test",
      secureOf: () => true,
      timezone: () => "America/Costa_Rica",
      projectName: () => "Test Village",
      origin: () => "https://village.example.test",
      escapeHtml: (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
      mailReady: () => mailReady,
      stringVar: (k: string) => film[k] ?? "",
      sendEmail: async (o: any) => { if (mailSlow) await new Promise((r) => setTimeout(r, mailSlow)); if (mailFails) return { sent: false, reason: mailFails }; mail.push(o); return { sent: true }; },
    } as any);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await testDb?.drop();
  });

  it("has nothing to show before a host starts it, and only a host starts it", async () => {
    expect((await call("GET /api/camp/door")).body).toMatchObject({ camp: false, inside: false });
    expect((await call("GET /api/camp/desk", { as: HOST })).body).toMatchObject({ code: "camp.noCamp", host: true });
    const start = { title: "Test Camp", startsOn: DAYS[0], endsOn: DAYS[4], words: { doorLine: "For invited guests.", purpose: "To meet." }, desk: { subject: "Come along", message: "Hi {name},\n\nCome: {link}\n\nBring <boots> & water." } };
    expect((await call("POST /api/camp/desk/start", { as: PLANNER, body: start })).status).toBe(403);
    expect((await host("POST /api/camp/desk/start", { ...start, endsOn: inDays(60) })).status).toBe(400);
    expect((await host("POST /api/camp/desk/start", start)).status).toBe(200);
    expect((await call("GET /api/camp/door")).body).toMatchObject({ camp: true, title: "Test Camp", line: "For invited guests.", inside: false, desk: false });
  });

  it("shows the entrance's own film at its door, and none when the village has set none", async () => {
    const shown = async () => (await call("GET /api/camp/door")).body.film;
    expect(await shown()).toBeNull();
    Object.assign(film, { "entrance.background_video": "https://village.example/land.mp4", "entrance.background_video_mobile": "javascript:alert(1)", "entrance.background_poster": "/land.jpg" });
    expect(await shown()).toEqual({ video: "https://village.example/land.mp4", mobile: "", poster: "/land.jpg" });
    // A stranger's door holds these and nothing else.
    expect(Object.keys((await call("GET /api/camp/door")).body).sort()).toEqual(["camp", "desk", "film", "inside", "line", "mail", "title"]);
    for (const k of Object.keys(film)) delete film[k];
  });

  it("takes a prepared camp as a file as well as pasted words", async () => {
    const file = { words: { place: "The far meadow" }, people: [{ name: "Fila Brook", email: "fila@example.test", decision: "invite" }] };
    const r = await call("POST /api/camp/desk/import", { as: HOST, body: { file } });
    expect(r.body).toMatchObject({ added: 1 });
    const again = await call("POST /api/camp/desk/import", { as: HOST, body: { list: JSON.stringify(file) } });
    expect(again.body).toMatchObject({ added: 0, filled: 0 });
    const one = (await call("GET /api/camp/desk", { as: HOST })).body.people.find((p: any) => p.name === "Fila Brook");
    expect(one).toMatchObject({ decision: "invite" });
    await call("DELETE /api/camp/desk/people/:id", { as: HOST, params: { id: one.id } });
  });

  it("lets the desk plan and only a host decide", async () => {
    gale = await add({ name: "Gale Winds", email: "Gale@Example.test", decision: "invite", role: "SECRET ROLE", note: "SECRET NOTE" });
    finn = await add({ name: "Finn Moss", email: "finn@example.test", decision: "invite", seats: 2 });
    const r = await call("POST /api/camp/desk/people", { as: PLANNER, body: { name: "May Be", note: "met in June" } });
    maybe = r.body.id;
    expect(r.status).toBe(200);
    expect((await call("PATCH /api/camp/desk/people/:id", { as: PLANNER, params: { id: maybe }, body: { decision: "invite" } })).status).toBe(403);
    expect((await call("PATCH /api/camp/desk/people/:id", { as: PLANNER, params: { id: maybe }, body: { email: "x@example.test" } })).status).toBe(403);
    expect((await call("PUT /api/camp/desk/people/:id/vote", { as: PLANNER, params: { id: maybe }, body: { vote: "up" } })).status).toBe(200);
    expect((await call("PUT /api/camp/desk/people/:id/vote", { as: HOST, params: { id: maybe }, body: { vote: "down" } })).status).toBe(200);
    for (const route of ["GET /api/camp/desk/private", "POST /api/camp/desk/people/:id/link", "POST /api/camp/desk/people/:id/send", "DELETE /api/camp/desk/people/:id", "PUT /api/camp/desk/settings", "POST /api/camp/desk/blocks", "POST /api/camp/desk/import"]) {
      expect((await call(route, { as: PLANNER, params: { id: maybe } })).status, route).toBe(403);
    }
    const desk = (await call("GET /api/camp/desk", { as: PLANNER })).body;
    expect(desk.votes[maybe]).toEqual({ "u-plan": "up", "u-host": "down" });
    expect(desk.names).toMatchObject({ "u-plan": "Pat", "u-host": "Nia" });
    expect(desk.people.find((p: any) => p.id === gale)).toMatchObject({ decision: "invite", decidedBy: "u-host", hasEmail: true });
    // The desk knows an address is there, never what it is.
    expect(JSON.stringify(desk)).not.toContain("example.test");
  });

  it("refuses a stranger and a member who was not invited at every read and write", async () => {
    for (const as of [null, MEMBER]) {
      for (const [route, h] of Array.from(handlers)) {
        if (["GET /api/camp/door", "POST /api/camp/enter", "POST /api/camp/code", "POST /api/camp/code/check", "POST /api/camp/leave"].includes(route)) continue;
        expect(h).toBeTruthy();
        expect((await call(route, { as, params: { id: gale, day: DAYS[0] } })).status, `${route} as ${as?.name ?? "nobody"}`).toBe(as && route.includes("/desk") ? 403 : 401);
      }
    }
  });

  it("answers an invited address and any other in the same words, and writes to the guest alone", async () => {
    mail.length = 0;
    const known = await call("POST /api/camp/code", { jar: {}, body: { email: " GALE@example.test " } });
    const other = await call("POST /api/camp/code", { jar: {}, body: { email: "nobody@example.test" } });
    const undecided = await call("POST /api/camp/code", { jar: {}, body: { email: "may@example.test" } });
    expect(known.body).toEqual(other.body);
    expect(known.body).toEqual(undecided.body);
    expect(known.cookies.map((c) => c.replace(/=[^;]+/, "="))).toEqual(other.cookies.map((c) => c.replace(/=[^;]+/, "=")));
    expect(mail.map((m) => m.to)).toEqual([["gale@example.test"]]);
    expect(mail[0].text).toMatch(/Your code is \d{6}/);
    expect((await call("POST /api/camp/code", { body: { email: "not an address" } })).status).toBe(400);
    mail.length = 0;
    await call("POST /api/camp/code", { jar: {}, body: { email: "gale@example.test", lang: "es-CR" } });
    expect(mail[0].text).toMatch(/Su código es \d{6}/);
  });

  it("opens with the emailed code once, on the browser that asked", async () => {
    mail.length = 0;
    const jar: Record<string, string> = {};
    await call("POST /api/camp/code", { jar, body: { email: "gale@example.test" } });
    const code = /Your code is (\d{6})/.exec(mail[0].text!)![1];
    expect((await call("POST /api/camp/code/check", { jar: {}, body: { code } })).status).toBe(401);
    expect((await call("POST /api/camp/code/check", { jar, body: { code: code === "000000" ? "000001" : "000000" } })).status).toBe(401);
    const spent = { ...jar };
    expect((await call("POST /api/camp/code/check", { jar, body: { code: `${code.slice(0, 3)} ${code.slice(3)}` } })).status).toBe(200);
    expect((await call("GET /api/camp/me", { jar })).body.me.name).toBe("Gale");
    expect((await call("POST /api/camp/code/check", { jar: spent, body: { code } })).status).toBe(401);
  });

  it("stops guessing after five tries, even with the right code", async () => {
    mail.length = 0;
    const jar: Record<string, string> = {};
    await call("POST /api/camp/code", { jar, body: { email: "finn@example.test" } });
    const code = /Your code is (\d{6})/.exec(mail[0].text!)![1];
    const wrong = code === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i++) expect((await call("POST /api/camp/code/check", { jar, body: { code: wrong } })).status).toBe(401);
    expect((await call("POST /api/camp/code/check", { jar, body: { code } })).status).toBe(401);
  });

  it("opens with a private link, and never with a forged, foreign or replaced one", async () => {
    const jar = await enter(gale);
    expect((await call("GET /api/camp/me", { jar })).status).toBe(200);
    const old = await keyFor(gale);
    expect((await call("POST /api/camp/enter", { body: { key: `${old.slice(0, -2)}xx` } })).status).toBe(401);
    expect((await call("POST /api/camp/enter", { body: { key: signLink("rsvp_next", { i: gale, v: 1 }, 1) } })).status).toBe(401);
    const fresh = await keyFor(gale, true);
    expect((await call("POST /api/camp/enter", { body: { key: old } })).status).toBe(401);
    expect((await call("GET /api/camp/me", { jar })).status, "a device let in under the old link is out").toBe(401);
    expect((await call("POST /api/camp/enter", { jar, body: { key: fresh } })).status).toBe(200);
    expect((await host("POST /api/camp/desk/people/:id/link", {}, { id: maybe })).status, "no yes, no link").toBe(409);
  });

  it("lets nobody in at an address a host has corrected: not by the link, the device or a code already sent", async () => {
    const id = await add({ name: "Tess Typo", email: "wrong@example.test", decision: "invite" });
    const key = await keyFor(id);
    const jar = await enter(id);
    const asked: Record<string, string> = {};
    mail.length = 0;
    await call("POST /api/camp/code", { jar: asked, body: { email: "wrong@example.test" } });
    const code = /Your code is (\d{6})/.exec(mail[0].text!)![1];
    await host("PATCH /api/camp/desk/people/:id", { name: "Tess Typo", email: "wrong@example.test" }, { id });
    expect((await call("GET /api/camp/me", { jar })).status, "the same address changes nothing").toBe(200);
    await host("PATCH /api/camp/desk/people/:id", { email: "right@example.test" }, { id });
    expect((await call("GET /api/camp/me", { jar })).status).toBe(401);
    expect((await call("POST /api/camp/enter", { body: { key } })).status).toBe(401);
    expect((await call("POST /api/camp/code/check", { jar: asked, body: { code } })).status).toBe(401);
    expect((await enter(id)).vos_camp).toBeTruthy();
    await host("DELETE /api/camp/desk/people/:id", {}, { id });
  });

  describe("a guest who came by their link adds their own address (the lead, 30 Dec 2026)", () => {
    const own = (jar: Record<string, string>, body: unknown, check = false) => call(`POST /api/camp/me/address${check ? "/check" : ""}`, { jar, body });
    const codeIn = (m = mail[mail.length - 1]) => /(?:Your code is|Su código es) (\d{6})/.exec(m.text!)![1];
    const other = (c: string) => (c === "000000" ? "000001" : "000000");
    const onDesk = async (id: string) => (await host("GET /api/camp/desk")).body.people.find((x: any) => x.id === id);
    const asksAtTheDoor = async (email: string) => { mail.length = 0; await call("POST /api/camp/code", { jar: {}, body: { email } }); return mail.length; };

    it("opens nothing until its owner has typed the code, then is theirs, and a host can undo it", async () => {
      const id = await add({ name: "Tara Own", decision: "invite" });
      const key = await keyFor(id);
      const jar = await enter(id);
      expect((await call("GET /api/camp/me", { jar })).body.me).toMatchObject({ name: "Tara", hasEmail: false });
      expect((await own(jar, { email: "not an address" })).status).toBe(400);

      mail.length = 0;
      expect((await own(jar, { email: "tara@example.test" })).status).toBe(200);
      expect(mail.map((m) => m.to)).toEqual([["tara@example.test"]]);
      expect(mail[0].subject).not.toMatch(/\d{6}/);
      expect(`${mail[0].text}${mail[0].html}`, "an address typed wrong must hand nobody the way in").not.toMatch(/https?:|#k=|Tara/);
      const code = codeIn();
      expect(await onDesk(id)).toMatchObject({ hasEmail: false, emailAddedAt: null });
      expect(await asksAtTheDoor("tara@example.test"), "not proved yet, so the door writes to nobody").toBe(0);

      // Another code, another address, another guest, the camp's own door: none of them takes it.
      expect((await own({ ...jar }, { email: "tara@example.test", code: other(code) }, true)).body).toMatchObject({ code: "camp.wrongCode" });
      expect((await own({ ...jar }, { email: "tara.typo@example.test", code }, true)).status).toBe(400);
      expect((await own({ ...jar, ...(await enter(finn)) }, { email: "tara@example.test", code }, true)).status).toBe(409);
      const second = await add({ name: "Ulla Other", decision: "invite" });
      expect((await own({ ...jar, ...(await enter(second)) }, { email: "tara@example.test", code }, true)).status).toBe(400);
      expect((await call("POST /api/camp/code/check", { jar: { ...jar }, body: { code } })).status).toBe(401);
      expect(await onDesk(id)).toMatchObject({ hasEmail: false });

      expect((await own(jar, { email: "tara@example.test", code }, true)).status).toBe(200);
      expect((await call("GET /api/camp/me", { jar })).body.me.hasEmail).toBe(true);
      expect((await call("POST /api/camp/enter", { body: { key } })).status, "their private link goes on working").toBe(200);
      expect(await asksAtTheDoor("tara@example.test"), "and now the address is a way in").toBe(1);
      const seen = await onDesk(id);
      expect(seen.hasEmail).toBe(true);
      expect(Date.now() - Date.parse(seen.emailAddedAt)).toBeLessThan(120_000);
      expect((await own(jar, { email: "somebody@example.test" })).body, "changing one stays the hosts'").toMatchObject({ code: "camp.hasAddress" });

      await host("PATCH /api/camp/desk/people/:id", { email: "" }, { id });
      expect(await onDesk(id)).toMatchObject({ hasEmail: false, emailAddedAt: null });
      expect((await call("GET /api/camp/me", { jar })).status, "whoever added it is let out").toBe(401);
      expect((await call("POST /api/camp/enter", { body: { key } })).status).toBe(401);
      expect(await asksAtTheDoor("tara@example.test")).toBe(0);
      for (const x of [id, second]) await host("DELETE /api/camp/desk/people/:id", {}, { id: x });
    });

    it("tells nobody whose address it is already, and leaves both rows as they were", async () => {
      const id = await add({ name: "Vera Own", decision: "invite" });
      const jar = await enter(id);
      mail.length = 0;
      const free = await own({ ...jar }, { email: "nobody.has@example.test" });
      const held = await own(jar, { email: "gale@example.test", lang: "es" });
      expect([held.status, held.body]).toEqual([free.status, free.body]);
      expect(mail.map((m) => m.to[0])).toEqual(["nobody.has@example.test", "gale@example.test"]);
      const r = await own(jar, { email: "gale@example.test", code: codeIn() }, true);
      expect(r).toMatchObject({ status: 409, body: { code: "camp.askHost" } });
      expect(JSON.stringify(r.body)).not.toMatch(/list|somebody|Gale/i);
      expect(await onDesk(id)).toMatchObject({ hasEmail: false });
      expect(await onDesk(gale)).toMatchObject({ hasEmail: true, emailAddedAt: null });
      await host("DELETE /api/camp/desk/people/:id", {}, { id });
    });

    it("puts out whoever had the old link when a host replaces it, the address they added too", async () => {
      const id = await add({ name: "Yara Own", decision: "invite" });
      const jar = await enter(id);
      const adds = async (j: Record<string, string>, email: string) => { mail.length = 0; await own(j, { email }); return (await own(j, { email, code: codeIn() }, true)).status; };
      expect(await adds(jar, "thief@example.test")).toBe(200);
      const late = { ...jar };
      const key = await keyFor(id, true);
      expect((await call("GET /api/camp/me", { jar })).status).toBe(401);
      expect(await asksAtTheDoor("thief@example.test"), "an address added through the old link opens nothing now").toBe(0);
      expect(await onDesk(id)).toMatchObject({ hasEmail: false, emailAddedAt: null });
      expect((await call("POST /api/camp/enter", { jar: late, body: { key } })).status).toBe(200);
      expect(await adds(late, "yara@example.test"), "and the guest adds their own").toBe(200);
      // The code pressed in the very moment a host replaces the link: whichever comes first, the old link leaves nothing.
      for (let i = 0; i < 12; i++) {
        await host("PATCH /api/camp/desk/people/:id", { email: "" }, { id });
        const thief = await enter(id);
        mail.length = 0;
        await own(thief, { email: `quick-${i}@example.test` });
        const code = codeIn();
        await Promise.all([own(thief, { email: `quick-${i}@example.test`, code }, true), keyFor(id, true)]);
        expect(await onDesk(id), `try ${i}`).toMatchObject({ hasEmail: false });
      }
      // An address a host wrote stays through a new link, as before.
      await host("PATCH /api/camp/desk/people/:id", { email: "yara.host@example.test" }, { id });
      expect(await onDesk(id)).toMatchObject({ hasEmail: true, emailAddedAt: null });
      await keyFor(id, true);
      expect(await onDesk(id)).toMatchObject({ hasEmail: true });
      await host("DELETE /api/camp/desk/people/:id", {}, { id });
    });

    it("leaves alone an address that asked for no email, and answers as for any other", async () => {
      const id = await add({ name: "Zed Own", decision: "invite" });
      const [a, b] = [await enter(id), await enter(id)];
      mail.length = 0;
      const free = await own(a, { email: "zed@example.test" });
      const stopped = await own(b, { email: "stopped@example.test" });
      expect([stopped.status, stopped.body, stopped.cookies.map((c) => c.replace(/=[^;]+/, "="))]).toEqual([free.status, free.body, free.cookies.map((c) => c.replace(/=[^;]+/, "="))]);
      expect(mail.map((m) => m.to[0])).toEqual(["zed@example.test"]);
      const long = `${"z".repeat(180)}@example.test`;
      expect((await own(a, { email: long })).body, "longer than the record of emails can hold whole").toMatchObject({ code: "camp.badAddress" });
      await host("DELETE /api/camp/desk/people/:id", {}, { id });
    });

    it("gives one address to one of two guests who add it in the same moment, and nothing to a link replaced meanwhile", async () => {
      const ids = await Promise.all(["Ana Twin", "Bea Twin"].map((name) => add({ name, decision: "invite" })));
      const jars = [await enter(ids[0]), await enter(ids[1])];
      for (let i = 0; i < 6; i++) {
        const email = `twins-${i}@example.test`;
        const codes: string[] = [];
        for (const j of jars) { await own(j, { email }); codes.push(codeIn()); }
        const done = await Promise.all(jars.map((j, n) => own(j, { email, code: codes[n] }, true)));
        expect(done.map((d) => d.status).sort(), email).toEqual([200, 409]);
        for (const id of ids) await repo.updatePerson(pool, (await repo.currentCamp(pool))!.id, id, { email: null, emailKey: null, emailAddedAt: false });
      }
      const row = (await repo.personById(pool, (await repo.currentCamp(pool))!.id, ids[0]))!;
      expect(await repo.addOwnAddress(pool, { ...row, passVersion: row.passVersion - 1 }, "late@example.test")).toBe(false);
      for (const id of ids) await host("DELETE /api/camp/desk/people/:id", {}, { id });
    });

    it("writes to strangers only so often: counted for the guest and for the address", async () => {
      const [a, b] = [await add({ name: "Wim Own", decision: "invite" }), await add({ name: "Xan Own", decision: "invite" })];
      const [ja, jb] = [await enter(a), await enter(b)];
      counting = true;
      hits.clear();
      mail.length = 0;
      for (let i = 0; i < 9; i++) await own(ja, { email: `stranger-${i}@example.test` });
      expect(mail).toHaveLength(6);
      hits.clear();
      mail.length = 0;
      for (const j of [ja, ja, jb, jb, jb]) await own(j, { email: "one.stranger@example.test" });
      expect(mail).toHaveLength(4);
      expect(Array.from(hits.keys()).join(), "no budget holds the address").not.toContain("stranger");
      counting = false;
      mailFails = "rejected";
      expect(await own(ja, { email: "wim@example.test" })).toMatchObject({ status: 502, cookies: [] });
      mailFails = "";
      mailReady = false;
      expect((await own(ja, { email: "wim@example.test" })).status).toBe(503);
      mailReady = true;
      for (const x of [a, b]) await host("DELETE /api/camp/desk/people/:id", {}, { id: x });
    });
  });

  describe("the open link (the lead, 31 Dec 2026)", () => {
    const LINK = "/api/camp/desk/open-link";
    const linkOf = async (as: Who = HOST): Promise<string | undefined> => (await call("GET /api/camp/desk", { as })).body.openLink;
    const secretIn = (link: string): string => new URLSearchParams(new URL(link).hash.slice(1)).get("join")!;
    const open = async (): Promise<string> => { expect((await host(`POST ${LINK}`)).status).toBe(200); return secretIn((await linkOf())!); };
    const close = async () => expect((await host(`DELETE ${LINK}`)).status).toBe(200);
    const asks = (key: string, email: string, name = "Ivo", jar: Record<string, string> = {}, more: object = {}) => call("POST /api/camp/join", { jar, body: { key, name, email, ...more } });
    const proves = (jar: Record<string, string>, code: string, email: string, name = "Ivo") => call("POST /api/camp/code/check", { jar, body: { code, email, name } });
    const codeIn = (m = mail[mail.length - 1]) => /(?:Your code is|Su código es) (\d{6})/.exec(m.text!)![1];
    const people = async () => (await call("GET /api/camp/desk", { as: HOST })).body.people as any[];
    const named = async (name: string) => (await people()).filter((p) => p.name === name);
    const gone = async (...names: string[]) => { for (const p of await people()) if (names.includes(p.name)) await host("DELETE /api/camp/desk/people/:id", {}, { id: p.id }); };
    /** Everybody's row as the database holds it, and the camp's number, to see that nothing moved. */
    const whole = async () => JSON.stringify([await repo.peopleOf(pool, (await repo.currentCamp(pool))!.id), (await repo.currentCamp(pool))!.rev]);
    /** The whole way in: the address, the code, the list. */
    const comes = async (key: string, email: string, name = "Ivo") => { mail.length = 0; const jar: Record<string, string> = {}; await asks(key, email, name, jar); return { jar, r: await proves(jar, codeIn(), email, name) }; };

    it("is off until a host opens it, a host alone opens, reads and closes it, and an old one stays dead", async () => {
      expect(await linkOf()).toBe("");
      expect((await asks("", "ivo@example.test")).body, "a closed link has no secret, and an empty one is not it").toMatchObject({ code: "camp.joinClosed" });
      const jar = await enter(gale);
      for (const route of [`POST ${LINK}`, `DELETE ${LINK}`]) {
        expect((await call(route, { as: PLANNER })).status, route).toBe(403);
        for (const o of [{ as: MEMBER }, { as: null }, { jar }]) expect([401, 403], route).toContain((await call(route, o)).status);
      }
      expect(await linkOf()).toBe("");
      const key = await open();
      expect(Buffer.from(key, "base64url").length).toBeGreaterThanOrEqual(16);
      expect(await linkOf()).toBe(`https://village.example.test/camp#join=${key}`);
      expect(await open(), "opened twice, or by two hosts at once, it is one link").toBe(key);
      await close();
      expect(await linkOf()).toBe("");
      expect((await asks(key, "ivo@example.test")).status).toBe(401);
      const next = await open();
      expect(next).not.toBe(key);
      for (const wrong of [key, next.slice(0, -1), `${next}x`, next.toUpperCase(), "", undefined, { join: next }]) expect((await asks(wrong as string, "ivo@example.test")).body, String(wrong)).toMatchObject({ code: "camp.joinClosed" });
      expect((await asks(next, "ivo@example.test")).status).toBe(200);
      await close();
    });

    it("is never in a planner's desk, a guest's page, the door, or the words an agent reads", async () => {
      const key = await open();
      const jar = await enter(gale);
      const reads: [string, Answer][] = [["the desk, for a planner", await call("GET /api/camp/desk", { as: PLANNER })]];
      for (const route of ["GET /api/camp/door", "GET /api/camp/me", "GET /api/camp/rev"]) reads.push([route, await call(route, { jar })]);
      for (const route of ["GET /api/camp/door", "GET /api/camp/me", "GET /api/camp/desk/words", "GET /api/camp/desk/private"]) reads.push([`${route}, for a host`, await call(route, { as: HOST })]);
      for (const [where, r] of reads) {
        expect(r.status, where).toBe(200);
        expect(JSON.stringify(r.body), where).not.toContain(key);
      }
      expect(Object.keys(reads[0][1].body)).not.toContain("openLink");
      // A host reads it in the one place it is for, and the words it is kept beside never hold it.
      const { openLink, ...rest } = (await call("GET /api/camp/desk", { as: HOST })).body;
      expect(openLink).toContain(key);
      expect(JSON.stringify(rest)).not.toContain(key);
      await close();
    });

    it("is set, changed and lost by no other save", async () => {
      const mine = "x".repeat(32);
      const saves: [string, () => Promise<unknown>][] = [
        ["the settings", () => host("PUT /api/camp/desk/settings", { desk: { join: mine, subject: "Come along" }, words: { join: mine }, join: mine, openLink: mine })],
        ["a camp file", () => host("POST /api/camp/desk/import", { file: { desk: { join: mine, stepReply: "" }, join: mine } })],
        ["the words", async () => { const now = (await host("GET /api/camp/desk/words")).body.texts.find((x: any) => x.where === "title").now; for (const [was, to] of [[now, "Renamed"], ["Renamed", now]]) await host("PATCH /api/camp/desk/words", { changes: [{ where: "title", was, now: to }] }); }],
        ["a host who leaves the village", async () => { await host("PUT /api/camp/desk/settings", { desk: { replyTo: "leaver@example.test" } }); await forgetCampPerson(pool, { emailKey: "leaver@example.test" }); }],
      ];
      for (const [what, save] of saves) { await save(); expect(await linkOf(), `${what}, while it is closed`).toBe(""); }
      const key = await open();
      for (const [what, save] of saves) { await save(); expect(secretIn((await linkOf())!), `${what}, while it is open`).toBe(key); }
      // A settings form that was reading the camp while a host closed the link: what it writes back opens nothing.
      const read = (await repo.currentCamp(pool))!;
      expect(read.join).toBe(key);
      await close();
      await repo.updateCamp(pool, read.id, { ...read, desk: { ...read.desk, join: key } as typeof read.desk });
      expect(await linkOf()).toBe("");
    });

    it("writes nothing about anybody before their code is typed back, then puts them on the list and lets them in", async () => {
      const key = await open();
      const before = await whole();
      const jar: Record<string, string> = {};
      mail.length = 0;
      expect((await asks(key, "", "Ivo")).body).toMatchObject({ code: "camp.badAddress" });
      expect((await asks(key, `${"z".repeat(180)}@example.test`)).body, "longer than the record of emails can hold whole").toMatchObject({ code: "camp.badAddress" });
      for (const none of ["  ", "\u200b", "\u202e\u2066", "\u2800 \u3164"]) expect((await asks(key, "ivo@example.test", none)).body, "a host has to be able to read it").toMatchObject({ code: "camp.noName" });
      const asked = await asks(key, " IVO@Example.test ", " Ivo \n \u202eReed ", jar);
      expect([asked.status, asked.body]).toEqual([200, { ok: true }]);
      expect(mail.map((m) => m.to)).toEqual([["ivo@example.test"]]);
      expect(mail[0].subject).not.toMatch(/\d{6}/);
      expect(`${mail[0].subject}${mail[0].text}${mail[0].html}`, "no way in and no words of the sender's: whoever has the link could write to anybody").not.toMatch(/https?:|#|Ivo|Reed/);
      expect(await whole(), "nobody is on the list yet, and no page moved").toBe(before);
      const [waiting] = (await pool.query("SELECT * FROM camp_codes WHERE id = ?", [jar.vos_camp_ask])) as any; // module-review-ok: reading back the scratch schema this suite provisioned
      expect(waiting).toHaveLength(1);
      expect(JSON.stringify(waiting), "the row that waits says nothing of who asked").not.toMatch(new RegExp(`ivo|reed|example\\.test|${codeIn()}|${key}`, "i"));
      expect((await call("GET /api/camp/me", { jar })).status).toBe(401);

      const r = await proves(jar, codeIn(), "ivo@example.test", "Ivo Reed");
      expect([r.status, r.body]).toEqual([200, { ok: true }]);
      expect((await call("GET /api/camp/me", { jar })).body).toMatchObject({ onList: true, host: false, desk: false, me: { name: "Ivo", hasEmail: true, rsvp: { reply: "", days: [] } } });
      const [row] = await named("Ivo Reed");
      expect(row).toMatchObject({ group: "suggested", decision: "invite", decidedBy: null, invited: true, invitedBy: "open-link", emailed: false, reply: "", hasEmail: true, emailAddedAt: null });
      expect(Date.now() - Date.parse(row.invitedAt)).toBeLessThan(120_000);
      expect((await host("GET /api/camp/desk/private")).body.people.find((p: any) => p.id === row.id).email).toBe("ivo@example.test");
      expect((await call("GET /api/camp/desk", { as: HOST })).body.names, "the link is nobody's name").not.toHaveProperty("open-link");
      expect((await proves({ ...jar, vos_camp_ask: asked.cookies[0].split(/[=;]/)[1] }, codeIn(), "ivo@example.test", "Ivo Reed")).status, "a code is used once").toBe(401);
      // The mark is not a tick anybody takes away, and the address stays through a new private link: they proved it on the way in.
      await host("PATCH /api/camp/desk/people/:id", { invited: false, note: "met by the river" }, { id: row.id });
      await keyFor(row.id, true);
      expect((await named("Ivo Reed"))[0]).toMatchObject({ invited: true, invitedBy: "open-link", note: "met by the river", hasEmail: true });
      expect((await call("GET /api/camp/me", { jar })).status, "and like any guest's, a replaced link lets their device out").toBe(401);
      await gone("Ivo Reed");
      await close();
    });

    it("takes a code only for the address and the name it was asked for, on the browser that asked, while that link is open", async () => {
      let key = await open();
      const fresh = async () => { mail.length = 0; const jar: Record<string, string> = {}; await asks(key, "ivo@example.test", "Ivo", jar); return { jar, code: codeIn() }; };
      const a = await fresh();
      expect((await proves({ ...a.jar }, a.code, "eve@example.test")).body, "another address").toMatchObject({ code: "camp.wrongCode" });
      expect((await proves({ ...a.jar }, a.code, "ivo@example.test", "Eve")).body, "another name").toMatchObject({ code: "camp.wrongCode" });
      expect((await proves({}, a.code, "ivo@example.test")).status, "another browser").toBe(401);
      expect((await call("POST /api/camp/code/check", { jar: { ...a.jar }, body: { code: a.code } })).status, "the code with nothing said").toBe(401);
      expect((await call("POST /api/camp/me/address/check", { jar: { ...a.jar, ...(await enter(await add({ name: "Lin Link", decision: "invite" }))) }, body: { code: a.code, email: "ivo@example.test" } })).status, "a guest adding an address").toBe(400);
      expect(await named("Ivo")).toEqual([]);
      const b = await fresh();
      for (let i = 0; i < 5; i++) expect((await proves({ ...b.jar }, b.code === "111111" ? "222222" : "111111", "ivo@example.test")).status).toBe(401);
      expect((await proves(b.jar, b.code, "ivo@example.test")).status, "five tries, then not even the right one").toBe(401);
      const c = await fresh();
      await close();
      expect((await proves({ ...c.jar }, c.code, "ivo@example.test")).body, "closed meanwhile, and nobody is told which").toMatchObject({ code: "camp.wrongCode" });
      key = await open();
      expect((await proves(c.jar, c.code, "ivo@example.test")).body, "and opened again as another link").toMatchObject({ code: "camp.wrongCode" });
      // The right code pressed while a host closes it: the press waits its turn, and reads the link again when it comes.
      const d = await fresh();
      let press: Promise<Answer> | undefined;
      await repo.alone(pool, "address", async () => { press = proves(d.jar, d.code, "ivo@example.test"); await new Promise((r) => setTimeout(r, 250)); await close(); });
      expect((await press!).body, "closed while it waited").toMatchObject({ code: "camp.joinClosed" });
      expect(await named("Ivo")).toEqual([]);
      await gone("Lin Link");
      await close();
    });

    it("answers everybody alike, lets somebody with the yes in as they are, and a no stays a no", async () => {
      const key = await open();
      const [nora, wade, undee] = [await add({ name: "Nora No", email: "nora@example.test", decision: "no" }), await add({ name: "Wade Later", email: "wade@example.test", decision: "wait" }), await add({ name: "Undee Cided", email: "undee@example.test" })];
      const before = await whole();
      const says = async (email: string) => { const jar: Record<string, string> = {}; const at = mail.length; const r = await asks(key, email, "Ivo", jar); return { jar, seen: [r.status, r.body, r.cookies.map((c) => c.replace(/=[^;]+/, "="))], sent: mail.slice(at) }; };
      mail.length = 0;
      const all = { stranger: await says("ivo@example.test"), yes: await says("gale@example.test"), no: await says("nora@example.test"), later: await says("wade@example.test"), undecided: await says("undee@example.test"), stopped: await says("stopped@example.test") };
      for (const [who, x] of Object.entries(all)) expect(x.seen, who).toEqual(all.stranger.seen);
      expect(all.stopped.sent, "nobody who asked for no email is written to").toEqual([]);
      // The answer goes before anything is looked up, so nothing is to be learnt from how long it takes.
      const h = handlers.get("POST /api/camp/join")!;
      for (const email of ["gale@example.test", "nora@example.test", "somebody@example.test"]) {
        mailSlow = 60;
        const at = mail.length;
        let sentWhenAnswered = -1;
        const res: any = { status: () => res, json: () => { sentWhenAnswered = mail.length - at; }, setHeader: () => undefined };
        await h({ body: { key, name: "Ivo", email }, params: {}, query: {}, headers: {}, who: null, ip: "10.0.0.1" }, res);
        mailSlow = 0;
        expect([sentWhenAnswered, mail.length - at], email).toEqual([0, 1]);
      }

      for (const [who, email] of [["no", "nora@example.test"], ["later", "wade@example.test"], ["undecided", "undee@example.test"]] as const) {
        const r = await proves(all[who].jar, codeIn(all[who].sent[0]), email);
        expect(r, who).toMatchObject({ status: 409, body: { code: "camp.askHost" } });
        expect(JSON.stringify(r.body), who).not.toMatch(/list|decid|Nora|Wade|Undee/i);
        expect(r.cookies, who).toEqual([]);
      }
      expect(await whole(), "and their rows are as they were").toBe(before);
      expect((await proves(all.yes.jar, codeIn(all.yes.sent[0]), "gale@example.test", "Somebody Else")).status).toBe(200);
      expect((await call("GET /api/camp/me", { jar: all.yes.jar })).body.me.name).toBe("Gale");
      expect((await repo.personById(pool, (await repo.currentCamp(pool))!.id, gale))!, "their name is the one the hosts wrote").toMatchObject({ name: "Gale Winds", invitedBy: null });
      for (const id of [nora, wade, undee]) await host("DELETE /api/camp/desk/people/:id", {}, { id });
      await close();
    });

    it("makes one person of two who prove one address at once, and holds the link to sixty", async () => {
      const key = await open();
      const both: { jar: Record<string, string>; code: string }[] = [];
      for (const name of ["Ivo", "Ivor"]) { mail.length = 0; const jar = {}; await asks(key, "ivo@example.test", name, jar); both.push({ jar, code: codeIn() }); }
      const done = await Promise.all(both.map((x, i) => proves(x.jar, x.code, "ivo@example.test", ["Ivo", "Ivor"][i])));
      expect(done.map((d) => d.status)).toEqual([200, 200]);
      expect((await people()).filter((p) => p.invitedBy === "open-link")).toHaveLength(1);

      const camp = (await repo.currentCamp(pool))!.id;
      for (let i = 0; i < 58; i++) await repo.insertPerson(pool, camp, `cp-crowd-${i}`, { name: `Crowd ${i}`, decision: "invite", invited: true, invitedBy: "open-link", invitedAt: true });
      const last: { jar: Record<string, string>; code: string; email: string }[] = [];
      for (const email of ["ann@example.test", "ben@example.test", "cat@example.test"]) { mail.length = 0; const jar = {}; await asks(key, email, "Late", jar); last.push({ jar, code: codeIn(), email }); }
      const ends = await Promise.all(last.map((x) => proves(x.jar, x.code, x.email, "Late")));
      expect(ends.map((r) => r.status).sort(), "fifty-nine are here, so one more comes in").toEqual([200, 409, 409]);
      expect(ends.find((r) => r.status === 409)!.body, "the words anybody hears who can't be added").toMatchObject({ code: "camp.askHost" });
      expect((await people()).filter((p) => p.invitedBy === "open-link")).toHaveLength(60);
      expect((await comes(key, "gale@example.test")).r.status, "somebody on the list is let in all the same").toBe(200);
      expect((await host("POST /api/camp/desk/people", { name: "By Hand", decision: "invite" })).status, "and a host adds whom they like").toBe(200);
      await gone("Ivo", "Ivor", "Late", "By Hand", ...Array.from({ length: 58 }, (_, i) => `Crowd ${i}`));
      await close();
    });

    it("lets somebody a host removed come again only as a new row the hosts see, and a no keeps them out", async () => {
      const key = await open();
      const first = await comes(key, "ivo@example.test");
      expect(first.r.status).toBe(200);
      const [row] = await named("Ivo");
      await host("DELETE /api/camp/desk/people/:id", {}, { id: row.id });
      expect((await call("GET /api/camp/me", { jar: first.jar })).status, "out at once, on every device").toBe(401);
      expect((await comes(key, "ivo@example.test")).r.status).toBe(200);
      const [again] = await named("Ivo");
      expect(again.id).not.toBe(row.id);
      expect(again).toMatchObject({ group: "suggested", invitedBy: "open-link" });
      const jar = await enter(again.id);
      await host("PATCH /api/camp/desk/people/:id", { decision: "no" }, { id: again.id });
      expect((await call("GET /api/camp/me", { jar })).status).toBe(401);
      expect((await comes(key, "ivo@example.test")).r.body).toMatchObject({ code: "camp.askHost" });
      expect(await named("Ivo")).toEqual([expect.objectContaining({ id: again.id, decision: "no", invitedBy: "open-link" })]);
      // The village forgets them whole, as it does any guest.
      expect(await forgetCampPerson(pool, { emailKey: "ivo@example.test" })).toBe(1);
      expect(await named("Ivo")).toEqual([]);
      await close();
    });

    it("never says by a wrong code who is on the list, with the link open, after the camp or once it is closed", async () => {
      const key = await open();
      const camp = (await repo.currentCamp(pool))!;
      const nora = await add({ name: "Nora No", email: "nora@example.test", decision: "no" });
      const jars: Record<string, Record<string, string>> = Object.fromEntries(["gale@example.test", "nora@example.test", "stranger@example.test", "stopped@example.test"].map((e) => [e, {}]));
      for (const [e, jar] of Object.entries(jars)) await asks(key, e, "X", jar);
      const says = async () => new Set(await Promise.all(Object.entries(jars).map(async ([e, jar]) => (await proves({ ...jar }, "123456", e, "X")).body.code)));
      expect(await says()).toEqual(new Set(["camp.wrongCode"]));
      await repo.updateCamp(pool, camp.id, { ...camp, startsOn: inDays(-9), endsOn: inDays(-5) });
      expect(await says(), "after the last day").toEqual(new Set(["camp.wrongCode"]));
      await repo.updateCamp(pool, camp.id, camp);
      await close();
      expect(await says(), "closed").toEqual(new Set(["camp.wrongCode"]));
      await host("DELETE /api/camp/desk/people/:id", {}, { id: nora });
    });

    it("counts what it sends by connection, by address and for the camp, and keeps nobody's address in a count", async () => {
      const key = await open();
      counting = true;
      const sentTo = async (n: number, email: (i: number) => string) => { hits.clear(); mail.length = 0; const r = []; for (let i = 0; i < n; i++) r.push((await asks(key, email(i))).status); return [mail.length, r.filter((s) => s === 429).length]; };
      expect(await sentTo(6, () => "ivo@example.test"), "one address").toEqual([4, 2]);
      expect(await sentTo(6, () => "gale@example.test"), "and the same for somebody on the list").toEqual([4, 2]);
      expect(await sentTo(33, (i) => `ivo-${i}@example.test`), "one connection").toEqual([30, 3]);
      expect(Array.from(hits.keys()).join(), "no budget holds an address").not.toMatch(/ivo|example/);
      counting = false;
      // Its count is its own, so asking the link over and over never shuts the door for a guest on the list.
      limited.add("camp-join-camp");
      mail.length = 0;
      await call("POST /api/camp/code", { jar: {}, body: { email: "gale@example.test" } });
      expect(mail.map((m) => m.to)).toEqual([["gale@example.test"]]);
      limited.delete("camp-join-camp");
      for (const [bucket, status] of [["camp-join", 429], ["camp-join-day", 429], ["camp-own-to", 429], ["camp-join-to-day", 429], ["camp-join-camp", 429], ["camp-join-camp-day", 429]] as const) {
        limited.add(bucket);
        for (const email of ["ivo@example.test", "gale@example.test"]) expect((await asks(key, email)).status, `${bucket}, ${email}`).toBe(status);
        limited.delete(bucket);
      }
      mailReady = false;
      expect((await asks(key, "ivo@example.test")).body).toMatchObject({ code: "camp.noMail" });
      await close();
      expect((await host(`POST ${LINK}`)).body, "a link nobody could come by is not opened").toMatchObject({ code: "camp.noMail" });
      mailReady = true;
      expect(await linkOf()).toBe("");
      mail.length = 0;
      await asks(await open(), "ivo@example.test", "Ivo", {}, { lang: "es-CR" });
      expect(mail[0].text).toMatch(/Su código es \d{6}/);
      await close();
    });

    it("ends with the camp, and its secret goes with the guest list", async () => {
      const key = await open();
      const camp = (await repo.currentCamp(pool))!;
      await repo.updateCamp(pool, camp.id, { ...camp, startsOn: inDays(-9), endsOn: inDays(-5) });
      expect((await asks(key, "ivo@example.test")).body).toMatchObject({ code: "camp.joinClosed" });
      expect(await linkOf()).toBe("");
      expect((await host(`POST ${LINK}`)).body).toMatchObject({ code: "camp.over" });
      expect((await repo.currentCamp(pool))!.join, "moved to a later day again, it is the same camp and the same link").toBe(key);
      await repo.clearHostDetails(pool, camp.id);
      expect((await repo.currentCamp(pool))!.join).toBe("");
      await repo.updateCamp(pool, camp.id, camp);
      expect(await linkOf()).toBe("");
    });
  });

  it("adds a few hours under the words a guest left the hosts, and counts nobody for it (the lead, 31 Dec 2026)", async () => {
    const id = await add({ name: "Hal Hours", decision: "invite" });
    const jar = await enter(id);
    const counts = async () => { const d = (await host("GET /api/camp/desk")).body; return [d.totals.coming, d.perDay, d.people.find((p: any) => p.id === id)]; };
    const [coming, perDay] = await counts();
    const says = async (body: unknown) => (await call("PUT /api/camp/me/rsvp", { jar, body })).body.rsvp;
    expect(await says({ moreForHosts: " Only for a few hours: Tuesday,\n 9 to 12 " })).toMatchObject({ reply: "", days: [], forHosts: "Only for a few hours: Tuesday, 9 to 12" });
    expect(await counts()).toEqual([coming, perDay, expect.objectContaining({ reply: "", days: [] })]);
    await says({ forHosts: "I snore", food: "No nuts" });
    expect(await says({ moreForHosts: "Only for a few hours: Friday" })).toMatchObject({ reply: "", food: "No nuts", forHosts: "I snore\nOnly for a few hours: Friday" });
    expect((await host("GET /api/camp/desk/private")).body.people.find((p: any) => p.id === id).forHosts).toBe("I snore\nOnly for a few hours: Friday");
    await says({ days: [DAYS[1]] });
    expect(await says({ moreForHosts: "And Monday morning" }), "with a day chosen, the day stays as it is").toMatchObject({ reply: "coming", days: [DAYS[1]], forHosts: "I snore\nOnly for a few hours: Friday\nAnd Monday morning" });
    await host("DELETE /api/camp/desk/people/:id", {}, { id });
  });

  it("changes the camp's own words from what they say now, all of a list or none of it (the lead, 31 Dec 2026)", async () => {
    const words = async () => Object.fromEntries((await host("GET /api/camp/desk/words")).body.texts.map((x: any) => [x.where, x.now])) as Record<string, string>;
    const { words: words0, desk: desk0 } = (await host("GET /api/camp/desk")).body;
    await host("PUT /api/camp/desk/settings", { words: { about: "Five days.", aboutEs: "Cinco días.", contact: "Nia +000 1111", place: "Gate code 4711" }, desk: { message: "Hi {name}", replyTo: "hosts@example.test" } });
    const q = (await host("POST /api/camp/desk/answers", { text: "Is there food?", answer: "Breakfast.", shown: true })).body.id;
    const b = (await host("POST /api/camp/desk/blocks", { day: DAYS[1], start: 480, end: 540, title: "Breakfast", kind: "meal" })).body.id;
    const now = await words();
    expect(now).toMatchObject({ "page.about": "Five days.", "invitation.message": "Hi {name}", "answer Is there food?.answer": "Breakfast.", [`time ${DAYS[1]} 8:00 Breakfast.title`]: "Breakfast" });
    expect(JSON.stringify(now)).not.toMatch(/\+000 1111|hosts@example|4711/);
    const change = (where: string, to: string, was = now[where]) => ({ where, was, now: to });
    const list = [change("page.about", "Hello, beautiful humans!"), change("invitation.message", "Dear {name}"), change("answer Is there food?.answer", "Brunch and dinner."), change(`time ${DAYS[1]} 8:00 Breakfast.title`, "Fruit and coffee"), change(`day ${DAYS[4]}.text`, "Harvest.")];
    expect((await host("PATCH /api/camp/desk/words", { changes: [...list, change("page.host", "Ari", "somebody else")] })).body).toMatchObject({ code: "camp.wordsMoved" });
    expect(await words(), "one wrong, and none is written").toEqual(now);
    expect((await call("PATCH /api/camp/desk/words", { as: PLANNER, body: { changes: list } })).status).toBe(403);
    expect((await host("PATCH /api/camp/desk/words", { changes: list })).body).toEqual({ ok: true, changed: 5, otherLanguageLeft: ["page.aboutEs"] });
    // The renamed time answers to its new name now.
    expect(await words()).toMatchObject(Object.fromEntries(list.map((x) => [x.where.replace("Breakfast", "Fruit and coffee"), x.now])));
    const desk = (await host("GET /api/camp/desk")).body;
    expect([desk.words.contact, desk.desk.replyTo, desk.startsOn], "what the list never touches").toEqual(["Nia +000 1111", "hosts@example.test", DAYS[0]]);
    expect(desk.blocks.find((x: any) => x.id === b)).toMatchObject({ start: 480, end: 540, kind: "meal" });
    expect((await host("PATCH /api/camp/desk/words", { changes: list })).body, "sent again, they say something else now").toMatchObject({ code: "camp.wordsMoved" });
    expect((await call("GET /api/camp/desk/words", { as: PLANNER })).status, "only a host, or a host's agent, reads the list").toBe(403);
    const two = await Promise.all(["One", "Two"].map((to) => host("PATCH /api/camp/desk/words", { changes: [change("page.about", to, "Hello, beautiful humans!")] })));
    expect(two.map((x) => x.status).sort(), "two at once: one of them").toEqual([200, 409]);
    await host("DELETE /api/camp/desk/answers/:id", {}, { id: q });
    await host("DELETE /api/camp/desk/blocks/:id", {}, { id: b });
    await host("PUT /api/camp/desk/settings", { words: words0, desk: desk0 });
    await host("PUT /api/camp/desk/days/:day", { text: "" }, { day: DAYS[4] });
  });

  it("lets a person's newer words stand when both write at once, and keeps nothing of a list that fails halfway", async () => {
    const words = async () => Object.fromEntries((await host("GET /api/camp/desk/words")).body.texts.map((x: any) => [x.where, x.now])) as Record<string, string>;
    const words0 = (await host("GET /api/camp/desk")).body.words;
    await host("PUT /api/camp/desk/settings", { words: { about: "Old words." } });
    // A person holds the camp's row, the agent's change waits behind it, the person saves and lets go.
    const person = await pool.getConnection();
    await person.beginTransaction();
    const [[row]] = (await person.query("SELECT id FROM camps ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE")) as any;
    const agent = host("PATCH /api/camp/desk/words", { changes: [{ where: "page.about", was: "Old words.", now: "The agent's words." }] });
    await new Promise((r) => setTimeout(r, 300));
    await person.query("UPDATE camps SET words = JSON_SET(words, '$.about', 'A person was newer.') WHERE id = ?", [row.id]);
    await person.commit();
    person.release();
    expect((await agent).body).toMatchObject({ code: "camp.wordsMoved" });
    expect((await words())["page.about"]).toBe("A person was newer.");

    const b = (await host("POST /api/camp/desk/blocks", { day: DAYS[1], start: 480, end: 540, title: "Breakfast", kind: "meal" })).body.id;
    const before = await words();
    await pool.query("CREATE TRIGGER camp_words_stop BEFORE UPDATE ON camp_blocks FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'no'"); // module-review-ok: this suite's own scratch schema, to make the second write fail
    try {
      const half = host("PATCH /api/camp/desk/words", { changes: [{ where: "title", was: before.title, now: "Half written" }, { where: `time ${DAYS[1]} 8:00 Breakfast.title`, was: "Breakfast", now: "Fruit" }] });
      await expect(half).rejects.toThrow();
    } finally {
      await pool.query("DROP TRIGGER camp_words_stop"); // module-review-ok: as above
    }
    expect(await words(), "the first write went back with the second").toEqual(before);
    await host("DELETE /api/camp/desk/blocks/:id", {}, { id: b });
    await host("PUT /api/camp/desk/settings", { words: words0 });
  });

  describe("the week as one list (the lead, 31 Dec 2026)", () => {
    type T = { day: string; start: string; end: string; kind: string; title: string; titleEs: string; text: string; textEs: string };
    type Stood = T & { hasOffer: boolean; placeMark: string };
    const listed = async () => (await host("GET /api/camp/desk/schedule")).body.times as Stood[];
    /** The times of a new week, said without the two things an agent can't set. */
    const bare = (all: readonly Stood[]): T[] => all.map(({ hasOffer: _o, placeMark: _p, ...t }) => t);
    const time = (day: string, start: string, end: string, title: string, more: Partial<T> = {}): T => ({ day, start, end, kind: "held", title, titleEs: "", text: "", textEs: "", ...more });
    const put = (was: unknown, now: unknown) => host("PUT /api/camp/desk/schedule", { was, now });
    const blocks = async () => (await host("GET /api/camp/desk")).body.blocks as any[];
    const make = async (b: object): Promise<string> => (await host("POST /api/camp/desk/blocks", b)).body.id;
    const clear = async () => { for (const b of await blocks()) await host("DELETE /api/camp/desk/blocks/:id", {}, { id: b.id }); };

    it("sets every time from the week as it stands, and keeps what hangs on a time that stays", async () => {
      const g = await enter(gale);
      const food = await make({ day: DAYS[1], start: 480, end: 540, title: "Breakfast", titleEs: "Desayuno", kind: "meal", place: "Gate code 4711" });
      const song = await make({ day: DAYS[1], start: 840, end: 930, title: "Open time", kind: "open", place: "Rancho" });
      const walk = await make({ day: DAYS[0], start: 540, end: 720, title: "Land walk", kind: "open", place: "The creek" });
      const offer = (await call("POST /api/camp/offers", { jar: g, body: { title: "SECRET SONGS", text: "With Gale" } })).body.id;
      const hoping = (await call("POST /api/camp/offers", { jar: g, body: { title: "A swim", forBlock: walk } })).body.id;
      await host("POST /api/camp/desk/offers/:id/place", { blockId: song }, { id: offer });
      const note = (await call("POST /api/camp/harvest", { jar: g, body: { blockId: food, learned: "Less salt" } })).body.id;

      const MARK = expect.stringMatching(/^[\w-]{12}$/);
      expect(await listed()).toEqual([
        { ...time(DAYS[0], "09:00", "12:00", "Land walk", { kind: "open" }), hasOffer: false, placeMark: MARK },
        { ...time(DAYS[1], "08:00", "09:00", "Breakfast", { kind: "meal", titleEs: "Desayuno" }), hasOffer: false, placeMark: MARK },
        { ...time(DAYS[1], "14:00", "15:30", "Open time", { kind: "open" }), hasOffer: true, placeMark: MARK },
      ]);
      expect(JSON.stringify(await listed()), "no place and nothing of a guest's").not.toMatch(/4711|Rancho|creek|SECRET|Gale|swim|salt|co-|cb-/);
      const stood = await listed();
      expect(new Set(stood.map((x) => x.placeMark)).size, "a mark of its own for each").toBe(3);
      const was = bare(stood);
      for (const route of ["GET /api/camp/desk/schedule", "PUT /api/camp/desk/schedule"]) for (const as of [PLANNER, MEMBER, null]) expect((await call(route, { as, body: { was: stood, now: was } })).status, `${route} ${as?.id}`).toBe(as ? 403 : 401);

      const now = [{ ...was[1]!, end: "10:00", text: "Fruit and coffee." }, was[2]!, time(DAYS[2], "7:30", "8:30", "Morning movement", { titleEs: "Movimiento", text: "By the river.", textEs: "Junto al río." })];
      const before = await blocks();
      expect(await put([stood[0], stood[1]], now)).toMatchObject({ status: 409, body: { code: "camp.scheduleMoved" } });
      expect(await put(stood, [...now, time(DAYS[2], "9:00", "8:00", "Backwards")])).toMatchObject({ status: 400, body: { code: "camp.scheduleTime" } });
      expect(await host("PUT /api/camp/desk/schedule", { was: stood, now, force: true })).toMatchObject({ status: 400, body: { code: "camp.scheduleNone" } });
      expect(await blocks(), "one thing wrong, and none is written").toEqual(before);
      // A person writes a newer place while the yes is waited for: that is another week, and the place is not lost.
      const place = (to: string) => host("PATCH /api/camp/desk/blocks/:id", { place: to }, { id: walk });
      expect((await place("The upper gate, code 99")).status).toBe(200);
      expect(await put(stood, now)).toMatchObject({ status: 409, body: { code: "camp.scheduleMoved" } });
      expect((await blocks()).find((b) => b.id === walk).place).toBe("The upper gate, code 99");
      for (const _ of [1, 2]) expect((await place("The creek")).status, "and saved again as it stands").toBe(200);
      expect((await host("POST /api/camp/desk/offers/:id/place", { blockId: song }, { id: offer })).status, "placed again where it is").toBe(200);

      const rev = (await call("GET /api/camp/rev", { as: HOST })).body.rev;
      expect((await put(stood, now)).body).toEqual({ ok: true, kept: 1, changed: 1, added: 1, removed: 1, placesGone: [`${DAYS[0]} 9:00 Land walk`] });
      expect((await call("GET /api/camp/rev", { as: HOST })).body.rev, "an open page is told").toBeGreaterThan(rev);
      const after = await blocks();
      expect(after).toHaveLength(3);
      expect(after.find((b) => b.id === food)).toMatchObject({ start: 480, end: 600, text: "Fruit and coffee.", titleEs: "Desayuno", place: "Gate code 4711" });
      expect(after.find((b) => b.id === song)).toEqual(before.find((b) => b.id === song));
      expect(after.find((b) => b.day === DAYS[2])).toMatchObject({ start: 450, end: 510, title: "Morning movement", textEs: "Junto al río.", place: "", offerId: null });
      const me = (await call("GET /api/camp/me", { jar: g })).body;
      expect(me.harvest).toContainEqual(expect.objectContaining({ id: note, blockId: food }));
      expect(me.offers.find((o: any) => o.id === hoping), "a session that hoped for a time that went is free for any").toMatchObject({ state: "open", forBlock: null });

      expect((await put(stood, now)).body, "sent again, the week is another one now").toMatchObject({ code: "camp.scheduleMoved" });
      const next = await listed();
      const two = await Promise.all(["One", "Two"].map((title) => put(next, [...bare(next), time(DAYS[3], "9:00", "10:00", title)])));
      expect(two.map((x) => x.status).sort(), "two at once: one of them").toEqual([200, 409]);

      // What is left for a person: a time that holds a session or a harvest, moved, closed or dropped, and one a guest wrote about.
      const is = await listed();
      const standing = bare(is);
      const say = (await call("POST /api/camp/feedback", { jar: g, body: { text: "Longer please", about: (await blocks()).find((b) => b.day === DAYS[2]).id } })).body.id;
      const kept = await blocks();
      const [breakfast, open, morning] = standing;
      for (const [left, when] of [
        [standing.filter((x) => x !== open), `${DAYS[1]} 14:00`],
        [standing.map((x) => (x === open ? { ...x, start: "14:30" } : x)), `${DAYS[1]} 14:00`],
        [standing.map((x) => (x === open ? { ...x, kind: "held" } : x)), `${DAYS[1]} 14:00`],
        [standing.filter((x) => x !== breakfast), `${DAYS[1]} 8:00`],
        [standing.filter((x) => x !== morning), `${DAYS[2]} 7:30`],
      ] as const) {
        const r = await put(is, left);
        expect(r, when).toMatchObject({ status: 409, body: { code: "camp.scheduleHeld", error: expect.stringContaining(`the time on ${when}: a session, or words about it`) } });
        expect(JSON.stringify(r.body)).not.toMatch(/SECRET|Gale|salt|Longer/);
      }
      expect(await blocks()).toEqual(kept);
      // The words of a time that holds a session may change, and the session stays in it.
      expect((await put(is, standing.map((x) => (x === open ? { ...x, text: "Bring a cushion." } : x)))).body).toMatchObject({ kept: 3, changed: 1, added: 0, removed: 0 });
      expect((await blocks()).find((b) => b.id === song)).toMatchObject({ text: "Bring a cushion.", offerId: offer, place: "Rancho" });
      await call("DELETE /api/camp/feedback/:id", { jar: g, params: { id: say } });
      await call("DELETE /api/camp/harvest/:id", { jar: g, params: { id: note } });
      for (const id of [offer, hoping]) await call("DELETE /api/camp/offers/:id", { jar: g, params: { id } });
      await clear();
    });

    it("lets a person's newer week stand when both write at once, and keeps nothing of a week that fails halfway", async () => {
      const id = await make({ day: DAYS[1], start: 480, end: 540, title: "Breakfast", kind: "meal" });
      const was = await listed();
      // A person holds the time, the agent's week waits behind it, the person saves and lets go.
      const person = await pool.getConnection();
      await person.beginTransaction();
      await person.query("SELECT id FROM camp_blocks WHERE id = ? FOR UPDATE", [id]);
      const agent = put(was, [{ ...bare(was)[0], text: "The agent's words." }]);
      await new Promise((r) => setTimeout(r, 300));
      await person.query("UPDATE camp_blocks SET text = 'A person was newer.' WHERE id = ?", [id]); // module-review-ok: this suite's own scratch schema, a person's save on a connection of its own
      await person.commit();
      person.release();
      expect((await agent).body).toMatchObject({ code: "camp.scheduleMoved" });
      expect((await blocks()).map((b) => b.text)).toEqual(["A person was newer."]);

      const [before, stands] = [await blocks(), await listed()];
      await pool.query("CREATE TRIGGER camp_week_stop BEFORE INSERT ON camp_blocks FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'no'"); // module-review-ok: this suite's own scratch schema, to make the second write fail
      try {
        await expect(put(stands, [time(DAYS[2], "9:00", "10:00", "A new week")])).rejects.toThrow();
      } finally {
        await pool.query("DROP TRIGGER camp_week_stop"); // module-review-ok: as above
      }
      expect(await blocks(), "the time that went came back").toEqual(before);
      await clear();
    });

    it("hangs nothing on a time that goes in the moment it is written, and brings none back", async () => {
      const g = await enter(gale);
      /** A time goes while somebody writes to it: the row is taken away on a connection of its own, and let go of once they wait. */
      const while_ = async (write: (id: string, offer: string) => Promise<Answer>) => {
        const id = await make({ day: DAYS[1], start: 480, end: 540, title: "Circle", kind: "open" });
        const offer = (await call("POST /api/camp/offers", { jar: g, body: { title: "Songs" } })).body.id;
        const week = await pool.getConnection();
        await week.beginTransaction();
        await week.query("DELETE FROM camp_blocks WHERE id = ?", [id]); // module-review-ok: this suite's own scratch schema, a week that drops a time and has not committed
        const written = write(id, offer);
        await new Promise((r) => setTimeout(r, 300));
        await week.commit();
        week.release();
        const r = await written;
        expect(await blocks(), "the time stays gone").toEqual([]);
        expect((await call("GET /api/camp/me", { jar: g })).body.offers.find((o: any) => o.id === offer)?.state).toBe("open");
        await call("DELETE /api/camp/offers/:id", { jar: g, params: { id: offer } });
        return r;
      };
      const mine = async () => (await call("GET /api/camp/me", { jar: g })).body;
      expect(await while_((blockId) => call("POST /api/camp/harvest", { jar: g, body: { blockId, learned: "Sing slower" } }))).toMatchObject({ status: 404, body: { code: "camp.blockGone" } });
      expect((await mine()).harvest, "nothing is kept where nobody would read it").toEqual([]);
      const said = await while_((about) => call("POST /api/camp/feedback", { jar: g, body: { about, text: "Longer please" } }));
      expect((await mine()).feedback).toEqual([expect.objectContaining({ id: said.body.id, about: "camp", text: "Longer please" })]);
      await call("DELETE /api/camp/feedback/:id", { jar: g, params: { id: said.body.id } });
      expect(await while_((blockId, id) => host("POST /api/camp/desk/offers/:id/place", { blockId }, { id }))).toMatchObject({ status: 409, body: { code: "camp.notOpen" } });
      expect(await while_((id) => host("PATCH /api/camp/desk/blocks/:id", { text: "A person's words." }, { id }))).toMatchObject({ status: 404, body: { code: "camp.blockGone" } });
    });
  });

  describe("answers guests gave by email (the lead, 31 Dec 2026)", () => {
    const put = (replies: unknown) => host("PUT /api/camp/desk/replies", { replies });
    const coming = (name: string, ...days: string[]) => ({ name, reply: "coming", days });
    const cant = (name: string) => ({ name, reply: "cant", days: [] as string[] });
    /** Every row of the list as the database has it, each column of it. */
    const rows = async () => { const [r] = await pool.query<any[]>("SELECT * FROM camp_people ORDER BY id"); return new Map(r.map((x) => [x.id as string, JSON.parse(JSON.stringify(x))])); }; // module-review-ok: this suite's own scratch schema, read whole to prove what stayed as it was
    const rev = async () => (await call("GET /api/camp/rev", { as: HOST })).body.rev as number;
    const onDesk = async (id: string) => { const p = (await host("GET /api/camp/desk")).body.people.find((x: any) => x.id === id); return [p.reply, p.days]; };
    let reed = "";
    let otto = "";
    const made: string[] = [];
    const guest = async (p: Record<string, unknown>) => { const id = await add({ decision: "invite", ...p }); made.push(id); return id; };

    beforeAll(async () => {
      reed = await guest({ name: "Reed Marsh", email: "reed@example.test", role: "SECRET ROLE", note: "SECRET NOTE", seats: 2 });
      otto = await guest({ name: "Otto Fern", email: "otto@example.test" });
    });
    afterAll(async () => { for (const id of made) await host("DELETE /api/camp/desk/people/:id", {}, { id }); });

    it("is for a host alone: a planner, a member and a stranger write nothing", async () => {
      const before = await rows();
      for (const [as, status] of [[PLANNER, 403], [MEMBER, 403], [null, 401]] as const) expect((await call("PUT /api/camp/desk/replies", { as, body: { replies: [cant("Otto Fern")] } })).status, String(as?.id)).toBe(status);
      expect(await rows()).toEqual(before);
      expect((await put([cant("Nobody Known")])).status).toBe(200);
    });

    it("fills only the empty, with what a host's own press on the days writes, and names whom it left out with no reason", async () => {
      const [core, pressed, onPage, open] = [await guest({ name: "Wren Core", decision: "" }), await guest({ name: "Cleo Dune" }), await guest({ name: "Paz Ridge", email: "paz@example.test" }), await guest({ name: "Lou Brook" })];
      await host("PATCH /api/camp/desk/people/:id", { group: "core" }, { id: core });
      // A host's own press, to compare with. A guest who answered on their page, and one a host marked coming with no days yet.
      await host("PATCH /api/camp/desk/people/:id", { days: [DAYS[1], DAYS[2]], reply: "coming" }, { id: pressed });
      await call("PUT /api/camp/me/rsvp", { jar: await enter(onPage), body: { days: [DAYS[4]], food: "SECRET FOOD", forHosts: "SECRET WORDS" } });
      await host("PATCH /api/camp/desk/people/:id", { reply: "coming" }, { id: open });
      const oneDay = await guest({ name: "Ira Day", invitedDays: [DAYS[3]] });
      for (const [name, decision] of [["Una Asked", ""], ["Wes Later", "wait"], ["Nor Not", "no"]]) await guest({ name, decision });
      for (const _ of [1, 2]) await guest({ name: "Sam Vale" });
      const [before, count, at] = [await rows(), (await host("GET /api/camp/desk")).body.perDay, await rev()];

      const left = [coming(" paz  RIDGE ", ...DAYS), cant("Lou Brook"), coming("Ira Day", DAYS[2], DAYS[3]), cant("Una Asked"), cant("Wes Later"), coming("Nor Not", DAYS[0]), cant("Sam Vale"), cant("Nobody Known"), cant("reed@example.test")];
      const r = await put([coming(" reed \n MARSH ", DAYS[2], DAYS[1]), cant("Wren Core"), ...left]);
      expect(r.status).toBe(200);
      expect(r.body, "these three keys, and the names as they were sent").toEqual({ ok: true, saved: 2, notSaved: left.map((x) => x.name) });
      expect(JSON.stringify({ ...r.body, notSaved: [] })).toBe('{"ok":true,"saved":2,"notSaved":[]}');
      expect(JSON.stringify(r.body)).not.toMatch(/SECRET|otto|paz@|cp-|\d{4}-\d{2}|yes|answered|twice/i);

      const after = await rows();
      expect(after.get(reed), "their two answers and nothing else of theirs, the name as the hosts wrote it").toEqual({ ...before.get(reed), reply: "coming", days: [DAYS[1], DAYS[2]] });
      expect([after.get(reed).reply, after.get(reed).days]).toEqual([after.get(pressed).reply, after.get(pressed).days]);
      expect(after.get(core)).toEqual({ ...before.get(core), reply: "cant", days: [] });
      for (const id of [reed, core]) { before.delete(id); after.delete(id); }
      expect(after, "everybody else is as they were").toEqual(before);
      expect((await host("GET /api/camp/desk")).body.perDay).toEqual({ ...count, [DAYS[1]]: count[DAYS[1]] + 2, [DAYS[2]]: count[DAYS[2]] + 2 });
      expect(await rev(), "an open page is told").toBeGreaterThan(at);

      // The guest finds it on their page, changes it there, and what comes by email later leaves that alone.
      const jar = await enter(reed);
      expect((await call("GET /api/camp/me", { jar })).body.me.rsvp).toMatchObject({ reply: "coming", days: [DAYS[1], DAYS[2]], food: "", forHosts: "" });
      await call("PUT /api/camp/me/rsvp", { jar, body: { reply: "cant" } });
      expect((await put([coming("Reed Marsh", DAYS[1])])).body).toEqual({ ok: true, saved: 0, notSaved: ["Reed Marsh"] });
      expect(await onDesk(reed)).toEqual(["cant", []]);
      expect((await put([coming("Ira Day", DAYS[3])])).body, "on the day they were asked for").toEqual({ ok: true, saved: 1, notSaved: [] });
      expect(await onDesk(oneDay)).toEqual(["coming", [DAYS[3]]]);
    });

    it("leaves two people of one name alone, however each is written, and whichever of them has the yes", async () => {
      const ids: string[] = [];
      for (const [i, [name, decision]] of ([["ana  SOL", ""], ["Bea Roca", "wait"], ["CARO Luz", "no"], ["dia Mar", "invite"]] as const).entries())
        ids.push(await guest({ name: ["Ana Sol", "Bea Roca", "Caro Luz", "Dia Mar"][i] }), await guest({ name, decision }));
      const before = await rows();
      const sent = [cant("Ana Sol"), coming("Bea Roca", DAYS[0]), cant("caro luz"), coming("DIA  MAR", DAYS[1])];
      expect((await put(sent)).body).toEqual({ ok: true, saved: 0, notSaved: sent.map((x) => x.name) });
      expect(await rows(), "nobody is changed, with a yes or without").toEqual(before);
      // With the other one gone, the name is one person's again.
      await host("DELETE /api/camp/desk/people/:id", undefined, { id: ids[1] });
      expect((await put([cant("Ana Sol")])).body).toEqual({ ok: true, saved: 1, notSaved: [] });
      expect(await onDesk(ids[0])).toEqual(["cant", []]);
    });

    it("refuses a list with anything wrong in it whole, each with its own code, and writes nothing", async () => {
      const good = coming("Otto Fern", DAYS[0]);
      const [before, at] = [await rows(), await rev()];
      const shape: [string, unknown][] = [
        ["nothing", {}], ["a bare list", [good]], ["no list", { replies: good }], ["an empty list", { replies: [] }], ["words beside it", { replies: [good], note: "x" }],
        ["forty-one", { replies: [good, ...Array.from({ length: 40 }, (_, i) => cant(`Guest ${i}`))] }],
        ...([
          ["a word about food", { ...cant("Reed Marsh"), food: "No nuts" }], ["no days", { name: "Reed Marsh", reply: "cant" }], ["no answer", { name: "Reed Marsh", days: [] }], ["no name", { reply: "cant", days: [] }], ["null", null], ["text", "Reed Marsh"],
          ["another answer", { ...cant("Reed Marsh"), reply: "maybe" }], ["an empty answer", { ...cant("Reed Marsh"), reply: "" }], ["coming on no day", coming("Reed Marsh")], ["can't come, with a day", { ...cant("Reed Marsh"), days: [DAYS[0]] }],
          ["an empty name", cant(" \n ")], ["a name that is no text", { ...cant("x"), name: 7 }], ["a name with a letter in it", cant("Reed Marsh, who wrote that ".repeat(5))],
          ["days as text", { ...coming("Reed Marsh"), days: DAYS[0] }], ["a day that is a number", { ...coming("Reed Marsh"), days: [1] }], ["a day no calendar has", coming("Reed Marsh", "2027-02-31")], ["one day twice", coming("Reed Marsh", DAYS[0], DAYS[0])],
        ] as [string, unknown][]).map(([what, bad]): [string, unknown] => [what, { replies: [good, bad] }]),
      ];
      for (const [what, body] of shape) expect(await host("PUT /api/camp/desk/replies", body), what).toMatchObject({ status: 400, body: { code: "camp.repliesShape", values: { count: 40 } } });
      expect(await put([good, coming("Reed Marsh", DAYS[1], inDays(35))])).toMatchObject({ status: 400, body: { code: "camp.repliesDay", values: { n: 2 }, error: "Answer 2 names a day that is not one of the camp's. Nothing was saved." } });
      expect(await put([good, cant("Reed Marsh"), cant(" otto  FERN")])).toMatchObject({ status: 400, body: { code: "camp.repliesTwice", values: { n: 3 } } });
      expect(await rows()).toEqual(before);
      expect(await rev()).toBe(at);
      expect((await put(Array.from({ length: 40 }, (_, i) => cant(`Guest ${i}`)))).body).toMatchObject({ saved: 0 });
    });

    it("lets a guest who answers in the same moment win, and keeps nothing of a list that fails halfway", async () => {
      for (const id of [otto, reed]) await host("PATCH /api/camp/desk/people/:id", { reply: "" }, { id });
      // Their answer is being written, the list waits behind it, and then finds it there.
      const theirs = await pool.getConnection();
      await theirs.beginTransaction();
      await theirs.query("UPDATE camp_people SET reply = 'cant' WHERE id = ?", [otto]); // module-review-ok: this suite's own scratch schema, a guest's answer on a connection of its own
      const agent = put([coming("Otto Fern", ...DAYS)]);
      await new Promise((r) => setTimeout(r, 300));
      await theirs.commit();
      theirs.release();
      expect((await agent).body).toEqual({ ok: true, saved: 0, notSaved: ["Otto Fern"] });
      expect(await onDesk(otto)).toEqual(["cant", []]);

      // On their page and by the list at once, whichever comes first: theirs stands.
      const jar = await enter(otto);
      for (let i = 0; i < 4; i++) {
        await host("PATCH /api/camp/desk/people/:id", { reply: "" }, { id: otto });
        const press = call("PUT /api/camp/me/rsvp", { jar, body: { days: [DAYS[i]] } });
        await Promise.all([press, put([coming("Otto Fern", ...DAYS)])]);
        expect(await onDesk(otto), String(i)).toEqual(["coming", [DAYS[i]]]);
      }
      await host("PATCH /api/camp/desk/people/:id", { reply: "" }, { id: otto });
      const two = await Promise.all([put([coming("Otto Fern", DAYS[0])]), put([cant("Otto Fern")])]);
      expect(two.map((x) => x.body.saved).sort(), "two lists at once: one of them").toEqual([0, 1]);

      for (const id of [otto, reed]) await host("PATCH /api/camp/desk/people/:id", { reply: "" }, { id });
      const before = await rows();
      await pool.query("CREATE TRIGGER camp_reply_stop BEFORE UPDATE ON camp_people FOR EACH ROW BEGIN IF NEW.name = 'Reed Marsh' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'no'; END IF; END"); // module-review-ok: this suite's own scratch schema, to make the second write fail
      try {
        await expect(put([cant("Otto Fern"), cant("Reed Marsh")])).rejects.toThrow();
      } finally {
        await pool.query("DROP TRIGGER camp_reply_stop"); // module-review-ok: as above
      }
      expect(await rows()).toEqual(before);
    });
  });

  it("never writes the code in a subject, which the village keeps, and never puts a key where a server's log could hold it", async () => {
    mail.length = 0;
    await call("POST /api/camp/code", { jar: {}, body: { email: "gale@example.test" } });
    await call("POST /api/camp/code", { jar: {}, body: { email: "gale@example.test", lang: "es" } });
    expect(mail.map((m) => m.subject)).toEqual(["Your way in to Test Camp", "Su entrada a Test Camp"]);
    const link = new URL(/https:\/\/\S+/.exec(mail[0].text!)![0]);
    expect([link.search, link.hash.startsWith("#k=")]).toEqual(["", true]);
  });

  it("sends one guest six codes an hour, however many ask at once", async () => {
    mail.length = 0;
    hits.clear();
    counting = true;
    await Promise.all(Array.from({ length: 11 }, () => call("POST /api/camp/code", { jar: {}, body: { email: "gale@example.test" } })));
    counting = false;
    expect(mail).toHaveLength(6);
  });

  it("answers a guest and a stranger before it does anything only a guest would need", async () => {
    mail.length = 0;
    mailSlow = 150;
    const order: string[] = [];
    const h = handlers.get("POST /api/camp/code")!;
    const res: any = { status: () => res, json: () => order.push(`answered with ${mail.length} sent`), setHeader: () => undefined };
    await h({ body: { email: "gale@example.test" }, params: {}, query: {}, headers: {}, who: null, ip: "10.0.0.1" }, res);
    mailSlow = 0;
    expect(order).toEqual(["answered with 0 sent"]);
    expect(mail).toHaveLength(1);
  });

  it("takes a host to move anybody into the core team or out of it, because the core needs no vote", async () => {
    const id = await add({ name: "Una Decided", email: "una@example.test" });
    const core = await add({ name: "Cora Team", group: "core" });
    const planner = (route: string, params: Record<string, string>, body: unknown) => call(route, { as: PLANNER, params, body });
    expect((await planner("PATCH /api/camp/desk/people/:id", { id }, { group: "core" })).status).toBe(403);
    expect((await planner("PATCH /api/camp/desk/people/:id", { id: core }, { group: "first" })).status).toBe(403);
    expect((await planner("POST /api/camp/desk/people", {}, { name: "Sly Core", group: "core" })).status).toBe(403);
    expect((await planner("PATCH /api/camp/desk/people/:id", { id }, { group: "next" })).status).toBe(200);
    expect((await planner("PATCH /api/camp/desk/people/:id", { id: core }, { group: "core", role: "Stories" })).status, "their other details are the team's to keep").toBe(200);
    mail.length = 0;
    await call("POST /api/camp/code", { jar: {}, body: { email: "una@example.test" } });
    expect(mail).toHaveLength(0);
    expect((await host("PATCH /api/camp/desk/people/:id", { group: "core" }, { id })).status).toBe(200);
    for (const x of [id, core]) await host("DELETE /api/camp/desk/people/:id", {}, { id: x });
  });

  it("gives one address to one person, and tells an accented address from a plain one", async () => {
    const id = await add({ name: "Jose Plain", email: "jose@example.test", decision: "invite" });
    expect((await host("POST /api/camp/desk/people", { name: "Second Jose", email: "JOSE@example.test" })).status).toBe(409);
    expect((await host("PATCH /api/camp/desk/people/:id", { email: "jose@example.test" }, { id: finn })).status).toBe(409);
    expect((await host("PATCH /api/camp/desk/people/:id", { email: "jose@example.test", role: "Same as before" }, { id })).status).toBe(200);
    const accented = "jos\u00e9@ex\u00e1mple.test";
    expect((await call("GET /api/camp/me", { as: { ...MEMBER, email: accented } })).status).toBe(401);
    expect(await exportCampPerson(pool, { id: "u-none", email: accented, emailVerifiedAt: "2026-01-01" })).toEqual([]);
    expect(await forgetCampPerson(pool, { emailKey: accented })).toBe(0);
    expect(await repo.personById(pool, (await repo.currentCamp(pool))!.id, id)).not.toBeNull();
    await host("DELETE /api/camp/desk/people/:id", {}, { id });
  });

  it("takes only the camp's own emails out of the record, and only for that exact address", async () => {
    const accented = "jos\u00e9@ex\u00e1mple.test";
    const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args); // module-review-ok: rows of the mail record, written and read back in the scratch schema this suite provisioned
    const contact = (id: string, key: string) => q("INSERT INTO comms_contacts (id, email_key, email, first_source) VALUES (?, ?, ?, 'camp.invite')", [id, key, key]);
    const message = (id: string, to: string, contactId: string | null, origin: string, replyTo: string | null = null) =>
      q("INSERT INTO comms_messages (id, idempotency_key, contact_id, to_email, email_key, kind, origin, subject, reply_to) VALUES (?, ?, ?, ?, ?, 'essential', ?, ?, ?)", [id, id, contactId, to, to, origin, `About ${id}`, replyTo]);
    const plain = await add({ name: "Jose Plain", email: "jose@example.test", decision: "invite" });
    await contact("ct-jose", "jose@example.test");
    await message("m-jose", "jose@example.test", "ct-jose", "camp.invite");
    const other = await add({ name: "Jose Accent", email: accented, decision: "invite" });
    await message("m-accent", accented, null, "camp.invite");
    // Somebody else's inbox holds an email that would be answered to the guest being removed.
    await message("m-steward", "steward@example.test", null, "housing.request", accented);
    await host("DELETE /api/camp/desk/people/:id", {}, { id: other });
    const read = async (id: string) => (await q("SELECT to_email, subject, reply_to FROM comms_messages WHERE id = ?", [id]))[0][0];
    expect(await read("m-jose")).toMatchObject({ to_email: "jose@example.test", subject: "About m-jose" });
    expect((await q("SELECT id FROM comms_contacts WHERE id = 'ct-jose'"))[0]).toHaveLength(1);
    expect(await read("m-steward")).toMatchObject({ subject: "About m-steward", reply_to: accented });
    expect(await read("m-accent")).toMatchObject({ to_email: "[removed]", reply_to: null });
    // Somebody the village also writes to for another reason keeps their place in the address book.
    await message("m-jose-2", "jose@example.test", "ct-jose", "gathering.reminder");
    await host("DELETE /api/camp/desk/people/:id", {}, { id: plain });
    expect(await read("m-jose")).toMatchObject({ to_email: "[removed]" });
    expect(await read("m-jose-2")).toMatchObject({ to_email: "jose@example.test", subject: "About m-jose-2" });
    expect((await q("SELECT id FROM comms_contacts WHERE id = 'ct-jose'"))[0]).toHaveLength(1);
  });

  it("says an address is mistyped, and never empties a good one because of it", async () => {
    await host("PUT /api/camp/desk/settings", { desk: { replyTo: "hosts@example.test" } });
    for (const replyTo of ["nia@example", "a@x.co,y.com"]) expect((await host("PUT /api/camp/desk/settings", { desk: { replyTo } })).body, replyTo).toMatchObject({ code: "camp.badAddress" });
    expect((await call("GET /api/camp/desk", { as: HOST })).body.desk.replyTo).toBe("hosts@example.test");
    expect((await host("PATCH /api/camp/desk/people/:id", { email: "finn@example" }, { id: finn })).body).toMatchObject({ code: "camp.badAddress" });
    expect((await host("GET /api/camp/desk/private")).body.people.find((p: any) => p.id === finn).email).toBe("finn@example.test");
    // The host whose inbox it was leaves the village.
    await forgetCampPerson(pool, { emailKey: "hosts@example.test" });
    expect((await call("GET /api/camp/desk", { as: HOST })).body.desk.replyTo).toBe("");
  });

  it("refuses a second camp while this one stands, and a day mistyped far ahead", async () => {
    const next = { title: "Another", startsOn: DAYS[0], endsOn: DAYS[4] };
    expect((await host("POST /api/camp/desk/start", next)).body).toMatchObject({ code: "camp.running" });
    expect((await host("POST /api/camp/desk/start", { ...next, startsOn: "9998-01-01", endsOn: "9998-01-02" })).body).toMatchObject({ code: "camp.tooFar" });
    expect((await host("PUT /api/camp/desk/settings", { startsOn: "9998-01-01", endsOn: "9998-01-02" })).body).toMatchObject({ code: "camp.tooFar" });
  });

  it("knows a member by an address their account has proved, and never by one it has not", async () => {
    const id = await add({ name: "Mo Member", email: "mo@example.test", decision: "invite" });
    expect((await call("GET /api/camp/me", { as: MEMBER })).body.me.name).toBe("Mo");
    expect((await call("GET /api/camp/me", { as: UNPROVED })).status, "an unproved account at Gale's address").toBe(401);
    await host("DELETE /api/camp/desk/people/:id", {}, { id });
    expect((await call("GET /api/camp/me", { as: MEMBER })).status).toBe(401);
  });

  it("reads a pass only while its signature and its time hold", () => {
    const id = "cp-0123456789abcdef01";
    const v = signPass("s", id, 2, 1000);
    expect(readPass("s", v, 2000)).toEqual({ personId: id, version: 2 });
    expect(readPass("t", v, 2000)).toBeNull();
    expect(readPass("s", v.replace(".2.", ".3."), 2000)).toBeNull();
    expect(readPass("s", v, 1000 + 91 * 86_400_000)).toBeNull();
  });

  it("opens a guest's own days as a calendar file, by a key that opens nothing else (the lead, 31 Dec 2026)", async () => {
    const id = await add({ name: "Odile Reed", decision: "invite" });
    const jar = await enter(id);
    const mine = async () => (await call("GET /api/camp/me", { jar })).body.me.calendar as string;
    const file = (k: string) => call("GET /api/camp/calendar.ics", { query: { k } });
    const opened = async (lifecycle: string) => {
      await pool.query("REPLACE INTO module_settings (module_id, lifecycle) VALUES ('camp', ?)", [lifecycle]); // module-review-ok: opening and shutting the camp in this suite's own scratch schema
      await loadModuleSettings(pool);
    };
    await opened("public");
    expect(await mine(), "no days yet").toBe("");
    await call("PUT /api/camp/me/rsvp", { jar, body: { days: [DAYS[0], DAYS[1], DAYS[4]], reply: "coming" } });
    const key = new URLSearchParams((await mine()).split("?")[1]).get("k")!;
    const place = (await host("GET /api/camp/desk")).body.words.place;
    await host("PUT /api/camp/desk/settings", { words: { place: "Gate code 4711" } });
    const got = await file(key);
    await host("PUT /api/camp/desk/settings", { words: { place } });
    expect([got.status, got.headers["content-type"], got.headers["content-disposition"]]).toEqual([200, "text/calendar; charset=utf-8", 'inline; filename="camp.ics"']);
    expect(String(got.body).match(/DTSTART;VALUE=DATE:\d+/g)).toEqual([DAYS[0], DAYS[4]].map((d) => `DTSTART;VALUE=DATE:${d.replace(/-/g, "")}`));
    expect(String(got.body)).not.toMatch(/Odile|k=|LOCATION|Gate code/);
    expect((await call("POST /api/camp/enter", { body: { key } })).status, "it lets nobody in").toBe(401);
    for (const other of ["", "x", `${key}x`, await keyFor(id)]) expect((await file(other)).body, other.slice(0, 8)).toMatchObject({ code: "camp.calendarOver" });
    for (const shut of ["members", "preview"]) { await opened(shut); expect(await mine(), "a link carries no sign-in, so none is given while the camp asks for one").toBe(""); }
    await opened("public");
    await host("PATCH /api/camp/desk/people/:id", { decision: "wait" }, { id });
    expect((await file(key)).status, "a yes taken back").toBe(401);
    await host("PATCH /api/camp/desk/people/:id", { decision: "invite" }, { id });
    expect((await file(key)).status).toBe(200);
    await keyFor(id, true);
    expect((await file(key)).status, "a replaced link takes this with it").toBe(401);
    const again = await enter(id);
    const next = new URLSearchParams(((await call("GET /api/camp/me", { jar: again })).body.me.calendar as string).split("?")[1]).get("k")!;
    await call("PUT /api/camp/me/rsvp", { jar: again, body: { reply: "cant" } });
    expect((await file(next)).status, "nor once they can't come").toBe(401);
    await pool.query("DELETE FROM module_settings WHERE module_id = 'camp'"); // module-review-ok: as above
    await loadModuleSettings(pool);
    await host("DELETE /api/camp/desk/people/:id", {}, { id });
  });

  it("gives each contact button its own field, keeps the buttons of a camp from before, and says a wrong one so", async () => {
    const words = (await call("GET /api/camp/desk", { as: HOST })).body.words;
    const set = (w: object) => host("PUT /api/camp/desk/settings", { words: w });
    const jar = await enter(gale);
    const reach = async () => (await call("GET /api/camp/me", { jar })).body.reach;
    const id = (await repo.currentCamp(pool))!.id;
    // As a camp stands in the row from before the two fields.
    await pool.query("UPDATE camps SET words = JSON_REMOVE(JSON_SET(words, '$.contact', 'Nia on WhatsApp: +000 0000 0000, or camp@example.test'), '$.whatsapp', '$.email') WHERE id = ?", [id]); // module-review-ok: this suite's own scratch schema, a row from an older release
    expect(await reach()).toEqual({ whatsapp: "+000 0000 0000", emails: ["camp@example.test"], call: "" });
    expect((await call("GET /api/camp/desk", { as: HOST })).body.words).toMatchObject({ whatsapp: "+000 0000 0000", email: "camp@example.test" });
    expect((await set({ whatsapp: "" })).status).toBe(200);
    expect(await reach(), "emptied, and it stays gone").toEqual({ whatsapp: "", emails: ["camp@example.test"], call: "" });
    expect(await set({ whatsapp: "0000 0000" })).toMatchObject({ status: 400, body: { code: "camp.badWhatsapp" } });
    expect(await set({ email: "camp@example" })).toMatchObject({ status: 400, body: { code: "camp.badAddress" } });
    expect((await call("GET /api/camp/me", { jar })).body.words, "the fields themselves stay on the desk").toMatchObject({ whatsapp: "", email: "" });
    // A line changed by itself, as the page's own translation tool does, takes the button read out of it along.
    await set({ contact: "Nia on WhatsApp: +000 0000 0000", whatsapp: "+000 0000 0000", email: "" });
    await set({ contact: "Nia on WhatsApp: +333 3333 3333" });
    expect(await reach()).toEqual({ whatsapp: "+333 3333 3333", emails: [], call: "" });
    // Where guests write is a person's to say: an agent's camp file fills neither field.
    await set({ contact: "Ask Nia at the gate", whatsapp: "", email: "" });
    const file = { words: { whatsapp: "+111 1111 1111", email: "agent@example.test" } };
    expect((await call("POST /api/camp/desk/import", { as: HOST, agent: true, body: { file } })).body, "nothing in it is an agent's to bring").toMatchObject({ code: "camp.emptyList" });
    expect(await reach()).toEqual({ whatsapp: "", emails: [], call: "" });
    // Nor does the line it may bring into an empty camp. The same line from a host fills both.
    const lineFile = { words: { contact: "Nia on WhatsApp: +111 1111 1111, or agent@example.test" } };
    for (const [agent, there] of [[true, { whatsapp: "", emails: [], call: "" }], [false, { whatsapp: "+111 1111 1111", emails: ["agent@example.test"], call: "" }]] as const) {
      await set({ contact: "", whatsapp: "", email: "" });
      expect((await call("POST /api/camp/desk/import", { as: HOST, agent, body: { file: lineFile } })).status).toBe(200);
      expect(await reach(), agent ? "an agent's" : "a host's").toEqual(there);
    }
    await set(words);
  });

  it("shows a guest the hosts' pictures by day, and drops a line that is none", async () => {
    const words = (await call("GET /api/camp/desk", { as: HOST })).body.words;
    expect((await host("PUT /api/camp/desk/settings", { words: { pictures: `${DAYS[0]} | https://example.test/a.webp | Walk the land | Caminar\n| javascript:alert(1) | No\n | /uploads/tent.webp | The tent` } })).status).toBe(200);
    const v = (await call("GET /api/camp/me", { jar: await enter(gale) })).body;
    expect(v.pictures).toEqual([{ day: DAYS[0], url: "https://example.test/a.webp", alt: "Walk the land", altEs: "Caminar" }, { day: "", url: "/uploads/tent.webp", alt: "The tent", altEs: "" }]);
    expect(v.words.pictures, "the hosts' own list stays with them").toBe("");
    await host("PUT /api/camp/desk/settings", { words });
  });

  it("sends a guest exactly what a guest may read", async () => {
    await host("POST /api/camp/desk/answers", { text: "Is the budget settled?", answer: "SECRET BUDGET", shown: false });
    await host("POST /api/camp/desk/answers", { text: "What do I bring?", answer: "Boots", shown: true });
    await host("PUT /api/camp/desk/settings", { desk: { notice: "SECRET NOTICE" }, words: { host: "Nia holds the camp." } });
    const jar = await enter(gale);
    const v = (await call("GET /api/camp/me", { jar })).body;
    expect(Object.keys(v).sort()).toEqual(["answers", "blocks", "confirmed", "coreFrom", "days", "desk", "endsOn", "feedback", "guests", "harvest", "host", "me", "mineDays", "offers", "onList", "perDay", "pictures", "plan", "reach", "rev", "runs", "startsOn", "timezone", "title", "words"].sort());
    expect(Object.keys(v.me)).toEqual(["name", "seats", "hasEmail", "rsvp", "calendar"]);
    expect(v.answers.map((a: any) => a.text)).toEqual(["What do I bring?"]);
    expect([v.host, v.desk]).toEqual([false, false]);
    const all = JSON.stringify(v);
    for (const s of ["SECRET", "example.test", "Finn", "May Be", "decision", "vote", "invite", "u-host"]) expect(all, s).not.toContain(s);
  });

  it("takes a guest's days, moves the count, and shows a name only when they said so", async () => {
    const g = await enter(gale);
    const f = await enter(finn);
    const rev = (await call("GET /api/camp/rev", { jar: g })).body.rev;
    expect((await call("PUT /api/camp/me/rsvp", { jar: g, body: { days: DAYS.slice(1, 4), shareName: true, food: "No nuts", forHosts: "I snore" } })).body.rsvp).toMatchObject({ reply: "coming", days: DAYS.slice(1, 4) });
    await call("PUT /api/camp/me/rsvp", { jar: f, body: { days: DAYS } });
    expect((await call("GET /api/camp/rev", { jar: g })).body.rev).toBeGreaterThan(rev);
    const v = (await call("GET /api/camp/me", { jar: f })).body;
    expect(v.perDay).toEqual({ [DAYS[0]]: 2, [DAYS[1]]: 3, [DAYS[2]]: 3, [DAYS[3]]: 3, [DAYS[4]]: 2 });
    expect(v.runs.map((r: any) => r.count)).toEqual([2, 3, 2]);
    // Nobody's name and no count of people until seven are coming (the lead, 31 Dec 2026).
    const who = async () => { const x = (await call("GET /api/camp/me", { jar: f })).body; return [x.confirmed, x.guests]; };
    expect([v.confirmed, v.guests]).toEqual([0, []]);
    let more = await choir(3);
    expect(await who(), "six").toEqual([0, []]);
    await host("DELETE /api/camp/desk/people/:id", {}, { id: more });
    more = await choir(4);
    expect(await who(), "seven").toEqual([7, [{ name: "Gale", days: DAYS.slice(1, 4) }]]);
    await host("DELETE /api/camp/desk/people/:id", {}, { id: more });
    expect(JSON.stringify(v)).not.toMatch(/nuts|snore|Gale/);
    expect((await host("GET /api/camp/desk/private")).body.people.find((p: any) => p.id === gale)).toMatchObject({ email: "gale@example.test", food: "No nuts", forHosts: "I snore" });
  });

  it("asks somebody invited for one day about that day alone", async () => {
    await host("PATCH /api/camp/desk/people/:id", { invitedDays: [DAYS[3]] }, { id: finn });
    const jar = await enter(finn);
    expect((await call("GET /api/camp/me", { jar })).body.mineDays).toEqual([DAYS[3]]);
    expect((await call("PUT /api/camp/me/rsvp", { jar, body: { days: DAYS } })).body.rsvp.days).toEqual([DAYS[3]]);
    await host("PATCH /api/camp/desk/people/:id", { invitedDays: [] }, { id: finn });
  });

  it("grows a schedule: a guest offers, others would come, a host places, joins and gives back", async () => {
    openBlock = (await host("POST /api/camp/desk/blocks", { day: DAYS[1], start: 840, end: 930, title: "Open time", kind: "open", place: "Rancho" })).body.id;
    const held = (await host("POST /api/camp/desk/blocks", { day: DAYS[0], start: 540, end: 720, title: "Land walk" })).body.id;
    expect((await host("POST /api/camp/desk/blocks", { day: DAYS[0], start: 720, end: 540, title: "Backwards" })).status).toBe(400);
    const g = await enter(gale);
    const f = await enter(finn);
    const a = (await call("POST /api/camp/offers", { jar: g, body: { title: "Seed swap", kind: "offer", minutes: 60, forBlock: openBlock } })).body.id;
    const b = (await call("POST /api/camp/offers", { jar: f, body: { title: "Sharing seeds", kind: "ask", forBlock: held } })).body.id;
    expect((await call("POST /api/camp/offers", { jar: f, body: { title: "  " } })).status).toBe(400);
    expect((await call("PATCH /api/camp/offers/:id", { jar: f, params: { id: a }, body: { title: "Mine now" } })).status, "somebody else's offer").toBe(404);
    expect((await call("DELETE /api/camp/offers/:id", { jar: f, params: { id: a } })).status).toBe(404);
    await call("POST /api/camp/offers/:id/interest", { jar: f, params: { id: a }, body: { on: true } });
    await call("POST /api/camp/offers/:id/interest", { jar: f, params: { id: a }, body: { on: true } });
    let v = (await call("GET /api/camp/me", { jar: f })).body;
    expect(v.offers.find((o: any) => o.id === a)).toMatchObject({ interest: 1, interested: true, by: "Gale", mine: false, forBlock: openBlock });
    expect(v.offers.find((o: any) => o.id === b)).toMatchObject({ mine: true, forBlock: null, by: "Finn" });
    expect((await call("GET /api/camp/me", { jar: g })).body.offers.find((o: any) => o.id === b).by, "Finn keeps their name").toBe("");

    expect((await host("POST /api/camp/desk/offers/:id/place", { blockId: held }, { id: a })).status, "a held time is not open").toBe(409);
    expect((await host("POST /api/camp/desk/offers/:id/place", { blockId: openBlock }, { id: a })).status).toBe(200);
    expect((await host("POST /api/camp/desk/offers/:id/merge", { into: a }, { id: b })).status).toBe(200);
    v = (await call("GET /api/camp/me", { jar: g })).body;
    expect(v.blocks.find((x: any) => x.id === openBlock).offerId).toBe(a);
    expect(v.offers.map((o: any) => [o.id, o.state, o.interest])).toEqual([[a, "placed", 1]]);
    expect((await call("GET /api/camp/me", { jar: f })).body.offers.find((o: any) => o.id === b)).toMatchObject({ state: "merged", mergedInto: a });
    await host("POST /api/camp/desk/offers/:id/place", { blockId: null }, { id: a });
    expect((await call("GET /api/camp/me", { jar: g })).body.blocks.find((x: any) => x.id === openBlock).offerId).toBeNull();
    await host("POST /api/camp/desk/offers/:id/place", { blockId: openBlock }, { id: a });
    await host("DELETE /api/camp/desk/blocks/:id", {}, { id: openBlock });
    expect((await call("GET /api/camp/me", { jar: g })).body.offers[0]).toMatchObject({ state: "open", forBlock: null });
    openBlock = held;
  });

  it("deletes what a guest takes down, and puts back what had been joined with it", async () => {
    const g = await enter(gale);
    const f = await enter(finn);
    const into = (await call("POST /api/camp/offers", { jar: g, body: { title: "Call Left Over on 555-1234" } })).body.id;
    const joined = (await call("POST /api/camp/offers", { jar: f, body: { title: "Bread" } })).body.id;
    await host("POST /api/camp/desk/offers/:id/merge", { into }, { id: joined });
    expect((await call("DELETE /api/camp/offers/:id", { jar: g, params: { id: into } })).status).toBe(200);
    const [left] = await pool.query("SELECT title, state, merged_into FROM camp_offers WHERE title IN ('Bread', 'Call Left Over on 555-1234')"); // module-review-ok: reading back the scratch schema this suite provisioned
    expect(left).toEqual([{ title: "Bread", state: "open", merged_into: null }]);
    await call("DELETE /api/camp/offers/:id", { jar: f, params: { id: joined } });
  });

  it("holds each guest to twenty harvest notes", async () => {
    const g = await enter(gale);
    const some = (await host("POST /api/camp/desk/blocks", { day: DAYS[4], start: 540, end: 600, title: "Close" })).body.id;
    const made = await Promise.all(Array.from({ length: 20 }, () => call("POST /api/camp/harvest", { jar: g, body: { blockId: some, learned: "One" } })));
    expect(made.every((r) => r.status === 200)).toBe(true);
    expect((await call("POST /api/camp/harvest", { jar: g, body: { blockId: some, learned: "Two" } })).body).toMatchObject({ code: "camp.harvestFull" });
    for (const r of made) await call("DELETE /api/camp/harvest/:id", { jar: g, params: { id: r.body.id } });
    await host("DELETE /api/camp/desk/blocks/:id", {}, { id: some });
  });

  it("keeps words for the hosts with the hosts, and shows the rest", async () => {
    const g = await enter(gale);
    const f = await enter(finn);
    await call("POST /api/camp/feedback", { jar: g, body: { text: "Longer lunches please", open: true } });
    const secret = (await call("POST /api/camp/feedback", { jar: g, body: { text: "Between us", open: false } })).body.id;
    expect((await call("GET /api/camp/me", { jar: f })).body.feedback.map((x: any) => x.text)).toEqual(["Longer lunches please"]);
    expect((await call("GET /api/camp/me", { jar: g })).body.feedback).toHaveLength(2);
    expect((await call("DELETE /api/camp/feedback/:id", { jar: f, params: { id: secret } })).status).toBe(404);
    expect((await host("POST /api/camp/desk/feedback/:id/answer", { answer: "We hear you" }, { id: secret })).status).toBe(200);
    expect((await call("GET /api/camp/me", { jar: g })).body.feedback.find((x: any) => x.id === secret).answer).toBe("We hear you");
    expect((await call("POST /api/camp/harvest", { jar: g, body: { blockId: openBlock, learned: "The creek floods" } })).status).toBe(200);
    expect((await call("POST /api/camp/harvest", { jar: g, body: { blockId: openBlock } })).status).toBe(400);
    expect((await call("GET /api/camp/me", { jar: f })).body.harvest[0]).toMatchObject({ learned: "The creek floods", by: "Gale", mine: false });
  });

  it("sends one invitation on a host's press, with the guest's own link, and asks before a second", async () => {
    mail.length = 0;
    expect((await host("POST /api/camp/desk/people/:id/send", {}, { id: gale })).status).toBe(200);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ to: ["gale@example.test"], subject: "Come along" });
    expect(mail[0].html).toContain("Bring &lt;boots&gt; &amp; water.");
    // First of all, one big button to the guest's own page, in the village's letter.
    const own = /https:\/\/\S+/.exec(mail[0].text!)![0];
    expect(mail[0].text).toMatch(/^Open your camp page: https:/);
    const opens = Array.from(mail[0].html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g), (m) => [m[1], m[2]]);
    expect(opens[0]).toEqual([own, "Open your camp page"]);
    expect(opens.map(([url]) => url), "every link in it is their own").toEqual(opens.map(() => own));
    expect(mail[0].html.indexOf("Open your camp page")).toBeLessThan(mail[0].html.indexOf("Hi Gale"));
    const key = new URLSearchParams(new URL(/https:\/\/\S+/.exec(mail[0].text!)![0]).hash.slice(1)).get("k")!;
    expect((await call("POST /api/camp/enter", { jar: {}, body: { key } })).status).toBe(200);
    expect((await host("POST /api/camp/desk/people/:id/send", {}, { id: gale })).status).toBe(409);
    expect((await host("POST /api/camp/desk/people/:id/send", { again: true }, { id: gale })).status, "not twice in the same half minute").toBe(409);
    await pool.query("UPDATE camp_people SET emailed_at = DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 HOUR) WHERE id = ?", [gale]); // module-review-ok: ageing a row in the scratch schema this suite provisioned
    expect((await host("POST /api/camp/desk/people/:id/send", { again: true }, { id: gale })).status).toBe(200);
    expect((await host("POST /api/camp/desk/people/:id/send", {}, { id: maybe })).status, "no yes, no email").toBe(409);
    mailReady = false;
    expect((await host("POST /api/camp/desk/people/:id/send", { again: true }, { id: gale })).status).toBe(503);
    expect((await call("POST /api/camp/code", { body: { email: "gale@example.test" } })).status).toBe(503);
    mailReady = true;
    expect(mail).toHaveLength(2);
  });

  it("leaves alone somebody who asked the village to stop, and still sends them a code they ask for", async () => {
    mail.length = 0;
    const id = await add({ name: "Stan Stopped", email: "stopped@example.test", decision: "invite" });
    expect((await host("POST /api/camp/desk/people/:id/send", {}, { id })).body).toMatchObject({ code: "camp.stopped" });
    expect(mail).toHaveLength(0);
    await call("POST /api/camp/code", { jar: {}, body: { email: "stopped@example.test" } });
    expect(mail).toHaveLength(1);
    await host("DELETE /api/camp/desk/people/:id", {}, { id });
  });

  it("sends one email for two presses at once, and leaves the mark off when it could not go", async () => {
    mail.length = 0;
    mailFails = "rejected";
    expect((await host("POST /api/camp/desk/people/:id/send", {}, { id: finn })).status).toBe(502);
    expect((await call("GET /api/camp/desk", { as: HOST })).body.people.find((p: any) => p.id === finn)).toMatchObject({ emailed: false, emailedBy: null });
    mailFails = "";
    mailSlow = 60;
    const both = await Promise.all([1, 2, 3].map(() => host("POST /api/camp/desk/people/:id/send", {}, { id: finn })));
    mailSlow = 0;
    expect(both.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(mail.map((m) => m.to)).toEqual([["finn@example.test"]]);
  });

  it("never writes twice to somebody the provider gave no answer for, unless a host asks for it", async () => {
    mail.length = 0;
    const id = await add({ name: "Lost Answer", email: "lost@example.test", decision: "invite" });
    const send = (b: object = {}) => host("POST /api/camp/desk/people/:id/send", b, { id });
    mailFails = "failed";
    expect(await send()).toMatchObject({ status: 409, body: { code: "camp.sendUnsure" } });
    mailFails = "";
    await pool.query("UPDATE camp_people SET email_try_at = DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 45 SECOND) WHERE id = ?", [id]); // module-review-ok: ageing a row in the scratch schema this suite provisioned
    expect(await send(), "before the desk says it is in doubt, too").toMatchObject({ status: 409, body: { code: "camp.sendUnsure" } });
    expect(mail).toHaveLength(0);
    expect((await send({ again: true })).status).toBe(200);
    expect(mail).toHaveLength(1);
    await host("DELETE /api/camp/desk/people/:id", {}, { id });
  });

  it("sends the email that was read, or none", async () => {
    mail.length = 0;
    const id = await add({ name: "Read First", email: "read@example.test", decision: "invite" });
    const { subject, message } = (await call("GET /api/camp/desk", { as: HOST })).body.desk;
    for (const read of [{ subject, message: `${message} ` }, { subject: "Another", message }]) expect(await host("POST /api/camp/desk/people/:id/send", { again: false, ...read }, { id })).toMatchObject({ status: 409, body: { code: "camp.emailMoved" } });
    expect(mail).toHaveLength(0);
    expect((await host("POST /api/camp/desk/people/:id/send", { again: false, subject, message }, { id })).status).toBe(200);
    expect(mail).toHaveLength(1);
    await host("DELETE /api/camp/desk/people/:id", {}, { id });
  });

  it("sends a guest's reply where the hosts read it", async () => {
    mail.length = 0;
    await host("PUT /api/camp/desk/settings", { desk: { replyTo: " Hosts@Example.test " } });
    await pool.query("UPDATE camp_people SET emailed_at = DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 HOUR) WHERE id = ?", [finn]); // module-review-ok: ageing a row in the scratch schema this suite provisioned
    expect((await host("POST /api/camp/desk/people/:id/send", { again: true }, { id: finn })).status).toBe(200);
    expect(mail[0]).toMatchObject({ to: ["finn@example.test"], replyTo: "hosts@example.test" });
  });

  it("says it does not know when a send was started and never confirmed, and lets a host send again", async () => {
    mail.length = 0;
    const row = async () => (await call("GET /api/camp/desk", { as: HOST })).body.people.find((p: any) => p.id === finn);
    const stopped = () => pool.query("UPDATE camp_people SET emailed = 0, emailed_at = NULL, email_try_at = DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 10 MINUTE) WHERE id = ?", [finn]); // module-review-ok: a server that stopped mid-send, written into the scratch schema this suite provisioned
    expect(await row(), "a send that finished is known").toMatchObject({ emailed: true, emailUnsure: false });
    await stopped();
    expect(await row()).toMatchObject({ emailed: false, emailUnsure: true });
    expect(await host("POST /api/camp/desk/people/:id/send", {}, { id: finn }), "a first send is never a second one").toMatchObject({ status: 409, body: { code: "camp.sendUnsure" } });
    expect(mail).toHaveLength(0);
    expect((await host("POST /api/camp/desk/people/:id/send", { again: true }, { id: finn })).status).toBe(200);
    expect(mail).toHaveLength(1);
    expect(await row()).toMatchObject({ emailed: true, emailedBy: "u-host", emailUnsure: false });
    await stopped();
    await host("PATCH /api/camp/desk/people/:id", { emailed: true }, { id: finn });
    expect(await row(), "a host who asked them can say so").toMatchObject({ emailed: true, emailUnsure: false });
  });

  it("brings a list in without writing over what the desk has", async () => {
    const r = await host("POST /api/camp/desk/import", { list: "Gale Winds, other@example.test\nMay Be, may@example.test\nNew Person, new@example.test" });
    expect(r.body).toMatchObject({ added: 1, updated: 1 });
    const priv = (await host("GET /api/camp/desk/private")).body.people;
    expect(priv.find((p: any) => p.id === gale).email).toBe("gale@example.test");
    expect(priv.find((p: any) => p.id === maybe).email).toBe("may@example.test");
  });

  it("fills an empty camp from one file, and never writes over what the desk has", async () => {
    const file = { words: { purpose: "Something else", contact: "Nia" }, desk: { subject: "Other", shortText: "Hi {name}" }, plan: [{ day: DAYS[0], text: "Arrive" }], answers: [{ text: "what do i bring?", answer: "No" }, { text: "Is there wifi?", answer: "Yes", shown: true }], blocks: [{ day: DAYS[0], start: "9:00", end: "10:00", title: "Not added: times exist" }], people: [{ name: "Filed Person", decision: "invite" }] };
    expect((await host("POST /api/camp/desk/import", { list: JSON.stringify(file) })).body).toMatchObject({ added: 1, filled: 4 });
    const desk = (await call("GET /api/camp/desk", { as: HOST })).body;
    expect([desk.words.purpose, desk.words.contact, desk.desk.subject, desk.desk.shortText]).toEqual(["To meet.", "Nia", "Come along", "Hi {name}"]);
    expect(desk.answers.map((x: any) => x.answer).sort()).toEqual(["Boots", "SECRET BUDGET", "Yes"]);
    expect(desk.blocks.some((b: any) => b.title.startsWith("Not added"))).toBe(false);
    expect((await host("POST /api/camp/desk/import", { list: JSON.stringify(file) })).body, "twice changes nothing").toMatchObject({ added: 0, filled: 0 });
  });

  it("closes the page the moment a yes is taken back", async () => {
    const jar = await enter(finn);
    await call("PUT /api/camp/me/rsvp", { jar, body: { days: DAYS, shareName: true } });
    const g = await enter(gale);
    const more = await choir(9);
    const named = async () => { const v = (await call("GET /api/camp/me", { jar: g })).body; return [v.guests.some((x: any) => x.name === "Finn"), v.perDay[DAYS[0]]]; };
    expect(await named()).toEqual([true, 2]);
    await host("PATCH /api/camp/desk/people/:id", { decision: "" }, { id: finn });
    expect((await call("GET /api/camp/me", { jar })).status, "back to undecided is out too").toBe(401);
    expect(await named(), "and nobody else sees or counts them").toEqual([false, 0]);
    await host("PATCH /api/camp/desk/people/:id", { decision: "wait" }, { id: finn });
    expect((await call("GET /api/camp/me", { jar })).status).toBe(401);
    expect((await call("PUT /api/camp/me/rsvp", { jar, body: { days: DAYS } })).status).toBe(401);
    await host("PATCH /api/camp/desk/people/:id", { decision: "invite" }, { id: finn });
    expect((await call("GET /api/camp/me", { jar })).status).toBe(200);
    await host("DELETE /api/camp/desk/people/:id", {}, { id: more });
  });

  it("holds every door that writes or mails to a budget", async () => {
    for (const [bucket, route] of [["camp-enter", "POST /api/camp/enter"], ["camp-code", "POST /api/camp/code"], ["camp-code-check", "POST /api/camp/code/check"]] as const) {
      limited.add(bucket);
      expect((await call(route, { body: { email: "gale@example.test", code: "123456", key: "x" } })).status, route).toBe(429);
    }
    limited.add("camp-guest");
    expect((await call("PUT /api/camp/me/rsvp", { jar: await (async () => { limited.delete("camp-enter"); return enter(gale); })(), body: {} })).status).toBe(429);
    limited.clear();
  });

  it("clears the practical answers at a guest's word and 30 days after the camp", async () => {
    const jar = await enter(gale);
    await call("DELETE /api/camp/me/practical", { jar });
    expect((await call("GET /api/camp/me", { jar })).body.me.rsvp).toMatchObject({ food: "", forHosts: "", shareName: false, days: DAYS.slice(1, 4) });
    await call("PUT /api/camp/me/rsvp", { jar, body: { food: "No nuts", whatsapp: "+506" } });
    expect(await sweepCamp(pool), "a camp still ahead is left alone").toBe(0);
    const camp = (await repo.currentCamp(pool))!;
    // Forty days back: past the practical answers' thirty, and short of the list's own ninety.
    const back = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
    await repo.updateCamp(pool, camp.id, { ...camp, startsOn: back(44), endsOn: back(40) });
    expect(await sweepCamp(pool)).toBeGreaterThan(0);
    expect((await repo.personById(pool, camp.id, gale))!).toMatchObject({ food: "", whatsapp: "", days: DAYS.slice(1, 4) });
    expect(await sweepCamp(pool), "once is enough").toBe(0);
    await call("PUT /api/camp/me/rsvp", { jar, body: { food: "Written late" } });
    expect(await sweepCamp(pool), "an answer written after the clearing goes too").toBeGreaterThan(0);
    expect((await repo.personById(pool, camp.id, gale))!.food).toBe("");
    await repo.updateCamp(pool, camp.id, camp);
  });

  it("forgets a person and keeps what they gave the camp, with no name on it", async () => {
    const mine = await exportCampPerson(pool, { id: "u-none", email: "gale@example.test", emailVerifiedAt: "2026-01-01" });
    expect(mine[0]).toMatchObject({ name: "Gale Winds", offers: ["Seed swap"] });
    expect(JSON.stringify(mine)).not.toMatch(/SECRET|decision/);
    expect(await forgetCampPerson(pool, { emailKey: "gale@example.test" })).toBe(1);
    expect(await forgetCampPerson(pool, { emailKey: "gale@example.test" }), "twice is safe").toBe(0);
    await forgetCampPerson(pool, { userId: "u-host" });
    const desk = (await call("GET /api/camp/desk", { as: HOST })).body;
    expect(desk.people.some((p: any) => p.name === "Gale Winds")).toBe(false);
    expect(desk.offers.find((o: any) => o.title === "Seed swap")).toMatchObject({ by: "", mine: false });
    expect(desk.feedback.map((f: any) => f.text)).toEqual(["Longer lunches please"]);
    expect(desk.harvest[0]).toMatchObject({ learned: "The creek floods", by: "" });
    expect(JSON.stringify([desk.people, desk.votes])).not.toContain("u-host");
  });

  it("clears the guest list, its votes and notes, and words to the hosts 90 days after the camp, and keeps the harvest", async () => {
    const camp = (await repo.currentCamp(pool))!;
    const id = await add({ name: "Last Guest", email: "last@example.test", decision: "invite", note: "A note" });
    await call("PUT /api/camp/desk/people/:id/vote", { as: PLANNER, params: { id }, body: { vote: "up" } });
    const jar = await enter(id);
    await call("POST /api/camp/feedback", { jar, body: { text: "For the hosts alone", open: false } });
    await call("POST /api/camp/feedback", { jar, body: { text: "For everyone", open: true } });
    await call("POST /api/camp/offers", { jar, body: { title: "Bread at dawn" } });
    const endedDaysAgo = (n: number) => pool.query("UPDATE camps SET starts_on = DATE_SUB(CURRENT_DATE, INTERVAL ? DAY), ends_on = DATE_SUB(CURRENT_DATE, INTERVAL ? DAY) WHERE id = ?", [n + 4, n, camp.id]); // module-review-ok: moving a camp into the past in the scratch schema this suite provisioned
    await repo.updateCamp(pool, camp.id, { ...camp, desk: { ...camp.desk, replyTo: "hosts@example.test", leads: ["Nia"] }, words: { ...camp.words, contact: "Nia, +000", whatsapp: "+000 0000 0000", email: "nia@example.test" } });
    await endedDaysAgo(90);
    await sweepCamp(pool);
    expect(await repo.personById(pool, camp.id, id), "day 90 itself is still kept").not.toBeNull();
    await endedDaysAgo(91);
    expect(await sweepCamp(pool)).toBeGreaterThan(0);
    expect(await repo.peopleOf(pool, camp.id)).toEqual([]);
    expect(await repo.votesOf(pool, camp.id)).toEqual([]);
    expect((await call("GET /api/camp/me", { jar })).status, "their device is out with them").toBe(401);
    const after = (await repo.currentCamp(pool))!;
    expect([after.desk.replyTo, after.desk.leads, after.words.contact, after.words.whatsapp, after.words.email], "and the hosts' own details").toEqual(["", [], "", "", ""]);
    const left = (await call("GET /api/camp/desk", { as: HOST })).body;
    expect(left.feedback.map((f: any) => f.text)).toContain("For everyone");
    expect(JSON.stringify(left)).not.toMatch(/For the hosts alone|Last Guest|A note/);
    expect(left.offers.find((o: any) => o.title === "Bread at dawn")).toMatchObject({ by: "" });
    expect(await sweepCamp(pool), "once is enough").toBe(0);
    await repo.updateCamp(pool, camp.id, camp);
  });

  it("starts one camp, however many press at once, once the last has ended", async () => {
    const camp = (await repo.currentCamp(pool))!;
    await repo.updateCamp(pool, camp.id, { ...camp, startsOn: inDays(-9), endsOn: inDays(-5) });
    const next = { title: "Next Camp", startsOn: DAYS[0], endsOn: DAYS[4] };
    const both = await Promise.all([1, 2, 3].map(() => host("POST /api/camp/desk/start", next)));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect((await call("GET /api/camp/desk", { as: HOST })).body).toMatchObject({ title: "Next Camp", people: [] });
  });

  it("knows the newest camp among several made in one second", async () => {
    const { words, desk, startsOn, endsOn } = (await repo.currentCamp(pool))!;
    const before = (await repo.currentCamp(pool))!.id;
    const made = ["zz", "mm", "aa"].map((n) => `camp-${n}-one-second`);
    for (const id of made) {
      await repo.insertCamp(pool, { id, title: id, startsOn, endsOn, words, desk, by: "" });
      expect((await repo.currentCamp(pool))!.id).toBe(id);
    }
    await pool.query("DELETE FROM camps WHERE id IN (?)", [made]); // module-review-ok: clearing three camps from the scratch schema this suite provisioned
    expect((await repo.currentCamp(pool))!.id).toBe(before);
  });

  it("starts it on the one connection that holds the turn, so nobody waiting can stall the village", async () => {
    const one = testPool(testDb!, { connectionLimit: 1 });
    try {
      expect(await repo.alone(one, "start", async (db) => !!(await repo.currentCamp(db)))).toBe(true);
    } finally {
      await one.end();
    }
  });

  it("clears the hosts' details at the ninety days when nobody is left on the list", async () => {
    const camp = (await repo.currentCamp(pool))!;
    await repo.updateCamp(pool, camp.id, { ...camp, startsOn: inDays(-104), endsOn: inDays(-100), desk: { ...camp.desk, replyTo: "hosts@example.test", leads: ["Nia"] }, words: { ...camp.words, contact: "Nia, +000", purpose: "To plan." } });
    await sweepCamp(pool);
    const after = (await repo.currentCamp(pool))!;
    expect([after.desk.replyTo, after.desk.leads, after.words.contact, after.words.purpose]).toEqual(["", [], "", "To plan."]);
    // One button's address is a host's own detail too, and is enough to be cleared for.
    for (const k of ["whatsapp", "email"] as const) {
      await repo.updateCamp(pool, camp.id, { ...after, words: { ...after.words, [k]: k === "email" ? "nia@example.test" : "+000 0000 0000" } });
      await sweepCamp(pool);
      expect((await repo.currentCamp(pool))!.words[k], k).toBe("");
    }
    expect(await repo.campsToClear(pool, 90), "and there is nothing left to clear").toEqual([]);
    await repo.openJoin(pool, camp.id, "left-open");
    expect(await repo.campsToClear(pool, 90), "but for a link that was left open").toEqual([camp.id]);
    await sweepCamp(pool);
    expect([(await repo.currentCamp(pool))!.join, await repo.campsToClear(pool, 90)]).toEqual(["", []]);
  });

  it("is mounted behind its module's gate", () => {
    const mounts: string[] = [];
    register({ get: () => 0, post: () => 0, put: () => 0, patch: () => 0, delete: () => 0, use: (p: string) => mounts.push(p) } as any, {} as any);
    expect(mounts).toEqual(["/api/camp"]);
  });
});
