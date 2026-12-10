/**
 * JOINING THE WAITLIST SENDS A CONFIRMATION (rehearsal village, finding 17, 10 Dec 2026). Before, a sign-up sent
 * nothing in either language. Pinned here, over real HTTP, the real post office with a capturing transport and a
 * scratch schema:
 *   - one letter, to the address that joined and nobody else, naming the role, in the language it joined in
 *   - ticked: "we will write when it opens"; unticked: "this is the only letter", and the link to the roles
 *   - its link off the waitlist resolves to the waitlist's own removal page
 *   - the same press twice the same day is one letter
 *   - the answer is the same `{ ok: true }` whether or not the letter went
 * Control: without the post office (`joinedLetter` absent) nothing is sent, which is the route as it was.
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { addChange, createDraft, publishDraft } from "../lib/orgDrafts";
import { drain, type CommsMode, type PostOfficeDeps } from "../lib/comms/postOffice";
import type { TransportMessage } from "../lib/comms/transport";
import { createPermissionFor, suppressionsPortFor } from "../lib/comms/permissions";
import { registerAction, resolveActionLink } from "../lib/comms/actions";
import { sourceHash } from "../repos/contentTranslations";
import { waitlistRemoveAction } from "./roleWaitlistLetters";
import { registerRoleWaitlistRoutes } from "./roleWaitlist";

const configured = testDbConfigured();
const ORIGIN = "https://village.example.test";
const LIVE: CommsMode = { lifecycle: "members", paused: false, rehearsalTo: [] };

let db: TestDb;
let pool: mysql.Pool;
let server: http.Server;
let base = "";
let plain = "";
const provider: TransportMessage[] = [];

const office: PostOfficeDeps = {
  getPool: () => pool,
  transport: { name: "resend", send: async (m) => (provider.push(m), { ok: true, providerId: `prov_${provider.length}` }) },
  sender: () => "Village <hello@village.example.test>",
  hasApiKey: () => true,
  origin: () => ORIGIN,
  mode: async () => LIVE,
  dial: () => 1000,
  permissionFor: createPermissionFor({ getPool: () => pool, members: { byId: async () => null } as any, suppressions: suppressionsPortFor(() => pool) } as any),
};

async function listen(app: express.Express): Promise<{ server: http.Server; url: string }> {
  const s = http.createServer(app);
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
  const addr = s.address();
  if (!addr || typeof addr === "string") throw new Error("no port");
  return { server: s, url: `http://127.0.0.1:${addr.port}` };
}

async function join(at: string, body: Record<string, unknown>, headers: Record<string, string> = {}) {
  const r = await fetch(`${at}/api/roles/waitlist`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }); // module-review-ok: the test client dialling its own server on localhost
  await drain(office);
  return { status: r.status, json: await r.json().catch(() => null) };
}

describe.skipIf(!configured)("joining the waitlist sends one confirmation to the address that joined", () => {
  let other: http.Server;
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const made = await createDraft(pool, { title: "Seed", createdBy: "admin-1", sourceKind: "human", openCap: null });
    if (!made.ok) throw new Error(made.error);
    await addChange(pool, made.id, { op: "create_circle", orgRoleId: "circle:wj-circle", payload: { name: "Joined Circle" } });
    await addChange(pool, made.id, { op: "create_seat", orgRoleId: "wj-soon", payload: { name: "Advisor", circleId: "wj-circle", aim: "Advise" } });
    const pub = await publishDraft(pool, made.id, "admin-1", null);
    if (!pub.ok) throw new Error(pub.error);
    await pool.query("UPDATE org_roles SET coming_soon = 1 WHERE id = 'wj-soon'"); // module-review-ok: the role the case signs up for is coming soon
    registerAction(waitlistRemoveAction({ getPool: () => pool }));
    const gate = { authedUser: async () => null, isAdmin: async () => false, getPool: () => pool, overLimit: async () => false };
    const app = express();
    app.use(express.json());
    registerRoleWaitlistRoutes(app, { ...gate, joinedLetter: { postOffice: office, villageName: () => "Test Village" } });
    ({ server, url: base } = await listen(app));
    const bare = express();
    bare.use(express.json());
    registerRoleWaitlistRoutes(bare, gate);
    ({ server: other, url: plain } = await listen(bare));
  });
  beforeEach(() => {
    provider.length = 0;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await new Promise<void>((resolve) => other?.close(() => resolve()));
    await pool?.end();
    await db?.drop();
  });

  it("ticked, in English: names the role, promises the letter when it opens, and carries the link off the list", async () => {
    const r = await join(base, { email: "Ana@Example.org", roleIds: ["wj-soon"], consent: true, locale: "en" });
    expect(r).toEqual({ status: 200, json: { ok: true } });
    expect(provider).toHaveLength(1);
    const m = provider[0] as any;
    expect(m.to).toContain("ana@example.org");
    expect(m.subject).toBe("You are on the waitlist for Advisor");
    expect(m.text).toContain("You joined Test Village's waitlist for Advisor.");
    expect(m.text).toContain("so we will write to this address then.");
    const link = String(m.text).match(/https:\/\/village\.example\.test\/email\/a\?t=[^\s)\]]+/)?.[0];
    expect(link, "the letter carries the link off the list").toBeTruthy();
    expect(resolveActionLink(new URL(link!).searchParams.get("t")!)?.purpose).toBe("waitlist_remove");
    // The same press again the same day is one letter.
    await join(base, { email: "ana@example.org", roleIds: ["wj-soon"], consent: true, locale: "en" });
    expect(provider).toHaveLength(1);
  });

  it("unticked, in Spanish by the browser: usted, the role, the only letter, and where to look", async () => {
    await pool.query( // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      "INSERT INTO content_translations (kind, ref_key, field, locale, text, source_hash, status) VALUES ('role_card', 'wj-soon', 'name', 'es', 'Asesor', ?, 'approved')", // module-review-ok: an accepted Spanish name for the role
      [sourceHash("Advisor")],
    );
    const r = await join(base, { email: "bea@example.org", roleIds: ["wj-soon"] }, { "accept-language": "es-CR,es;q=0.9" });
    expect(r.status).toBe(200);
    expect(provider).toHaveLength(1);
    const m = provider[0] as any;
    expect(m.subject).toBe("Está en la lista de espera para Asesor");
    expect(m.text).toContain("Se unió a la lista de espera de Test Village para Asesor.");
    expect(m.text).toContain("esta es la única carta que le enviamos");
    expect(m.text).toContain(`${ORIGIN}/roles`);
    expect(m.text).not.toContain("Advisor");
  });

  it("CONTROL: the route without the post office sends nothing, and answers the same", async () => {
    const r = await join(plain, { email: "cy@example.org", roleIds: ["wj-soon"], consent: true });
    expect(r).toEqual({ status: 200, json: { ok: true } });
    expect(provider).toHaveLength(0);
  });
});
