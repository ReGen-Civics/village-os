/**
 * A BUILDER'S MEASURE, ITS BEFORE AND AFTER PICTURES, AND A PERSON'S WORD ON THEM, ON A REAL SCHEMA
 * (docs/FIX_DESK_SPEC.md section 7b).
 *
 * Rye, 4 Dec 2026: "4. yes go with all of them" (before-and-after pictures on the card, so he can approve from the board
 * on his phone), and "4. yes to showing the images if possible or whatever the builder needs."
 *
 * Over real HTTP, the desk's routes (server/routes/fixDeskOrders.ts) and the board's (server/routes/feedback.ts) side by
 * side, with the migration applied:
 *
 *   - the measure: kept in its three columns as sent, never a size; a report without one leaves them;
 *   - attaching: only on an order the builder holds (control: the same upload lands after the claim); the type read
 *     from the bytes, never the name or the header; the metadata gone; a caption scrubbed and bounded; the label of the
 *     claim kept as who attached it; four at most, a fifth refused, six at once still four; replace by deleting;
 *   - where they live: the builders' own private folder, never the uploads volume, never the member's folder, and no
 *     route serves one to a builder or a member's picture from it;
 *   - the admin's read: admins only, the private headers, by both ids;
 *   - the review: a person's press only, a sentence with Not yet, only while it is being built, kept where the builder
 *     reads it and as a desk note; and it decides nothing else (control: every other column of the row is unchanged,
 *     and nobody is told).
 */
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const dials = new Map<string, string>();
vi.mock("../lib/variables", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/variables")>();
  return {
    ...real,
    boolVar: (key: string) => (dials.has(key) ? dials.get(key) === "true" : real.boolVar(key)),
    numberVar: (key: string) => (dials.has(key) ? Number(dials.get(key)) : real.numberVar(key)),
    stringVar: (key: string) => (dials.has(key) ? String(dials.get(key)) : real.stringVar(key)),
  };
});

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { register as registerDesk } from "./fixDeskOrders";
import { register as registerFeedback } from "./feedback";
import { feedbackShotsDir } from "../lib/feedback";
import { BUILDER_PICTURE_DIRNAME, builderPictureName, builderPicturesDir } from "../lib/fixDeskOrders";
import { EXIF_MARKER } from "../lib/uploads";

