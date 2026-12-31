/**
 * CHANGING THE APP'S OWN WORDS, ON A REAL SCHEMA: THE REHEARSAL (docs/EDIT_WORDS_SPEC.md section 10, lane 1).
 *
 * Over real HTTP against the words desk's routes, the migrations applied, a stand-in for the capability gate and for
 * the notification spine, a small list of messages in place of the build's. It walks the whole life of a change in the
 * order the spec names:
 *
 *   save, a holder sees it and a member does not, undo, save again, the daily publish at the hour, a member sees it,
 *   put back, publish now by a founder, an update that loses a message, a protected message refused, an agent's account
 *   refused.
 *
 * and then each rule of section 9 on its own, each with a case the brief's controls break.
 *
 *   A  every write is a person holding story.tell: an agent's account, the connector, a stranger and a non-holder refused
 *   B  words are checked on the server: a missing part, a plural with the wrong branches, a hostile body, a protected screen
 *   C  the public read carries words only: no name, no time, no id of a person
 *   D  a person who has left shows as nobody
 *   E  a drafted row is never published until a person says yes
 *   F  at most one waiting and one live row for a message in a language, even under a rush of saves
 *   G  the daily publish: the village's hour, a change made after the hour waits, a catch-up after downtime, one notice
 *      for each person and run, nothing waiting writes and tells nothing
 *   H  the dial: off refuses every write and keeps live words showing
 *   I  an update that loses a message
 */
import type { AddressInfo } from "node:net";
import { compileMessageOrThrow } from "@lingui/message-utils/compileMessage";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { register as registerUiWords } from "./routes/uiWords";
import { forgetLiveWords, reconcileWithList, replaceWordsList, runDailyPublish, wordsVersions, type UiWordsDeps, type WordsList } from "./lib/uiWords";
import { afterWordsSaved } from "./lib/uiWordsDraft";
import * as repo from "./repos/uiWords";
import type { Compiled } from "../shared/uiWords";

const configured = testDbConfigured();
if (!configured) console.warn("[uiWords.rehearsal.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const c = (message: string): Compiled => {
  const out = compileMessageOrThrow(message) as unknown;
  return (typeof out === "string" ? [out] : out) as Compiled;
};

/** The build's list, in small: an ordinary sentence, a plural, a tagged one, and one on the sign-in page. */
const FIXES = "client/src/pages/Fixes.tsx";
const LIST = (extra: Record<string, { m: Compiled; c: string; o: string[]; v?: string[] }> = {}, without: string[] = []): WordsList => {
  const messages: WordsList["messages"] = {
    hello1: { m: c("Hello {name}, welcome"), c: "", o: [FIXES] },
    plural: { m: c("{count, plural, one {# report} other {# reports}}"), c: "", o: [FIXES] },
    tagged: { m: c("Read the <0>rules</0> first"), c: "", o: [FIXES, "client/src/pages/Home.tsx"] },
    signin: { m: c("Sign in"), c: "", o: ["client/src/pages/Login.tsx"] },
    gone01: { m: c("A sentence an update removes"), c: "", o: [FIXES] },
    plain1: { m: c("Open the fixes"), c: "", o: [FIXES] },
    ...extra,
  };
  for (const id of without) delete messages[id];
  return { version: "testlist0001", messages };
};

const HELLO_NEW = c("Hello {name}, we are glad you are here");
const PLURAL_NEW = c("{count, plural, one {# thing to read} other {# things to read}}");
const DAY = 24 * 60 * 60 * 1000;

/** The next 04:00 UTC after an instant. */
function next4am(from: Date): Date {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), 4, 0, 0));
  return d.getTime() > from.getTime() ? d : new Date(d.getTime() + DAY);
}

