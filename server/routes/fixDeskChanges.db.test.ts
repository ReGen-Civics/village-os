/**
 * WHAT PEOPLE'S REPORTS CHANGED, ON A REAL SCHEMA (docs/FIX_DESK_SPEC.md section 7d).
 *
 * Over real HTTP against the feedback routes (which register the two routes of server/routes/fixDeskChanges.ts), with
 * the fix desk's migration applied:
 *
 *   - the list: only live roots, newest first; a reopened fix, a declined report and a repeat are not lines; repeats
 *     raise their root's count, by distinct person;
 *   - names: an opted-in member is named; one who did not opt in is nowhere in the raw JSON, by id or by name; an
 *     erased, departed, agent or example account is never named even with show_name = 1;
 *   - a red fix carries a generic flag and none of the judge's words;
 *   - the switch: sets every report of that person and nobody else's; a later report takes it; the body names nobody
 *     and no report; signed out and the connector are refused;
 *   - signed out cannot read the list; paging is bounded and stable.
 *
 * Every time here is relative to the database's own clock (NOW() - INTERVAL n SECOND), never a fixed date.
 */
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { register } from "./feedback";
import { CHANGE_ITEM_KEYS } from "../../shared/fixDeskChanges";

const configured = testDbConfigured();
if (!configured) console.warn("[fixDeskChanges.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

/** The people of this suite. `kind` says what each one is to the village. */
const PEOPLE = [
  { id: "m-ana", name: "Anaïs Ramírez", kind: "member" },
  { id: "m-ben", name: "Benedikt Quillfeather", kind: "member" },
  { id: "m-cy", name: "Cyrielle Montague", kind: "member" },
  { id: "m-dov", name: "Dovev Ellery", kind: "member" },
  { id: "m-founder", name: "Fenwick Starling", kind: "founder" },
  { id: "m-erased", name: "A departed member", kind: "erased" },
  { id: "m-left", name: "Leontyne Harrow", kind: "left" },
  { id: "m-bot", name: "Robotta Quill", kind: "agent" },
  { id: "m-example", name: "Exemplar Vance", kind: "example" },
  { id: "m-guest", name: "Gwendolyn Tarrant", kind: "guest" },
] as const;

describe.skipIf(!configured)("what people's reports changed, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: ReturnType<express.Express["listen"]>;
  let base = "";
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned, never a production table

  function call(p: string, init: { method?: string; as?: string; json?: unknown; connector?: boolean } = {}): Promise<Response> {
    const headers: Record<string, string> = {};
    if (init.as) headers.authorization = `Bearer member-${init.as}`;
    if (init.connector) headers["x-village-connector"] = "1";
    if (init.json !== undefined) headers["content-type"] = "application/json";
    return fetch(`${base}${p}`, { method: init.method ?? "GET", headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }

  let seq = 0;
  /**
   * One report, written as the desk's own acts leave it. `liveAgo` is how many seconds ago it went live (by the
   * database's clock); a report with no `liveAgo` never went live.
   */
  async function put(r: {
    who?: string | null;
    kind?: "bug" | "idea" | "feedback";
    status?: string;
    workState?: string | null;
    liveAgo?: number;
    lane?: string | null;
    brief?: string | null;
    dup?: string | null;
    showName?: boolean;
    title?: string;
    detail?: string;
    id?: string;
  }): Promise<string> {
    const id = r.id ?? `fb-t-${String(++seq).padStart(4, "0")}`;
    await q(
      "INSERT INTO `feedback_items` (`id`, `kind`, `title`, `detail`, `submitted_by`, `fingerprint`, `status`, `work_state`, `live_at`, `judge_lane`, `work_brief`, `duplicate_of`, `show_name`, `created_at`) " +
        "VALUES (?,?,?,?,?,?,?,?, IF(? IS NULL, NULL, NOW() - INTERVAL ? SECOND), ?,?,?,?, NOW() - INTERVAL ? SECOND)",
      [
        id,
        r.kind ?? "bug",
        r.title ?? "The reporter's own title",
        r.detail ?? "The reporter's own words about it.",
        r.who === undefined ? "m-ana" : r.who,
        "fp",
        r.status ?? (r.liveAgo !== undefined ? "done" : "new"),
        r.workState === undefined ? (r.liveAgo !== undefined ? "live" : null) : r.workState,
        r.liveAgo ?? null,
        r.liveAgo ?? 0,
        r.lane ?? "green",
        r.brief === undefined ? `Fix ${id}\nWhat is wrong, where, and what done looks like.` : r.brief,
        r.dup ?? null,
        r.showName ? 1 : 0,
        5000 - seq,
      ],
    );
    return id;
  }

  async function list(as = "m-ana", query = ""): Promise<{ status: number; text: string; body: any }> {
    const r = await call(`/api/feedback/changes${query}`, { as });
    const text = await r.text();
    return { status: r.status, text, body: text ? JSON.parse(text) : null };
  }

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    for (const p of PEOPLE) {
      const email = p.kind === "erased" ? `deleted-${p.id}@anonymized.invalid` : `${p.id}@examples.invalid`;
      await q(
        "INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `is_agent`, `is_example`, `membership_granted`) VALUES (?,?,?,'x',?,?,?,?)",
        // The erased account keeps its admission here, so the test isolates the tombstone rule from the admission rule
        // (an erasure that stopped after the tombstone and before clearing membership looks exactly like this).
        [p.id, p.name, email, p.kind === "founder" ? "founder" : "member", p.kind === "agent" ? 1 : 0, p.kind === "example" ? 1 : 0, ["member", "agent", "example", "erased"].includes(p.kind) ? 1 : 0],
      );
    }
    const app = express();
    app.use(express.json());
    register(app, {
      isAdmin: async () => false,
      authedUser: async (req: any) => {
        const m = /^Bearer member-([\w-]+)$/.exec(String(req.headers.authorization ?? ""));
        if (!m) return null;
        return (await q("SELECT `id`, `role` FROM `users` WHERE `id` = ?", [m[1]]))[0] ?? null;
      },
      getPool: () => pool,
      notify: async () => ({ inserted: true }),
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      projectName: () => "Hollow Oak",
      uploadsDir: path.join(os.tmpdir(), "fixdesk-changes-uploads"),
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
  });

  beforeEach(async () => {
    seq = 0;
    await q("DELETE FROM `feedback_notes` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `feedback_items` WHERE `id` IS NOT NULL");
  });

  describe("the list", () => {
    it("lists only live roots, newest first, each in the judge's first line, and nothing else of the report", async () => {
      const older = await put({ liveAgo: 3600, brief: "Older fix title\nThe rest of the work order stays private." });
      const newer = await put({ liveAgo: 60, kind: "idea", brief: "Newer feature title\nMore of the order." });
      await put({ status: "planned", workState: "reopened" }); // reopened after "Not yet", not live again
      await put({ status: "declined", workState: null }); // declined
      await put({ status: "planned", workState: "queued" }); // accepted, not live yet
      await put({ liveAgo: 30, kind: "feedback" }); // how it felt is never a fix
      await put({ liveAgo: 10, dup: older }); // a repeat is never a line of its own
      const { status, body, text } = await list();
      expect(status).toBe(200);
      expect(body.items.map((i: any) => i.id)).toEqual([newer, older]);
      expect(body.items[0]).toMatchObject({ kind: "idea", title: "Newer feature title", guarded: false });
      expect(Object.keys(body.items[0])).toEqual([...CHANGE_ITEM_KEYS]);
      expect(Date.parse(body.items[0].liveAt)).toBeGreaterThan(Date.parse(body.items[1].liveAt));
      expect(body.older).toBeNull();
      // Never the reporter's title or words, nor the rest of the work order.
      expect(text).not.toContain("The reporter's own");
      expect(text).not.toContain("stays private");
      expect(text).not.toContain("More of the order");
    });

    it("a reopened fix comes back once it is live again", async () => {
      const id = await put({ status: "planned", workState: "reopened" });
      expect((await list()).body.items).toEqual([]);
      await q("UPDATE `feedback_items` SET `status` = 'done', `work_state` = 'live', `live_at` = NOW() WHERE `id` = ?", [id]);
      expect((await list()).body.items.map((i: any) => i.id)).toEqual([id]);
    });

    it("counts the root and its repeats by distinct person; a declined repeat and a second report by the same person add nobody", async () => {
      const root = await put({ liveAgo: 100, who: "m-ana" });
      await put({ who: "m-ben", dup: root });
      await put({ who: "m-ben", dup: root }); // Ben twice is one person
      await put({ who: "m-cy", dup: root, status: "declined" }); // a declined repeat is not counted
      await put({ who: "m-ana", dup: root }); // the root's own reporter again
      await put({ who: null, dup: root }); // a visitor
      await put({ who: null, dup: root }); // another visitor: two people nobody can tell apart
      const { body } = await list();
      expect(body.items).toHaveLength(1);
      expect(body.items[0].people).toBe(4); // Ana, Ben, two visitors
    });

    it("a fix with no work order has no words of anybody's", async () => {
      await put({ liveAgo: 5, brief: null, title: "Reporter title only" });
      const { body, text } = await list();
      expect(body.items[0]).toMatchObject({ title: null, guarded: false });
      expect(text).not.toContain("Reporter title only");
    });

    it("a work order whose first line names a member shows no words", async () => {
      await put({ liveAgo: 5, brief: "Fix the wall for Cyrielle Montague\nmore" });
      const { body, text } = await list();
      expect(body.items[0].title).toBeNull();
      expect(text).not.toContain("Cyrielle");
    });
  });

  describe("names", () => {
    it("names an opted-in member, and nothing about one who did not opt in reaches the raw JSON", async () => {
      const root = await put({ liveAgo: 100, who: "m-ana", showName: true });
      await put({ who: "m-ben", dup: root, showName: false });
      await put({ who: "m-cy", dup: root, showName: true });
      const { body, text } = await list("m-dov");
      expect(body.items[0].people).toBe(3);
      expect(body.items[0].names).toEqual(["Anaïs", "Cyrielle"]);
      for (const leak of ["m-ben", "Benedikt", "Quillfeather"]) expect(text, leak).not.toContain(leak);
      // Even the ids of the people who were named never leave: only their first names.
      for (const leak of ["m-ana", "m-cy", "Ramírez", "Montague"]) expect(text, leak).not.toContain(leak);
    });

    it("never names an erased, departed, agent, example or not-yet-admitted account, even with show_name = 1", async () => {
      const root = await put({ liveAgo: 100, who: "m-founder", showName: true });
      for (const who of ["m-erased", "m-left", "m-bot", "m-example", "m-guest"]) await put({ who, dup: root, showName: true });
      const { body, text } = await list("m-dov");
      expect(body.items[0].names).toEqual(["Fenwick"]); // a founder is a member
      expect(body.items[0].people).toBe(6);
      for (const leak of ["departed", "m-erased", "Leontyne", "m-left", "Robotta", "m-bot", "Exemplar", "m-example", "Gwendolyn", "m-guest"]) {
        expect(text, leak).not.toContain(leak);
      }
    });

    it("names each person once, however many of the reports are theirs", async () => {
      const root = await put({ liveAgo: 100, who: "m-ana", showName: true });
      await put({ who: "m-ana", dup: root, showName: true });
      expect((await list()).body.items[0]).toMatchObject({ people: 1, names: ["Anaïs"] });
    });
  });

  describe("a fix in a careful area", () => {
    it("a red fix carries the generic flag and none of the judge's words", async () => {
      await put({ liveAgo: 10, lane: "red", brief: "Payout ledger lets a member double spend tokens\nThe hole is in the settle step." });
      const { body, text } = await list();
      expect(body.items[0]).toMatchObject({ guarded: true, title: null });
      for (const word of ["Payout", "ledger", "double spend", "settle"]) expect(text, word).not.toContain(word);
    });
  });

  describe("the switch", () => {
    it("sets every report of that person and nobody else's", async () => {
      await put({ who: "m-ana" });
      await put({ who: "m-ana", liveAgo: 10 });
      await put({ who: "m-ben" });
      const r = await call("/api/feedback/mine/show-name", { method: "POST", as: "m-ana", json: { on: true } });
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ success: true, on: true });
      const rows = await q("SELECT `submitted_by` AS who, `show_name` AS s FROM `feedback_items` ORDER BY `id`");
      expect(rows.filter((x) => x.who === "m-ana").map((x) => Number(x.s))).toEqual([1, 1]);
      expect(rows.filter((x) => x.who === "m-ben").map((x) => Number(x.s))).toEqual([0]);
      const mine = await (await call("/api/feedback/mine", { as: "m-ana" })).json();
      expect(mine.showName).toBe(true);
      const off = await call("/api/feedback/mine/show-name", { method: "POST", as: "m-ana", json: { on: false } });
      expect(off.status).toBe(200);
      expect((await q("SELECT `show_name` AS s FROM `feedback_items` WHERE `submitted_by` = 'm-ana'")).map((x) => Number(x.s))).toEqual([0, 0]);
      expect((await (await call("/api/feedback/mine", { as: "m-ana" })).json()).showName).toBe(false);
    });

    it("says, with one boolean, whether this person's name can show yet: by the same rule the list uses", async () => {
      // Tested on a live village (4 Dec 2026): a signed-in person not yet admitted turned the switch on, it stayed on,
      // and /fixes never showed their name, with nothing to say why. The rule stays; the answer now tells the truth.
      const root = await put({ liveAgo: 100, who: "m-guest" });
      for (const who of ["m-ana", "m-founder"]) await put({ who, dup: root });
      for (const who of ["m-guest", "m-ana", "m-founder"]) {
        expect((await call("/api/feedback/mine/show-name", { method: "POST", as: who, json: { on: true } })).status, who).toBe(200);
      }
      const named = (await list("m-dov")).body.items[0].names as string[];
      for (const [who, can] of [["m-ana", true], ["m-founder", true], ["m-guest", false]] as const) {
        const mine = await (await call("/api/feedback/mine", { as: who })).json();
        // Their choice is kept for later either way; whether it can show yet is its own answer.
        expect(mine.showName, who).toBe(true);
        expect(mine.nameCanShow, who).toBe(can);
        // The same rule as the list: a name shows there exactly when this says it can.
        const first = PEOPLE.find((x) => x.id === who)!.name.split(" ")[0];
        expect(named.includes(first), who).toBe(can);
        // One boolean about it, and nothing more about the person's standing.
        expect(Object.keys(mine).sort(), who).toEqual(["items", "nameCanShow", "showName"]);
      }
    });

    it("a report sent after switching on is on, and after switching off is off; a first report is off", async () => {
      const send = async () => {
        const r = await call("/api/feedback", { method: "POST", as: "m-cy", json: { kind: "bug", title: "The wall is blank", detail: "The gratitude wall shows nothing after a week." } });
        expect(r.status).toBe(200);
        return String((await r.json()).id);
      };
      const first = await send();
      expect(Number((await q("SELECT `show_name` AS s FROM `feedback_items` WHERE `id` = ?", [first]))[0].s)).toBe(0);
      expect((await call("/api/feedback/mine/show-name", { method: "POST", as: "m-cy", json: { on: true } })).status).toBe(200);
      const second = await send();
      expect(Number((await q("SELECT `show_name` AS s FROM `feedback_items` WHERE `id` = ?", [second]))[0].s)).toBe(1);
      expect((await call("/api/feedback/mine/show-name", { method: "POST", as: "m-cy", json: { on: false } })).status).toBe(200);
      const third = await send();
      expect(Number((await q("SELECT `show_name` AS s FROM `feedback_items` WHERE `id` = ?", [third]))[0].s)).toBe(0);
      // The body of a report cannot set it.
      expect((await call("/api/feedback/mine/show-name", { method: "POST", as: "m-cy", json: { on: true } })).status).toBe(200);
      await q("UPDATE `feedback_items` SET `show_name` = 0 WHERE `submitted_by` = 'm-cy'");
      const r = await call("/api/feedback", { method: "POST", as: "m-cy", json: { kind: "bug", title: "The wall is blank", detail: "The gratitude wall shows nothing after a week.", showName: true, show_name: 1 } });
      expect(Number((await q("SELECT `show_name` AS s FROM `feedback_items` WHERE `id` = ?", [String((await r.json()).id)]))[0].s)).toBe(0);
    });

    it("takes on or off and nothing else: a body that names a person or a report is refused and changes nothing", async () => {
      const bens = await put({ who: "m-ben" });
      await put({ who: "m-ana" });
      for (const json of [{ on: true, userId: "m-ben" }, { on: true, id: bens }, { on: true, submittedBy: "m-ben" }, { on: "yes" }, {}, { on: 1 }]) {
        const r = await call("/api/feedback/mine/show-name", { method: "POST", as: "m-ana", json });
        expect(r.status, JSON.stringify(json)).toBe(400);
      }
      expect((await q("SELECT `show_name` AS s FROM `feedback_items`")).every((x) => Number(x.s) === 0)).toBe(true);
    });

    it("refuses a stranger, the connector and an agent's account", async () => {
      await put({ who: "m-bot" });
      expect((await call("/api/feedback/mine/show-name", { method: "POST", json: { on: true } })).status).toBe(401);
      expect((await call("/api/feedback/mine/show-name", { method: "POST", as: "m-ana", connector: true, json: { on: true } })).status).toBe(403);
      expect((await call("/api/feedback/mine/show-name", { method: "POST", as: "m-bot", json: { on: true } })).status).toBe(403);
      expect((await q("SELECT `show_name` AS s FROM `feedback_items`")).every((x) => Number(x.s) === 0)).toBe(true);
    });
  });

  describe("who may read, and paging", () => {
    it("signed out cannot read the list, and is told to sign in", async () => {
      await put({ liveAgo: 5 });
      const r = await call("/api/feedback/changes");
      expect(r.status).toBe(401);
      const text = await r.text();
      expect(text).not.toContain("fb-t-");
      expect(JSON.parse(text).message).toMatch(/Sign in/);
    });

    it("pages are bounded at 50 and an older page carries on exactly where the last stopped, ties included", async () => {
      const ids: string[] = [];
      // 57 fixes: groups of three went live in the same second, so the cursor must break ties by id.
      for (let i = 0; i < 57; i++) ids.push(await put({ liveAgo: 100 + Math.floor(i / 3) }));
      const first = await list("m-ana", "?limit=500");
      expect(first.body.items).toHaveLength(50);
      expect(first.body.older).toMatch(/^\d+_fb-t-\d+$/);
      const second = await list("m-ana", `?limit=50&older=${encodeURIComponent(first.body.older)}`);
      expect(second.body.items).toHaveLength(7);
      expect(second.body.older).toBeNull();
      const seen = [...first.body.items, ...second.body.items].map((i: any) => i.id);
      expect(new Set(seen).size).toBe(57);
      expect(seen.sort()).toEqual([...ids].sort());
      // Small pages walk the same order as one big one.
      const walk: string[] = [];
      let cursor: string | null = null;
      do {
        const page: { body: any } = await list("m-ana", `?limit=7${cursor ? `&older=${encodeURIComponent(cursor)}` : ""}`);
        walk.push(...page.body.items.map((i: any) => i.id));
        cursor = page.body.older;
      } while (cursor);
      expect(walk).toEqual([...first.body.items, ...second.body.items].map((i: any) => i.id));
    });

    it("a cursor that is not one is refused plainly", async () => {
      const r = await list("m-ana", "?older=nonsense");
      expect(r.status).toBe(400);
    });
  });
});