const configured = testDbConfigured();
if (!configured) console.warn("[fixDeskPictures.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const TOKEN = "p".repeat(20) + "0123456789abcdef0123456789abcdef";

describe.skipIf(!configured)("a builder's measure, pictures and the desk's word, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: ReturnType<express.Express["listen"]>;
  let base = "";
  const notices: any[] = [];
  const root = path.join(os.tmpdir(), `fixdesk-pictures-${process.pid}`);
  const uploadsDir = path.join(root, "uploads");
  const picturesDir = builderPicturesDir(uploadsDir);
  const shotsDir = feedbackShotsDir(uploadsDir);
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned, never a production table
  const sharp = async () => (await import("sharp")).default;
  const png = async (colour = "#336699"): Promise<Buffer> => (await sharp())({ create: { width: 8, height: 6, channels: 3, background: colour } }).png().toBuffer();

  /** The desk, as a builder holding the key calls it. */
  function desk(p: string, init: { method?: string; json?: unknown } = {}): Promise<Response> {
    const headers: Record<string, string> = { authorization: `Bearer ${TOKEN}`, "x-test-ip": "198.51.100.7" };
    if (init.json !== undefined) headers["content-type"] = "application/json";
    return fetch(`${base}${p}`, { method: init.method ?? "GET", headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }
  function attach(id: string, bytes: Buffer | string, fields: Record<string, string> = { which: "before" }, file = { name: "shot.png", type: "image/png" }): Promise<Response> {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    form.set("picture", new Blob([bytes], { type: file.type }), file.name);
    return fetch(`${base}/api/fix-desk/orders/${id}/pictures`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "x-test-ip": "198.51.100.7" }, body: form }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }
  /** The board, as a person signed in: "Bearer member-<id>"; an admin is anyone sending x-admin. */
  function board(p: string, init: { method?: string; as?: string; admin?: boolean; json?: unknown; connector?: boolean } = {}): Promise<Response> {
    const headers: Record<string, string> = {};
    if (init.as) headers.authorization = `Bearer member-${init.as}`;
    if (init.admin) headers["x-admin"] = "1";
    if (init.connector) headers["x-village-connector"] = "1";
    if (init.json !== undefined) headers["content-type"] = "application/json";
    return fetch(`${base}${p}`, { method: init.method ?? "GET", headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }
  const review = (id: string, json: unknown, as = "m-admin", extra: { connector?: boolean } = {}) => board(`/api/admin/feedback/${id}/review`, { method: "POST", as, admin: true, json, ...extra });

  let seq = 0;
  async function seed(o: Record<string, unknown> = {}): Promise<string> {
    seq++;
    const id = String(o.id ?? `fb-1764842500${String(seq).padStart(3, "0")}-p${seq}`);
    const r = { work_state: "claimed", claimed_by: "github:o/r#9", status: "planned", screenshot_file: null, picture_to_builders: 0, ...o } as Record<string, any>;
    await q(
      "INSERT INTO `feedback_items` (`id`,`kind`,`title`,`detail`,`page_url`,`submitted_by`,`fingerprint`,`status`,`judge_lane`,`work_state`,`work_brief`,`accepted_how`,`accepted_by`,`accepted_at`,`claimed_by`,`claimed_at`,`screenshot_file`,`picture_to_builders`) " +
        "VALUES (?, 'bug', 'Reporter words', 'Reporter detail', 'https://village.example/wall', 'm-ana', ?, ?, 'green', ?, 'The wall is empty\nDone looks like: cards show.', 'person', 'm-admin', NOW(), ?, NOW(), ?, ?)",
      [id, `fp-${id}`.slice(0, 64), r.status, r.work_state, r.claimed_by, r.screenshot_file, r.picture_to_builders],
    );
    return id;
  }
  const row = async (id: string) => (await q("SELECT * FROM `feedback_items` WHERE `id` = ?", [id]))[0];
  const pics = async (id: string) => q("SELECT * FROM `fix_desk_pictures` WHERE `feedback_id` = ? ORDER BY `created_at`, `id`", [id]);
  const order = async (id: string) => (await (await desk(`/api/fix-desk/orders/${id}`)).json()).order;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    for (const [id, role, agent] of [
      ["m-ana", "member", 0],
      ["m-admin", "admin", 0],
      ["m-bot", "founder", 1],
    ] as const) {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `is_agent`) VALUES (?,?,?,'x',?,?)", [id, `Name ${id}`, `${id}@examples.invalid`, role, agent]);
    }
    const app = express();
    app.use(express.json());
    registerDesk(app, { getPool: () => pool, overLimit: async () => false, clientIp: (req: any) => String(req.headers["x-test-ip"] ?? "203.0.113.9"), uploadsDir, deskToken: () => TOKEN });
    registerFeedback(app, {
      isAdmin: async (req: any) => req.headers["x-admin"] === "1",
      authedUser: async (req: any) => {
        const m = /^Bearer member-([\w-]+)$/.exec(String(req.headers.authorization ?? ""));
        if (!m) return null;
        return (await q("SELECT `id`, `role` FROM `users` WHERE `id` = ?", [m[1]]))[0] ?? null;
      },
      getPool: () => pool,
      notify: async (n: any) => {
        notices.push(n);
        return { inserted: true };
      },
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      projectName: () => "Hollow Oak",
      uploadsDir,
    } as never);
    await new Promise<void>((done) => {
      server = app.listen(0, "127.0.0.1", () => done());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 240_000);

  afterAll(async () => {
    await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
    await pool?.end();
    await db?.drop();
    fs.rmSync(root, { recursive: true, force: true });
  });

  beforeEach(async () => {
    notices.length = 0;
    dials.clear();
    dials.set("feedback.fix_desk", "true");
    await q("DELETE FROM `feedback_notes` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `feedback_items` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `fix_desk_pictures` WHERE `id` IS NOT NULL");
    fs.rmSync(root, { recursive: true, force: true });
  });

  describe("the measure", () => {
    const report = (id: string, json: unknown) => desk(`/api/fix-desk/orders/${id}/report`, { method: "POST", json });

    it("keeps files, lines and migration as sent with in_review, and works out no size", async () => {
      const id = await seed();
      const r = await report(id, { state: "in_review", ref: "o/r#12", measure: { files: 3, lines: 48, migration: true } });
      expect(r.status).toBe(200);
      const after = await row(id);
      expect([after.work_state, after.work_ref, after.fix_files, after.fix_lines, after.fix_migration, after.size, after.size_by]).toEqual(["in_review", "o/r#12", 3, 48, 1, null, null]);
    });

    it("a report without one is as it always was, and leaves an earlier measure where it is", async () => {
      const id = await seed();
      expect((await report(id, { state: "in_review", ref: "o/r#12" })).status).toBe(200);
      expect([(await row(id)).fix_files, (await row(id)).fix_lines, (await row(id)).fix_migration]).toEqual([null, null, null]);
      await report(id, { state: "in_review", ref: "o/r#12", measure: { files: 2, lines: 10, migration: false } });
      expect((await report(id, { state: "in_review", ref: "o/r#13" })).status).toBe(200);
      expect([(await row(id)).work_ref, (await row(id)).fix_files, (await row(id)).fix_migration]).toEqual(["o/r#13", 2, 0]);
    });

    it("refuses a measure it cannot read, and one sent with another report, before anything moves", async () => {
      const id = await seed();
      const bad = await report(id, { state: "in_review", ref: "o/r#1", measure: { files: -2, lines: 1, migration: false } });
      expect(bad.status).toBe(400);
      expect((await bad.json()).error).toBe("measure_unreadable");
      const other = await report(id, { state: "released", measure: { files: 1, lines: 1, migration: false } });
      expect(other.status).toBe(400);
      expect((await other.json()).error).toBe("measure_in_review_only");
      expect([(await row(id)).work_state, (await row(id)).fix_files]).toEqual(["claimed", null]);
    });
  });

  describe("attaching a picture", () => {
    it("lands only on an order the builder holds: refused while queued, and the same upload lands once it is claimed (the control)", async () => {
      const id = await seed({ work_state: "queued", claimed_by: null });
      const bytes = await png();
      const refused = await attach(id, bytes);
      expect(refused.status).toBe(409);
      expect((await refused.json()).error).toBe("claim_first");
      expect(await pics(id)).toEqual([]);
      expect((await desk(`/api/fix-desk/orders/${id}/claim`, { method: "POST", json: { by: "local:rye" } })).status).toBe(200);
      const landed = await attach(id, bytes);
      expect(landed.status).toBe(200);
      expect((await pics(id)).map((p: any) => p.attached_by)).toEqual(["local:rye"]);
    });

    it("lands on an order in review too, and never on one that went back to the Fire", async () => {
      const review = await seed({ work_state: "in_review" });
      expect((await attach(review, await png())).status).toBe(200);
      const gone = await seed({ work_state: "gave_up", status: "seen", claimed_by: null });
      expect((await attach(gone, await png())).status).toBe(404);
    });

    it("stores it in the builders' own private folder, under a strict name, never the uploads volume or the member's folder", async () => {
      const id = await seed();
      const r = await attach(id, await png(), { which: "after", caption: "The wall after the fix" });
      expect(r.status).toBe(200);
      const body = await r.json();
      expect(body.picture).toEqual({ id: expect.stringMatching(/^fdp-/), which: "after", caption: "The wall after the fix" });
      const [p] = await pics(id);
      expect(builderPictureName(p.file_name)).toBe(p.file_name);
      expect(p.file_name).toMatch(/^fixdeskpic-\d+-[a-z0-9]{8}\.png$/);
      expect(fs.existsSync(path.join(picturesDir, p.file_name))).toBe(true);
      expect(path.basename(picturesDir)).toBe(BUILDER_PICTURE_DIRNAME);
      expect(picturesDir).not.toBe(shotsDir);
      expect(fs.existsSync(path.join(uploadsDir, p.file_name))).toBe(false);
      expect(fs.existsSync(path.join(shotsDir, p.file_name))).toBe(false);
      // The order lists it by id, which and caption. The stored name never reaches a builder.
      const o = await order(id);
      expect(o.pictures).toEqual([{ id: p.id, which: "after", caption: "The wall after the fix" }]);
      expect(JSON.stringify(o)).not.toContain(p.file_name);
    });

    it("reads the type from the bytes: a PNG sent as a JPEG is kept as a PNG, and an SVG or a text file sent as a PNG is refused", async () => {
      const id = await seed();
      expect((await attach(id, await png(), { which: "before" }, { name: "photo.jpg", type: "image/jpeg" })).status).toBe(200);
      expect((await pics(id))[0].file_name).toMatch(/\.png$/);
      for (const [bytes, name] of [
        ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "x.svg"],
        ["just some words", "x.png"],
        ['<?xml version="1.0"?><svg/>', "x.png"],
      ] as const) {
        const r = await attach(id, bytes, { which: "after" }, { name, type: "image/png" });
        expect(r.status, name).toBe(400);
        expect((await r.json()).error, name).toBe("not_a_picture");
      }
      expect(await pics(id)).toHaveLength(1);
    });

    it("takes the metadata off: a JPEG carrying a name in its EXIF is kept without it", async () => {
      const id = await seed();
      const tagged = await (await sharp())({ create: { width: 8, height: 8, channels: 3, background: "#aa3300" } })
        .withMetadata({ exif: { IFD0: { Artist: "Ana Realname", Copyright: "Ana Realname" } } })
        .jpeg()
        .toBuffer();
      expect(tagged.toString("binary")).toContain(EXIF_MARKER);
      expect((await attach(id, tagged, { which: "before" }, { name: "a.jpg", type: "image/jpeg" })).status).toBe(200);
      const [p] = await pics(id);
      const kept = fs.readFileSync(path.join(picturesDir, p.file_name));
      expect(kept.toString("binary")).not.toContain(EXIF_MARKER);
      expect(kept.toString("binary")).not.toContain("Ana Realname");
    });

    it("scrubs and bounds a hostile caption: no address, no phone number, no control characters, one line, 200 at most", async () => {
      const id = await seed();
      const caption = `Ana's page <b>bold</b>\u0000\u001b[31m mail ana@example.org or call 555-123-4567\nsecond line ${"x".repeat(400)}`;
      expect((await attach(id, await png(), { which: "after", caption })).status).toBe(200);
      const [p] = await pics(id);
      expect(p.caption.length).toBeLessThanOrEqual(200);
      expect(p.caption).not.toContain("ana@example.org");
      expect(p.caption).not.toContain("555-123-4567");
      expect(p.caption).not.toMatch(/[\u0000-\u001f]/);
      expect(p.caption.startsWith("Ana's page <b>bold</b>")).toBe(true);
    });

    it("needs before or after", async () => {
      const id = await seed();
      const r = await attach(id, await png(), { which: "during" });
      expect(r.status).toBe(400);
      expect((await r.json()).error).toBe("which_required");
    });

    it("holds four at most: a fifth is refused in plain words, and deleting one makes room", async () => {
      const id = await seed();
      for (let i = 0; i < 4; i++) expect((await attach(id, await png())).status).toBe(200);
      const fifth = await attach(id, await png(), { which: "after" });
      expect(fifth.status).toBe(409);
      const said = await fifth.json();
      expect(said.error).toBe("pictures_full");
      expect(said.whatToDo).toMatch(/detach/);
      const first = (await pics(id))[0];
      const off = await desk(`/api/fix-desk/orders/${id}/pictures/${first.id}`, { method: "DELETE" });
      expect(off.status).toBe(200);
      expect(fs.existsSync(path.join(picturesDir, first.file_name))).toBe(false);
      expect((await attach(id, await png(), { which: "after" })).status).toBe(200);
      expect((await pics(id)).map((p: any) => p.which)).toEqual(["before", "before", "before", "after"]);
    });

    it("six uploads at once still keep four: the order's row is locked while they are counted", async () => {
      const id = await seed();
      const bytes = await png();
      const answers = await Promise.all(Array.from({ length: 6 }, () => attach(id, bytes)));
      expect(answers.map((a) => a.status).sort()).toEqual([200, 200, 200, 200, 409, 409]);
      expect(await pics(id)).toHaveLength(4);
      expect(fs.readdirSync(picturesDir)).toHaveLength(4);
    });

    it("a picture is taken off only through its own order, and only while the order is held", async () => {
      const a = await seed();
      const b = await seed();
      await attach(a, await png());
      const [p] = await pics(a);
      expect((await desk(`/api/fix-desk/orders/${b}/pictures/${p.id}`, { method: "DELETE" })).status).toBe(404);
      expect(await pics(a)).toHaveLength(1);
      await q("UPDATE `feedback_items` SET `work_state` = 'queued', `claimed_by` = NULL WHERE `id` = ?", [a]);
      expect((await desk(`/api/fix-desk/orders/${a}/pictures/${p.id}`, { method: "DELETE" })).status).toBe(409);
      expect(await pics(a)).toHaveLength(1);
    });
  });

  describe("who can read a builder's picture", () => {
    it("no desk route serves one back, and the member's picture route never serves one", async () => {
      const id = await seed({ picture_to_builders: 1 });
      dials.set("feedback.builders_see_pictures", "true");
      await attach(id, await png());
      const [p] = await pics(id);
      // The member's picture route answers for the member's picture only, and this report has none.
      expect((await desk(`/api/fix-desk/orders/${id}/picture`)).status).toBe(404);
      expect((await desk(`/api/fix-desk/orders/${id}/pictures/${p.id}`)).status).toBe(404);
      expect((await desk(`/api/fix-desk/orders/${id}`)).status).toBe(200);
      // And the admin's screenshot route (the member's picture) does not reach it either.
      expect((await board(`/api/admin/feedback/${id}/screenshot`, { admin: true })).status).toBe(404);
    });

    it("serves it to an admin alone, with the private headers, and only through its own report", async () => {
      const id = await seed();
      const other = await seed();
      await attach(id, await png(), { which: "after", caption: "after" });
      const [p] = await pics(id);
      expect((await board(`/api/admin/feedback/${id}/pictures/${p.id}`)).status).toBe(401);
      expect((await board(`/api/admin/feedback/${id}/pictures/${p.id}`, { as: "m-ana" })).status).toBe(401);
      expect((await board(`/api/admin/feedback/${id}/pictures`, { as: "m-ana" })).status).toBe(401);
      const r = await board(`/api/admin/feedback/${id}/pictures/${p.id}`, { admin: true });
      expect(r.status).toBe(200);
      expect(r.redirected).toBe(false);
      expect(r.headers.get("content-type")).toBe("image/png");
      expect(r.headers.get("cache-control")).toBe("private, no-store");
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
      expect(r.headers.get("content-security-policy")).toContain("sandbox");
      expect(Buffer.from(await r.arrayBuffer()).equals(fs.readFileSync(path.join(picturesDir, p.file_name)))).toBe(true);
      expect((await board(`/api/admin/feedback/${other}/pictures/${p.id}`, { admin: true })).status).toBe(404);
      const list = await (await board(`/api/admin/feedback/${id}/pictures`, { admin: true })).json();
      expect(list).toEqual({ pictures: [{ id: p.id, which: "after", caption: "after", attachedBy: "github:o/r#9", at: expect.any(String) }], review: null });
    });
  });

  describe("the desk's word on the pictures (POST /api/admin/feedback/:id/review)", () => {
    it("is a person's press: a stranger, a member, an agent's account and the connector are refused, and nothing is kept", async () => {
      const id = await seed();
      expect((await board(`/api/admin/feedback/${id}/review`, { method: "POST", json: { verdict: "looks_right" } })).status).toBe(401);
      expect((await board(`/api/admin/feedback/${id}/review`, { method: "POST", as: "m-ana", json: { verdict: "looks_right" } })).status).toBe(401);
      const bot = await review(id, { verdict: "looks_right" }, "m-bot");
      expect([bot.status, (await bot.json()).reason]).toEqual([403, "agent_account"]);
      const via = await review(id, { verdict: "looks_right" }, "m-admin", { connector: true });
      expect([via.status, (await via.json()).reason]).toEqual([403, "connector"]);
      expect((await row(id)).desk_review).toBeNull();
    });

    it("Not yet needs one sentence; an unknown verdict is refused; a report not being built is refused", async () => {
      const id = await seed();
      const bare = await review(id, { verdict: "not_yet" });
      expect([bare.status, (await bare.json()).reason]).toEqual([400, "note_needed"]);
      expect((await review(id, { verdict: "ship_it" })).status).toBe(400);
      const waiting = await seed({ work_state: "queued", claimed_by: null });
      const w = await review(waiting, { verdict: "looks_right" });
      expect([w.status, (await w.json()).reason]).toEqual([409, "not_building"]);
      expect((await review("fb-nobody", { verdict: "looks_right" })).status).toBe(404);
      expect((await row(id)).desk_review).toBeNull();
    });

    it("keeps the verdict and the sentence, answers what it kept, writes a desk note, and the builder reads it on its order", async () => {
      const id = await seed();
      await attach(id, await png());
      const r = await review(id, { verdict: "not_yet", note: "  The after picture still shows the empty wall.\n  " });
      expect(r.status).toBe(200);
      const body = await r.json();
      expect(body).toEqual({ success: true, noted: true, review: { verdict: "not_yet", note: "The after picture still shows the empty wall.", at: expect.any(String) } });
      const stored = await row(id);
      expect([stored.desk_review, stored.desk_review_note]).toEqual(["not_yet", "The after picture still shows the empty wall."]);
      expect(stored.desk_review_at).not.toBeNull();
      const notes = await q("SELECT `author_kind`, `author_id`, `body` FROM `feedback_notes` WHERE `feedback_id` = ?", [id]);
      expect(notes).toEqual([{ author_kind: "desk", author_id: "m-admin", body: "Looked at the builder's before and after pictures: not yet. The after picture still shows the empty wall." }]);
      const o = await order(id);
      expect(o.deskReview).toEqual({ verdict: "not_yet", note: "The after picture still shows the empty wall.", at: expect.any(String) });
      const list = await (await board(`/api/admin/feedback/${id}/pictures`, { admin: true })).json();
      expect(list.review.verdict).toBe("not_yet");
    });

    it("DECIDES NOTHING ELSE: every other column of the report is as it was, and nobody is told (the control)", async () => {
      const id = await seed({ work_state: "in_review" });
      await q("UPDATE `feedback_items` SET `work_ref` = 'o/r#77' WHERE `id` = ?", [id]);
      const before = await row(id);
      expect((await review(id, { verdict: "looks_right" })).status).toBe(200);
      const after = await row(id);
      const REVIEW_COLUMNS = new Set(["desk_review", "desk_review_note", "desk_review_at"]);
      const changed = Object.keys(after).filter((k) => !REVIEW_COLUMNS.has(k) && JSON.stringify(after[k]) !== JSON.stringify(before[k]));
      expect(changed).toEqual([]);
      expect([after.status, after.work_state, after.work_ref, after.live_at]).toEqual(["planned", "in_review", "o/r#77", null]);
      expect(after.desk_review).toBe("looks_right");
      expect(notices).toEqual([]);
    });
  });
});