describe.skipIf(!configured)("changing the app's own words: the rehearsal", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: ReturnType<express.Express["listen"]>;
  let base = "";
  const notices: any[] = [];
  const afterSaves: any[] = [];
  /** The other language's draft, wired only for the one step that walks it (spec 5.5). */
  let draftHook: ((change: { id: string; msgId: string; locale: string }) => void) | null = null;
  const holders = new Set<string>(["m-founder", "m-editor", "m-second", "m-bot"]);
  /** The village's dials and clock, which the test moves. */
  const clock = { now: new Date(), hour: 4, on: true, locales: ["en", "es"], limited: false };
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned, never a production table

  const userOf = async (req: any) => {
    const m = /^Bearer member-([\w-]+)$/.exec(String(req.headers.authorization ?? ""));
    if (!m) return null;
    return (await q("SELECT `id`, `name`, `role`, `email` FROM `users` WHERE `id` = ?", [m[1]]))[0] ?? null;
  };

  function call(p: string, init: { method?: string; as?: string; json?: unknown; connector?: boolean; headers?: Record<string, string> } = {}): Promise<Response> {
    const headers: Record<string, string> = { ...(init.headers ?? {}) };
    if (init.as) headers.authorization = `Bearer member-${init.as}`;
    if (init.connector) headers["x-village-connector"] = "1";
    if (init.json !== undefined) headers["content-type"] = "application/json";
    return fetch(`${base}${p}`, { method: init.method ?? "GET", headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }
  const save = (as: string, json: unknown) => call("/api/words-desk/save", { method: "POST", as, json });
  const desk = async (as = "m-editor") => (await call("/api/words-desk", { as })).json() as Promise<any>;
  const publicWords = async (locale = "en") => (await (await call(`/api/words/${locale}`)).json()) as { version: string; messages: Record<string, unknown> };
  const rows = (where = "1=1") => q(`SELECT * FROM \`ui_word_changes\` WHERE ${where} ORDER BY \`made_at\`, \`id\``);
  const sayHello = (id = "hello1", as = "m-editor", words: unknown = HELLO_NEW, locale = "en") => save(as, { id, locale, words, pagePath: "/fixes" });

  const deps = (): UiWordsDeps => ({
    pool,
    notify: async (n: any) => {
      notices.push(n);
      return { inserted: true };
    },
    now: () => clock.now,
    timezone: () => "UTC",
    publishHour: () => clock.hour,
    editOn: () => clock.on,
    locales: () => clock.locales,
  });

  async function person(id: string, role = "member", agent = 0) {
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `is_agent`) VALUES (?,?,?,'x',?,?)", [id, `Name ${id}`, `${id}@village.test`, role, agent]);
  }

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 12 });
    for (const [id, role, agent] of [
      ["m-founder", "founder", 0],
      ["m-editor", "admin", 0],
      ["m-second", "admin", 0],
      ["m-member", "member", 0],
      ["m-bot", "founder", 1],
      ["m-gone", "admin", 0],
    ] as const) await person(id, role, agent);
    const app = express();
    app.use(express.json());
    registerUiWords(app, {
      authedUser: userOf,
      getPool: () => pool,
      notify: (async (n: any) => {
        notices.push(n);
        return { inserted: true };
      }) as never,
      overLimit: async () => clock.limited,
      guardCapability: async (req: any, res: any) => {
        const u = await userOf(req);
        if (u && holders.has(String(u.id))) return true;
        res.status(u ? 403 : 401).json({ error: u ? "This needs the power to write the village's words." : "auth_required" });
        return false;
      },
      words: { now: () => clock.now, timezone: () => "UTC", publishHour: () => clock.hour, editOn: () => clock.on, locales: () => clock.locales },
      afterSave: (change: { id: string; msgId: string; locale: string }) => {
        afterSaves.push(change);
        draftHook?.(change);
      },
    } as never);
    await new Promise<void>((done) => {
      server = app.listen(0, "127.0.0.1", () => done());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 240_000);

  afterAll(async () => {
    replaceWordsList(undefined);
    await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    notices.length = 0;
    afterSaves.length = 0;
    draftHook = null;
    clock.now = new Date();
    clock.hour = 4;
    clock.on = true;
    clock.locales = ["en", "es"];
    clock.limited = false;
    holders.clear();
    for (const h of ["m-founder", "m-editor", "m-second", "m-bot"]) holders.add(h);
    await q("DELETE FROM `ui_word_changes` WHERE `id` IS NOT NULL");
    replaceWordsList(LIST());
  });

  // ── The walk, step by step, in the order the spec names ──────────────────

  describe("the walk", () => {
    it("save, a holder sees it and a member does not, undo, save again, the daily publish, a member sees it, put back, publish now, an update that loses a message, a protected message refused, an agent's account refused", async () => {
      // 1. Save. The answer is the new waiting row: words, never an email or a person's id.
      const first = await sayHello();
      expect(first.status).toBe(200);
      const saved = (await first.json()).row;
      expect(saved).toMatchObject({ msgId: "hello1", locale: "en", state: "waiting", drafted: false, pagePath: "/fixes", wordsText: "Hello {name}, we are glad you are here", sourceText: "Hello {name}, welcome" });
      expect(saved.madeBy).toEqual({ name: "Name m-editor" });
      expect(JSON.stringify(saved)).not.toMatch(/m-editor@|"m-editor"/);
      expect(afterSaves).toEqual([{ id: saved.id, msgId: "hello1", locale: "en" }]);

      // 2. A holder sees it, laid over what is live. A member sees nothing, and reads nothing of it from the public.
      const mine = await desk();
      expect(mine.waiting.map((r: any) => r.id)).toEqual([saved.id]);
      expect(mine.mine.en.hello1).toEqual(HELLO_NEW);
      expect(mine.on).toBe(true);
      expect(mine.canPublishNow).toBe(false);
      expect(mine.publishHour).toBe(4);
      expect(mine.timezone).toBe("UTC");
      expect((await call("/api/words-desk", { as: "m-member" })).status).toBe(403);
      expect((await publicWords()).messages).toEqual({});
      expect((await wordsVersions(deps())).en).toBeNull();

      // 3. Undo withdraws it, and the holder's own future forgets it.
      expect((await call("/api/words-desk/undo", { method: "POST", as: "m-editor", json: { changeId: saved.id } })).status).toBe(200);
      expect((await rows())[0].state).toBe("withdrawn");
      expect((await desk()).mine).toEqual({});
      const again = await call("/api/words-desk/undo", { method: "POST", as: "m-editor", json: { changeId: saved.id } });
      expect(again.status).toBe(409);

      // 4. Save again.
      const second = (await (await sayHello()).json()).row;
      expect(second.id).not.toBe(saved.id);

      // 5. The daily publish. Before the village's hour, nothing. At the hour, the change goes live, and its maker is told once.
      const tomorrow = next4am(new Date());
      clock.now = new Date(tomorrow.getTime() - 60 * 60 * 1000);
      expect(await runDailyPublish(deps())).toBe("not the publish hour yet");
      expect((await rows("`state` = 'waiting'")).length).toBe(1);
      clock.now = new Date(tomorrow.getTime() + 10 * 60 * 1000);
      expect(await runDailyPublish(deps())).toBe("published 1, 0 lost");
      const live = await rows("`state` = 'live'");
      expect(live).toHaveLength(1);
      expect(live[0].publish_run).toMatch(/^wp-/);
      expect(notices).toHaveLength(1);
      expect(notices[0]).toMatchObject({ userId: "m-editor", type: "words_live", title: "Your words are live: 1 change", dedupeKey: `words-live:${live[0].publish_run}:m-editor` });
      expect(await runDailyPublish(deps())).toBe("nothing waiting");
      expect(notices).toHaveLength(1);

      // 6. A member sees it: the public read, no sign-in, and a version the boot answer carries.
      const seen = await publicWords();
      expect(seen.messages).toEqual({ hello1: HELLO_NEW });
      expect((await wordsVersions(deps())).en).toBe(seen.version);
      expect((await wordsVersions(deps())).es).toBeNull();
      const versioned = await call(`/api/words/en?v=${seen.version}`);
      expect(versioned.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      const bare = await call("/api/words/en");
      expect(bare.headers.get("cache-control")).toBe("no-cache");
      expect(bare.headers.get("etag")).toBe(`"${seen.version}"`);
      expect((await call("/api/words/en", { headers: { "if-none-match": `"${seen.version}"` } })).status).toBe(304);

      // 7. Put back. `words: null` waits like any change, and at the next publish the platform's words return.
      const putBack = await save("m-editor", { id: "hello1", locale: "en", words: null, pagePath: "/fixes" });
      expect(putBack.status).toBe(200);
      expect((await putBack.json()).row.wordsText).toBeNull();
      expect((await desk()).mine.en?.hello1).toBeUndefined();
      expect((await publicWords()).messages.hello1).toEqual(HELLO_NEW);
      clock.now = new Date(tomorrow.getTime() + DAY + 10 * 60 * 1000);
      expect(await runDailyPublish(deps())).toBe("published 1, 0 lost");
      expect((await publicWords()).messages).toEqual({});
      expect((await wordsVersions(deps())).en).toBeNull();
      expect((await rows("`state` = 'live'")).length).toBe(0);
      expect((await rows()).map((r) => r.state).sort()).toEqual(["replaced", "replaced", "withdrawn"]);

      // 8. Publish now is a founder's. A holder who is not a founder is refused, and a founder's press makes it live at once.
      await sayHello("plural", "m-editor", PLURAL_NEW);
      const refused = await call("/api/words-desk/publish", { method: "POST", as: "m-editor" });
      expect(refused.status).toBe(403);
      expect(await refused.json()).toMatchObject({ code: "not_founder" });
      expect((await desk("m-founder")).canPublishNow).toBe(true);
      const now = await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      expect(await now.json()).toEqual({ published: 1 });
      expect((await publicWords()).messages.plural).toEqual(PLURAL_NEW);
      expect(notices.at(-1)).toMatchObject({ userId: "m-editor", title: "Your words are live: 1 change" });

      // 9. An update that loses a message: a change on a sentence the build no longer has cannot show, and says so.
      await sayHello("gone01", "m-editor", c("A new sentence for the one that goes"));
      await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      expect((await publicWords()).messages.gone01).toBeTruthy();
      replaceWordsList(LIST({}, ["gone01"]));
      expect(await reconcileWithList(pool)).toEqual({ lost: 1, dismissed: 0 });
      expect((await publicWords()).messages.gone01).toBeUndefined();
      const afterUpdate = await desk();
      expect(afterUpdate.lost).toHaveLength(1);
      expect(afterUpdate.lost[0]).toMatchObject({ msgId: "gone01", sourceText: "A sentence an update removes", wordsText: "A new sentence for the one that goes" });
      expect((await call("/api/words-desk/dismiss", { method: "POST", as: "m-editor", json: { changeId: afterUpdate.lost[0].id } })).status).toBe(200);
      expect((await desk()).lost).toEqual([]);

      // 10. A protected message is refused, with its own sentence.
      const closed = await sayHello("signin", "m-editor", c("Come in"));
      expect(closed.status).toBe(403);
      const closedBody = await closed.json();
      expect(closedBody.code).toBe("protected");
      expect(closedBody.error).toContain("binding screen");
      expect(closedBody.error).toContain("the sign-in page");

      // 11. An agent's account and the connector are refused, even holding the power.
      const bot = await sayHello("hello1", "m-bot");
      expect(bot.status).toBe(403);
      expect((await bot.json()).code).toBe("agent_account");
      const connector = await call("/api/words-desk/save", { method: "POST", as: "m-editor", connector: true, json: { id: "hello1", locale: "en", words: HELLO_NEW } });
      expect(connector.status).toBe(403);
      expect((await connector.json()).code).toBe("connector");
      expect((await rows("`made_by` = 'm-bot'")).length).toBe(0);
    }, 120_000);
  });

  // ── A: who may write ────────────────────────────────────────────────────

  describe("every write is a person holding story.tell", () => {
    const WRITES: Array<[string, unknown]> = [
      ["/api/words-desk/save", { id: "hello1", locale: "en", words: HELLO_NEW }],
      ["/api/words-desk/undo", { changeId: "x" }],
      ["/api/words-desk/yes", { changeId: "x" }],
      ["/api/words-desk/dismiss", { changeId: "x" }],
      ["/api/words-desk/publish", {}],
    ];
    it("refuses a stranger, a member without the power, an agent's account and the connector at every press, and writes nothing", async () => {
      for (const [p, json] of WRITES) {
        expect((await call(p, { method: "POST", json })).status, `${p} stranger`).toBe(401);
        expect((await call(p, { method: "POST", as: "m-member", json })).status, `${p} member`).toBe(403);
        const bot = await call(p, { method: "POST", as: "m-bot", json });
        expect(bot.status, `${p} agent`).toBe(403);
        expect((await bot.json()).code).toBe("agent_account");
        const conn = await call(p, { method: "POST", as: "m-founder", json, connector: true });
        expect(conn.status, `${p} connector`).toBe(403);
        expect((await conn.json()).code).toBe("connector");
      }
      for (const p of ["/api/words-desk", "/api/words-desk/message/hello1"]) {
        expect((await call(p)).status, p).toBe(401);
        expect((await call(p, { as: "m-member" })).status, p).toBe(403);
        expect((await call(p, { as: "m-bot" })).status, p).toBe(403);
        expect((await call(p, { as: "m-founder", connector: true })).status, p).toBe(403);
      }
      expect(await rows()).toEqual([]);
    });

    it("limits how often one person may press, with a plain sentence", async () => {
      clock.limited = true;
      const r = await sayHello();
      expect(r.status).toBe(429);
      expect((await r.json()).error).toMatch(/Wait a little/);
      expect(await rows()).toEqual([]);
    });
  });

  // ── B: the server's own check ───────────────────────────────────────────

  describe("the words are checked on the server, in order, each refusal a plain sentence", () => {
    const refusal = async (r: Response) => {
      const body = await r.json();
      expect(Object.keys(body).sort(), "a refusal is { error, code }").toEqual(["code", "error"]);
      expect(body.error).toMatch(/[.]$/);
      expect(body.error).not.toMatch(/[–—]/);
      return body as { error: string; code: string };
    };

    it("refuses a switched-off village, an unknown message, a language the village does not offer, and says what to do", async () => {
      clock.on = false;
      const off = await refusal(await sayHello());
      expect([off.code, off.error]).toEqual(["switched_off", expect.stringContaining("switched off")]);
      // Off refuses every change, the list's buttons too: a yes said while off would publish the moment it came back.
      for (const path of ["/api/words-desk/undo", "/api/words-desk/yes", "/api/words-desk/dismiss"]) {
        const r = await call(path, { method: "POST", as: "m-editor", json: { changeId: "x" } });
        expect([path, r.status, (await refusal(r)).code]).toEqual([path, 409, "switched_off"]);
      }
      clock.on = true;
      expect((await refusal(await sayHello("nosuch"))).code).toBe("unknown_message");
      expect((await refusal(await sayHello("hello1", "m-editor", HELLO_NEW, "fr"))).code).toBe("locale");
      clock.locales = ["en"];
      expect((await refusal(await sayHello("hello1", "m-editor", HELLO_NEW, "es"))).code).toBe("locale");
      expect(await rows()).toEqual([]);
    });

    it("refuses a missing part, an extra one, broken tags, words that are too long or empty, and a body that is not words", async () => {
      const code = async (id: string, words: unknown) => {
        const r = await sayHello(id, "m-editor", words);
        if (r.status === 200) throw new Error(`was saved, not refused: ${id} ${JSON.stringify(words)}`);
        return (await refusal(r)).code;
      };
      expect(await code("hello1", c("Hello there, welcome"))).toBe("missing_fixed");
      expect(await code("hello1", c("Hello {name} {other}"))).toBe("extra_fixed");
      expect(await code("tagged", c("Read the rules first"))).toBe("missing_fixed");
      expect(await code("hello1", ["x".repeat(2001), ["name"]])).toBe("too_long");
      expect(await code("hello1", [["name"]])).toBe("empty");
      expect(await code("plural", c("{count, plural, one {# thing} other {# things} many {# lots}}"))).toBe("wrong_branches");
      expect(await code("hello1", "Hello {name}")).toBe("not_plain");
      expect(await code("hello1", { evil: true })).toBe("not_plain");
      expect(await code("hello1", [["name"], ["x", "plural", { other: ["y"] }]])).toBe("wrong_branches");
      // No words at all in the body (a default argument would have filled it in, so say it with the bare press).
      const bare = await save("m-editor", { id: "hello1", locale: "en", pagePath: "/fixes" });
      expect((await refusal(bare)).code).toBe("not_plain");
      expect(await rows()).toEqual([]);
    });

    it("refuses what is already live, and a put-back when nothing is live", async () => {
      expect((await refusal(await save("m-editor", { id: "hello1", locale: "en", words: c("Hello {name}, welcome") }))).code).toBe("unchanged");
      expect((await refusal(await save("m-editor", { id: "hello1", locale: "en", words: null }))).code).toBe("nothing_live");
      await sayHello();
      await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      const same = await refusal(await sayHello());
      expect(same.code).toBe("unchanged");
      expect(same.error).toContain("already live");
    });

    it("a language other than English may arrange the sentence its own way, and keeps every part", async () => {
      const ok = await sayHello("hello1", "m-editor", c("Hola {name}, bienvenida"), "es");
      expect(ok.status).toBe(200);
      expect((await refusal(await sayHello("hello1", "m-editor", c("Hola, bienvenida"), "es"))).code).toBe("missing_fixed");
      const many = c("{count, plural, one {# informe} many {# de informes} other {# informes}}");
      expect((await sayHello("plural", "m-editor", many, "es")).status).toBe(200);
      expect((await refusal(await sayHello("plural", "m-editor", many, "en"))).code).toBe("wrong_branches");
    });

    it("tells the editor what a message is, and why a closed one is closed", async () => {
      const open = await (await call("/api/words-desk/message/tagged", { as: "m-editor" })).json();
      expect(open).toMatchObject({ id: "tagged", sourceText: "Read the rules first", screens: 2, protected: false, live: {}, waiting: {} });
      expect(open.source).toEqual(c("Read the <0>rules</0> first"));
      const closed = await (await call("/api/words-desk/message/signin", { as: "m-editor" })).json();
      expect(closed).toMatchObject({ protected: true });
      expect(closed.why).toContain("the sign-in page");
      expect((await call("/api/words-desk/message/nosuch", { as: "m-editor" })).status).toBe(404);
      expect((await call("/api/words-desk/message/bad%20id", { as: "m-editor" })).status).toBe(404);
      await sayHello();
      const waiting = await (await call("/api/words-desk/message/hello1", { as: "m-editor" })).json();
      expect(waiting.waiting.en).toEqual(HELLO_NEW);
      expect(waiting.waitingRows.en.state).toBe("waiting");
    });

    it("refuses a protected message at save and never publishes one, even if it was waiting before the screen was closed", async () => {
      expect((await sayHello("signin", "m-editor", c("Come in"))).status).toBe(403);
      // A change that was fair when it was made, on a message a later update moves onto a binding screen.
      replaceWordsList(LIST({ plain1: { m: c("Open the fixes"), c: "", o: [FIXES] } }));
      await sayHello("plain1", "m-editor", c("Open all the fixes"));
      replaceWordsList(LIST({ plain1: { m: c("Open the fixes"), c: "", o: [FIXES, "client/src/pages/Pay.tsx"] } }));
      const out = await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      expect(await out.json()).toEqual({ published: 0 });
      expect((await rows("`msg_id` = 'plain1'"))[0].state).toBe("lost");
      expect((await publicWords()).messages).toEqual({});
    });

    it("refuses a sentence a binding screen draws through a component only it imports, naming the screen", async () => {
      // ObjectionPanel is not on the list; only the vote's page (Decision.tsx) draws it, so the build lists that screen in `v`.
      replaceWordsList(LIST({ object: { m: c("Raise it"), c: "", o: ["client/src/components/governance/ObjectionPanel.tsx"], v: ["client/src/pages/Decision.tsx"] } }));
      const out = await sayHello("object", "m-editor", c("Push back"));
      expect(out.status).toBe(403);
      expect((await out.json()).code).toBe("protected");
      expect(await rows("`msg_id` = 'object'")).toEqual([]);
    });
  });

  // ── C and D: what the public reads, and who is named ────────────────────

  describe("the public read carries words only, and a person who has left keeps nothing here that names them", () => {
    it("the public body is a version and words, with no name, no time and no id of a person", async () => {
      await sayHello();
      await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      const body = await (await call("/api/words/en")).json();
      expect(Object.keys(body).sort()).toEqual(["messages", "version"]);
      expect(JSON.stringify(body)).not.toMatch(/m-editor|Name m-editor|made|live_at|@village\.test/);
      expect(Object.keys(body.messages)).toEqual(["hello1"]);
    });

    it("an unknown language is a plain 404, and a language with no live change answers an empty set", async () => {
      expect((await call("/api/words/fr")).status).toBe(404);
      expect((await call("/api/words/not-a-locale!!")).status).toBe(404);
      const es = await (await call("/api/words/es")).json();
      expect(es).toEqual({ version: "none", messages: {} });
    });

    it("never says an email or an id of a person in any row of the desk, and shows a departed member as nobody", async () => {
      await person("m-leaver", "admin");
      holders.add("m-leaver");
      await sayHello("hello1", "m-leaver");
      let view = await desk();
      expect(view.waiting[0].madeBy).toEqual({ name: "Name m-leaver" });
      expect(JSON.stringify(view)).not.toMatch(/m-leaver@|"m-leaver"|"madeBy":\{"id"/);
      await q("UPDATE `users` SET `name` = 'A departed member', `email` = 'deleted-m-leaver@anonymized.invalid' WHERE `id` = 'm-leaver'");
      view = await desk();
      expect(view.waiting[0].madeBy).toBeNull();
      expect(JSON.stringify(view)).not.toMatch(/leaver/);
      await q("DELETE FROM `users` WHERE `id` = 'm-leaver'");
      expect((await desk()).waiting[0].madeBy).toBeNull();
    });
  });

  // ── E: drafts ───────────────────────────────────────────────────────────

  describe("a drafted row is never published until a person says yes", () => {
    it("is skipped by the daily publish and by publish now, shown in the list as a draft, and goes live after a yes", async () => {
      const draft = await repo.insertWaiting(pool, {
        msgId: "hello1",
        locale: "es",
        wordsJson: c("Hola {name}, nos alegra verla"),
        wordsText: "Hola {name}, nos alegra verla",
        sourceJson: LIST().messages.hello1!.m,
        sourceText: "Hello {name}, welcome",
        sourceFiles: [FIXES],
        pagePath: "/fixes",
        drafted: true,
        madeBy: null,
      });
      const listed = (await desk()).waiting[0];
      expect(listed).toMatchObject({ id: draft.id, drafted: true, madeBy: null, locale: "es" });
      expect((await desk()).mine).toEqual({});
      expect(await (await call("/api/words-desk/publish", { method: "POST", as: "m-founder" })).json()).toEqual({ published: 0 });
      clock.now = new Date(next4am(new Date()).getTime() + 60_000);
      expect(await runDailyPublish(deps())).toBe("nothing waiting");
      expect((await rows())[0].state).toBe("waiting");
      expect((await publicWords("es")).messages).toEqual({});

      expect((await call("/api/words-desk/yes", { method: "POST", as: "m-second", json: { changeId: draft.id } })).status).toBe(200);
      expect((await call("/api/words-desk/yes", { method: "POST", as: "m-second", json: { changeId: draft.id } })).status).toBe(409);
      const accepted = (await desk()).waiting[0];
      expect(accepted).toMatchObject({ drafted: false, madeBy: { name: "Name m-second" } });
      expect(await (await call("/api/words-desk/publish", { method: "POST", as: "m-founder" })).json()).toEqual({ published: 1 });
      expect((await publicWords("es")).messages.hello1).toEqual(c("Hola {name}, nos alegra verla"));
      expect(notices.at(-1)).toMatchObject({ userId: "m-second" });
    });

    it("says no to a draft that breaks the sentence's parts, even if it got into the table", async () => {
      const draft = await repo.insertWaiting(pool, {
        msgId: "hello1", locale: "es", wordsJson: c("Hola, nos alegra verla"), wordsText: "Hola, nos alegra verla",
        sourceJson: LIST().messages.hello1!.m, sourceText: "Hello {name}, welcome", sourceFiles: [FIXES], pagePath: "", drafted: true, madeBy: null,
      });
      const r = await call("/api/words-desk/yes", { method: "POST", as: "m-second", json: { changeId: draft.id } });
      expect(r.status).toBe(422);
      expect((await r.json()).code).toBe("missing_fixed");
      expect((await rows())[0].drafted).toBe(1);
    });
  });

  // ── E2: the other language's draft, walked from an English save ──────────

  describe("the other language's draft", () => {
    it("an English save, a draft appears for Spanish, Yes, publish, and the Spanish read carries it", async () => {
      draftHook = afterWordsSaved({
        words: deps,
        guideOn: () => true,
        villageName: () => "Riverside",
        ask: async () => ({ ok: true, text: JSON.stringify({ boxes: { text: "Hola {name}, nos alegra verla" } }) }),
        catalogWords: () => null,
        log: () => undefined,
      });
      expect((await sayHello()).status).toBe(200);
      await vi.waitFor(async () => expect((await desk()).waiting.some((r: any) => r.locale === "es" && r.drafted)).toBe(true));
      const draft = (await desk()).waiting.find((r: any) => r.locale === "es");
      expect(draft).toMatchObject({ drafted: true, madeBy: null, wordsText: "Hola {name}, nos alegra verla" });
      // Publish now takes the English and leaves the draft; the Spanish read is empty until a person says yes.
      expect(await (await call("/api/words-desk/publish", { method: "POST", as: "m-founder" })).json()).toEqual({ published: 1 });
      expect((await publicWords("es")).messages).toEqual({});
      expect((await call("/api/words-desk/yes", { method: "POST", as: "m-second", json: { changeId: draft.id } })).status).toBe(200);
      expect(await (await call("/api/words-desk/publish", { method: "POST", as: "m-founder" })).json()).toEqual({ published: 1 });
      expect((await publicWords("es")).messages.hello1).toEqual(c("Hola {name}, nos alegra verla"));
      expect((await publicWords("en")).messages.hello1).toEqual(HELLO_NEW);
    });
  });

  // ── F: one waiting and one live ─────────────────────────────────────────

  describe("at most one waiting and one live row for a message in a language", () => {
    it("a new save replaces the waiting row, and a rush of saves leaves exactly one waiting", async () => {
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) => sayHello("hello1", "m-editor", c(`Hello {name}, welcome number ${i}`))),
      );
      expect(results.map((r) => r.status)).toEqual(Array(8).fill(200));
      const all = await rows("`msg_id` = 'hello1'");
      expect(all.filter((r) => r.state === "waiting")).toHaveLength(1);
      expect(all.filter((r) => r.state === "replaced")).toHaveLength(7);
    });

    it("a publish makes the waiting row live and the old live row replaced, and publishes twice at once without doubling", async () => {
      await sayHello("hello1", "m-editor", c("Hello {name}, first words"));
      await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      await sayHello("hello1", "m-editor", c("Hello {name}, second words"));
      const [a, b] = await Promise.all([
        call("/api/words-desk/publish", { method: "POST", as: "m-founder" }).then((r) => r.json()),
        call("/api/words-desk/publish", { method: "POST", as: "m-second" }).then((r) => r.status),
      ]);
      expect(b).toBe(403);
      expect(a).toEqual({ published: 1 });
      const all = await rows("`msg_id` = 'hello1'");
      expect(all.filter((r) => r.state === "live").map((r) => r.words_text)).toEqual(["Hello {name}, second words"]);
      expect(all.filter((r) => r.state === "replaced")).toHaveLength(1);
      const [x, y] = await Promise.all([
        call("/api/words-desk/publish", { method: "POST", as: "m-founder" }).then((r) => r.json()),
        call("/api/words-desk/publish", { method: "POST", as: "m-founder" }).then((r) => r.json()),
      ]);
      expect(x.published + y.published).toBe(0);
      expect((await rows("`state` = 'live'"))).toHaveLength(1);
    });

    it("a language is kept apart: a change in Spanish never replaces the English one", async () => {
      await sayHello("hello1", "m-editor");
      await sayHello("hello1", "m-editor", c("Hola {name}, bienvenida"), "es");
      expect((await rows("`state` = 'waiting'")).map((r) => r.locale).sort()).toEqual(["en", "es"]);
    });
  });

  // ── G: the daily publish ────────────────────────────────────────────────

  describe("the daily publish", () => {
    it("reads the hour in the village's own time zone, from the dial", async () => {
      await sayHello();
      const at = (hour: number) => new Date(Date.UTC(2031, 5, 10, hour, 30, 0));
      // A far-future day: the row was made before it, so only the hour decides.
      clock.hour = 7;
      clock.now = at(6);
      expect(await runDailyPublish({ ...deps(), timezone: () => "UTC" })).toBe("not the publish hour yet");
      // 06:30 UTC is 00:30 in Costa Rica (UTC-6): not the 7 o'clock there; 13:30 UTC is 07:30 there.
      clock.now = at(13);
      expect(await runDailyPublish({ ...deps(), timezone: () => "America/Costa_Rica" })).toBe("published 1, 0 lost");
    });

    it("leaves a change made after today's hour for tomorrow, and a village that was down at the hour catches up on its next run", async () => {
      clock.hour = 0; // today's hour began at midnight, so everything saved now was saved after it
      await sayHello("hello1");
      clock.now = new Date(Date.now() + 1000);
      expect(await runDailyPublish(deps())).toBe("nothing waiting");
      expect((await rows())[0].state).toBe("waiting");
      // Tomorrow's hour has come, the village was down for the first run of the day, and the row is old enough.
      clock.now = new Date(Date.now() + DAY + 5 * 60 * 1000);
      expect(await runDailyPublish(deps())).toBe("published 1, 0 lost");
      // And again at the next hour of the same day: nothing is waiting, and nobody is told twice.
      clock.now = new Date(clock.now.getTime() + 60 * 60 * 1000);
      expect(await runDailyPublish(deps())).toBe("nothing waiting");
      expect(notices).toHaveLength(1);
    });

    it("tells each person once for the run, however many changes of theirs went live, and a person with none is told nothing", async () => {
      await sayHello("hello1", "m-editor");
      await sayHello("plural", "m-editor", PLURAL_NEW);
      await sayHello("tagged", "m-second", c("Read the <0>house rules</0> first"));
      clock.now = new Date(next4am(new Date()).getTime() + 60_000);
      expect(await runDailyPublish(deps())).toBe("published 3, 0 lost");
      expect(notices.map((n) => [n.userId, n.title]).sort()).toEqual([
        ["m-editor", "Your words are live: 2 changes"],
        ["m-second", "Your words are live: 1 change"],
      ]);
      expect(new Set(notices.map((n) => n.dedupeKey)).size).toBe(2);
      expect(notices.every((n) => n.type === "words_live" && n.link === "/?words=list")).toBe(true);
      expect(await runDailyPublish(deps())).toBe("nothing waiting");
      expect(notices).toHaveLength(2);
    });

    it("a run with nothing waiting writes nothing and tells nobody", async () => {
      clock.now = new Date(next4am(new Date()).getTime() + 60_000);
      const before = await rows();
      expect(await runDailyPublish(deps())).toBe("nothing waiting");
      expect(await rows()).toEqual(before);
      expect(notices).toEqual([]);
    });

    it("does nothing while editing is switched off, and nothing at all in an image with no list", async () => {
      await sayHello();
      clock.on = false;
      clock.now = new Date(next4am(new Date()).getTime() + 60_000);
      expect(await runDailyPublish(deps())).toBe("editing words is switched off");
      expect((await rows())[0].state).toBe("waiting");
      clock.on = true;
      replaceWordsList(null);
      expect(await runDailyPublish(deps())).toBe("this image has no list of words");
      expect((await rows())[0].state).toBe("waiting");
    });

    it("a change whose sentence went away before the hour is lost at the publish, never made live", async () => {
      await sayHello("gone01", "m-editor", c("A new sentence for the one that goes"));
      replaceWordsList(LIST({}, ["gone01"]));
      clock.now = new Date(next4am(new Date()).getTime() + 60_000);
      expect(await runDailyPublish(deps())).toBe("published 0, 1 lost");
      expect((await rows())[0].state).toBe("lost");
      expect(notices).toEqual([]);
    });
  });

  // ── H: the dial ─────────────────────────────────────────────────────────

  describe("the dial", () => {
    it("off refuses every write and publish now, tells the holder why, and keeps live words showing", async () => {
      await sayHello();
      await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      clock.on = false;
      const view = await desk();
      expect(view).toMatchObject({ on: false, canPublishNow: false });
      expect(view.why).toContain("switched off");
      expect((await sayHello("plural", "m-editor", PLURAL_NEW)).status).toBe(409);
      expect((await call("/api/words-desk/publish", { method: "POST", as: "m-founder" })).status).toBe(409);
      expect((await call("/api/words-desk/message/hello1", { as: "m-editor" })).status).toBe(409);
      expect((await publicWords()).messages.hello1).toEqual(HELLO_NEW);
    });

    it("an image with no list is off, says so to a holder, and does not crash", async () => {
      replaceWordsList(null);
      const view = await desk();
      expect(view.on).toBe(false);
      expect(view.why).toContain("without the list");
      expect((await sayHello()).status).toBe(409);
      expect((await publicWords()).messages).toEqual({});
      expect(await wordsVersions(deps())).toEqual({ en: null, es: null });
    });
  });

  // ── I: an update that loses a message ──────────────────────────────────

  describe("an update that changes the build's list", () => {
    it("a live row whose message is gone becomes lost, and one the platform worded the same way in a shared file is dismissed without a word", async () => {
      await sayHello("gone01", "m-editor", c("The platform's own new words"));
      await sayHello("hello1", "m-editor", c("Welcome to the place, {name}"));
      await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      // The update drops both ids. One sentence comes back under a new id with the village's own words, in the same file.
      replaceWordsList(
        LIST(
          { fresh1: { m: c("The platform's own new words"), c: "", o: [FIXES] }, other1: { m: c("Welcome to the place, {name}"), c: "", o: ["client/src/pages/Elsewhere.tsx"] } },
          ["gone01", "hello1"],
        ),
      );
      expect(await reconcileWithList(pool)).toEqual({ lost: 1, dismissed: 1 });
      const byId = Object.fromEntries((await rows()).map((r) => [r.msg_id, r.state]));
      expect(byId).toEqual({ gone01: "dismissed", hello1: "lost" });
      expect((await desk()).lost.map((r: any) => r.msgId)).toEqual(["hello1"]);
      expect((await publicWords()).messages).toEqual({});
      expect(await reconcileWithList(pool)).toEqual({ lost: 0, dismissed: 0 });
    });

    it("a waiting put-back for a sentence that is gone is dismissed, and a row with no files recorded is lost, never guessed", async () => {
      await sayHello("gone01", "m-editor", c("A new sentence for the one that goes"));
      await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      await save("m-editor", { id: "gone01", locale: "en", words: null });
      await q("UPDATE `ui_word_changes` SET `source_files` = NULL WHERE `state` = 'live'");
      replaceWordsList(LIST({ same1: { m: c("A new sentence for the one that goes"), c: "", o: [FIXES] } }, ["gone01"]));
      expect(await reconcileWithList(pool)).toEqual({ lost: 1, dismissed: 1 });
      expect((await rows()).map((r) => [r.words_text === null ? "putback" : "words", r.state])).toEqual([["words", "lost"], ["putback", "dismissed"]]);
    });

    it("only a lost row may be dismissed", async () => {
      const row = (await (await sayHello()).json()).row;
      expect((await call("/api/words-desk/dismiss", { method: "POST", as: "m-editor", json: { changeId: row.id } })).status).toBe(409);
      expect((await call("/api/words-desk/dismiss", { method: "POST", as: "m-editor", json: {} })).status).toBe(400);
    });

    it("checks the list at boot too: with no list it does nothing and says nothing", async () => {
      replaceWordsList(null);
      expect(await reconcileWithList(pool)).toEqual({ lost: 0, dismissed: 0 });
    });
  });

  describe("the live read after a change", () => {
    it("serves the new words as soon as they are published in this process, and a version that moves with them", async () => {
      await sayHello("hello1", "m-editor", c("Hello {name}, first words"));
      await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      const v1 = (await publicWords()).version;
      await sayHello("hello1", "m-editor", c("Hello {name}, second words"));
      await call("/api/words-desk/publish", { method: "POST", as: "m-founder" });
      const v2 = await publicWords();
      expect(v2.version).not.toBe(v1);
      expect(v2.messages.hello1).toEqual(c("Hello {name}, second words"));
      forgetLiveWords();
      expect((await publicWords()).version).toBe(v2.version);
    });
  });

  // ── The history of the village's own words, and the library of its writing choices (section 14) ─────

  describe("what the village's own words said", () => {
    const CHANGE = { placeId: "page:visit:hero:headline", where: "Visit: Headline", locale: "en", before: "Come and see", after: "Come and stay", reason: "Warmer", pagePath: "/visit?x=1" };
    const note = (as: string | undefined, json: unknown, connector = false) => call("/api/words-desk/village-changes", { method: "POST", as, json, connector });
    const lines = async (as = "m-editor") => (await (await call("/api/words-desk/library", { as })).text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
    beforeEach(async () => {
      await q("DELETE FROM `village_word_changes`");
      await q("DELETE FROM `ui_word_changes`");
    });

    it("keeps a change for a person who may write the village's words, and nobody else reads or writes one", async () => {
      for (const [as, connector] of [[undefined, false], ["m-member", false], ["m-bot", false], ["m-editor", true]] as const) {
        expect((await note(as, CHANGE, connector)).status).toBeGreaterThanOrEqual(401);
        for (const url of ["/api/words-desk/village-changes", "/api/words-desk/library"]) expect((await call(url, { as, connector })).status, `${as} ${url}`).toBeGreaterThanOrEqual(401);
      }
      expect(await q("SELECT * FROM `village_word_changes`")).toHaveLength(0);
      expect((await note("m-editor", CHANGE)).status).toBe(200);
      const { changes } = (await (await call("/api/words-desk/village-changes", { as: "m-second" })).json()) as any;
      expect(changes).toHaveLength(1);
      expect(changes[0]).toMatchObject({ placeId: CHANGE.placeId, where: "Visit: Headline", before: "Come and see", after: "Come and stay", reason: "Warmer", keptPrivate: false, madeBy: { name: "Name m-editor" } });
      expect(JSON.stringify(changes)).not.toMatch(/"m-editor"|village\.test/);
    });

    it("refuses a note that says nothing, or is not about a piece of a record", async () => {
      for (const bad of [{ ...CHANGE, after: CHANGE.before }, { ...CHANGE, placeId: "nowhere" }, { ...CHANGE, before: 3 }, { ...CHANGE, locale: "xx" }, { ...CHANGE, after: "a".repeat(20_001) }, {}]) expect((await note("m-editor", bad)).status).toBe(400);
      expect(await q("SELECT * FROM `village_word_changes`")).toHaveLength(0);
    });

    it("the library holds a person's choices from both histories, and no name, no guest's or investor's words, no model's draft, nothing taken back", async () => {
      expect((await sayHello()).status).toBe(200);
      await note("m-editor", CHANGE);
      await note("m-second", { ...CHANGE, placeId: "camp:words:about", before: "Only guests read this", after: "Only guests read that" });
      await note("m-second", { ...CHANGE, placeId: "page:journey-investor:hero:headline", before: "Investor words", after: "Investor words two" });
      await note("m-editor", { ...CHANGE, placeId: "tools:t1:name", before: "Chat", after: "Talk", reason: "" });
      await note("m-editor", { ...CHANGE, placeId: "tools:t1:name", before: "Talk", after: "Chat", reason: "" });
      await repo.insertDraft(pool, { msgId: "hello1", locale: "es", wordsJson: c("Hola {name}"), wordsText: "Hola {name}", sourceJson: c("Hello {name}, welcome"), sourceText: "Hello {name}, welcome", sourceFiles: null, pagePath: "", drafted: true, madeBy: null }, (await rows("`locale` = 'en'"))[0].id);
      const got = await lines();
      expect(got).toHaveLength(2);
      expect(got.find((l) => l.kind === "app")).toMatchObject({ before: "Hello {name}, welcome", after: "Hello {name}, we are glad you are here", language: "en", why: null });
      expect(got.find((l) => l.kind === "village")).toMatchObject({ before: "Come and see", after: "Come and stay", why: "Warmer", where: "Visit: Headline" });
      expect(JSON.stringify(got)).not.toMatch(/guests|Investor|Name m-|Hola|Talk/);
    });
  });
});
