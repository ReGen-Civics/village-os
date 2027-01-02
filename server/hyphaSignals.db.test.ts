/**
 * THE SIGNALS against a scratch schema and a Hypha made of a function.
 *
 *   1. Nothing goes while the module, the part, the space or the key is missing.
 *   2. Nothing that happened before a kind was switched on is ever sent.
 *   3. No member's name, no figure and nothing about one person leaves.
 *   4. A repeat is the same signal. A failure waits, and after days it says so.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "./db/testDb";
import { adminSignals, runSignals, safeTitle, signalBody, signalSpace, trySignalAgain, type SignalDeps } from "./lib/hypha/signals";
import { loadModuleSettings, setModuleLifecycle } from "./lib/modules";
import { setVariable } from "./lib/variables";

const roster = [{ id: "u1", names: ["José Mora", "José", "Mora", "@jose"] }, { id: "u2", names: ["Ann Lee", "Ann", "Lee"] }, { id: "u3", names: ["Ann Poe", "Ann", "Poe"] }];

describe("where a signal may go", () => {
  it("is the space named in an address of Hypha's own, and nothing else", () => {
    expect(signalSpace("https://app.hypha.earth/en/dho/our-village/agreements")).toEqual({ origin: "https://app.hypha.earth", slug: "our-village" });
    expect(signalSpace("https://app.hypha.earth/dho/our-village")).toMatchObject({ slug: "our-village" });
    for (const bad of [
      "", "our-village", "http://app.hypha.earth/en/dho/x", "https://hypha.earth.example.com/en/dho/x", "https://nothypha.earth/en/dho/x", "https://app.hypha.earth:8443/en/dho/x",
      "https://app.hypha.earth@example.com/en/dho/x", "https://someone@app.hypha.earth/en/dho/x", "https://app.hypha.earth/en/network", "https://app.hypha.earth/en/dho/%2e%2e",
    ]) expect(signalSpace(bad), bad).toBeNull();
  });
});

describe("what a signal may say", () => {
  it("leaves out a title with a person, a figure, an address or a link in it", () => {
    expect(safeTitle("  Quiet   hours at the river ", roster)).toBe("Quiet hours at the river");
    for (const bad of ["Thank you, José", "JOSE's garden", "Ann's shed", "Pay 500 to the kitchen", "Give ٣ away", "€ for tools", "Write to a@b.test", "See www.site.test", "http://x.test", "<b>hi</b>", "", "x".repeat(121)]) {
      expect(safeTitle(bad, roster), bad).toBeNull();
    }
    expect(safeTitle(null, roster)).toBeNull();
    expect(safeTitle("Annual planning", roster), "a name inside another word is no name").toBe("Annual planning");
  });

  it("keeps to Hypha's own limits and falls back to plain words", () => {
    const long = signalBody("quest", "Mend every gate between the orchard and the river path before the rains", "quest:q1", "https://village.test/");
    expect(long.title).toBe("A quest opened");
    expect(long.description).toContain("Mend every gate");
    expect(long.description).toContain("https://village.test/quests");
    expect(signalBody("decision", "Quiet hours", "decision:b1", "http://localhost:5000")).toEqual({
      title: "A decision passed: Quiet hours", description: "The village passed a decision: Quiet hours.", type: "Insight", priority: "low", tags: ["Village"], externalId: "decision:b1",
    });
    expect(signalBody("moon", null, "moon:lunar-9", "").description).toBe("The village closed another moon.");
  });
});

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[hyphaSignals.db.test] TEST_DATABASE_URL not set. The signals outbox is UNCHECKED here.");
}

const HOUR = 60 * 60 * 1000;

describe.skipIf(!configured)("the signals outbox", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;
  let posts: Array<{ url: string; headers: Headers; body: any }> = [];
  let answer: () => Response | Promise<Response>;
  let clock = 0;
  const sql = (q: string, v: unknown[] = []) => pool.query(q, v); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  const landed = (status = 201) => new Response(JSON.stringify({ id: 1, slug: "coh-1", url: "https://app.hypha.earth/en/dho/ours/coherence/signal/coh-1" }), { status });

  async function decision(title: string, over: { subject?: string; status?: string; veto?: Date | null; vetoed?: Date | null } = {}): Promise<string> {
    const id = `bal-${++n}`;
    await sql(
      "INSERT INTO ballots (id, subject_type, subject_ref, open_key, title, doc_markdown, method, weight_mode, unity_pct, quorum_pct, total_weight, electorate_count, opened_by, opens_at, closes_at, status, veto_closes_at, vetoed_at) " +
        "VALUES (?,?,?,?,?,'','majority','equal',50,20,3,3,'u1',NOW(),NOW(),?,?,?)",
      [id, over.subject ?? "mechanics", id, `k:${id}`, title, over.status ?? "passed", over.veto ?? null, over.vetoed ?? null],
    );
    return id;
  }
  const quest = async (title: string, status = "open", example = 0) => {
    const id = `q-${++n}`;
    await sql("INSERT INTO quests (id, title, status, is_example) VALUES (?,?,?,?)", [id, title, status, example]);
    return id;
  };
  const deps = (over: Partial<SignalDeps> = {}): SignalDeps => ({
    pool, moduleOn: true, key: () => "hyk_test_key", roster: async () => roster, season: () => null, origin: () => "https://village.test",
    fetch: async (url, init) => {
      posts.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
      return answer();
    },
    now: () => clock, ...over,
  });
  const governance = async (to: "off" | "members" | "public") =>
    expect(await setModuleLifecycle("governance", to, null, { sharedPasswordPosture: () => false })).toMatchObject({ ok: true });
  const states = async () => {
    const [rows]: any = await sql("SELECT source_key, state, attempts, last_error FROM hypha_signals WHERE source_key NOT LIKE 'start:%' ORDER BY source_key");
    return rows.map((r: any) => [r.source_key, r.state]);
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 }); // module-review-ok: the S5 scratch-schema harness pool
    await loadModuleSettings(pool);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    for (const t of ["hypha_signals", "ballots", "quests", "gratitude_cycles"]) await sql(`DELETE FROM ${t}`);
    posts = [];
    answer = () => landed();
    clock = Date.now();
    await governance("public");
    await setVariable(pool, "hypha.signals", "on");
    await setVariable(pool, "hypha.org_url", "https://app.hypha.earth/en/dho/ours");
    for (const [k, v] of [["decisions", "true"], ["seasons", "false"], ["moons", "false"], ["quests", "false"]]) await setVariable(pool, `hypha.signal_${k}`, v);
  });

  it("sends nothing from before, then each new decision once, with the key where it belongs", async () => {
    await decision("An old one");
    expect(await runSignals(deps())).toMatchObject({ sent: 0 });
    const id = await decision("Quiet hours");
    expect(await runSignals(deps())).toMatchObject({ sent: 1, failed: 0, tell: false });
    expect(await runSignals(deps())).toMatchObject({ sent: 0 });
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe("https://app.hypha.earth/api/v1/spaces/ours/signals");
    expect(posts[0].headers.get("authorization")).toBe("Bearer hyk_test_key");
    expect(posts[0].body).toMatchObject({ title: "A decision passed: Quiet hours", externalId: `decision:${id}` });
    expect(posts[0].body).not.toHaveProperty("author");
    expect((await adminSignals(pool, { moduleOn: true, hasKey: true })).signals).toMatchObject([{ kind: "decision", state: "sent", url: "https://app.hypha.earth/en/dho/ours/coherence/signal/coh-1" }]);
  });

  it("sends nothing while the module, the part, the key or the space is missing", async () => {
    await runSignals(deps());
    await decision("Quiet hours");
    expect(await runSignals(deps({ key: () => "" }))).toBeNull();
    await setVariable(pool, "hypha.org_url", "https://somewhere.test/en/dho/ours");
    expect(await runSignals(deps())).toBeNull();
    await setVariable(pool, "hypha.org_url", "https://app.hypha.earth/en/dho/ours");
    expect(posts).toEqual([]);
    // The key came back: what was waiting still goes.
    expect(await runSignals(deps())).toMatchObject({ sent: 1 });

    const meanwhile = await decision("While it was off");
    expect(await runSignals(deps({ moduleOn: false }))).toBeNull();
    await setVariable(pool, "hypha.signals", "off");
    expect(await runSignals(deps())).toBeNull();
    await setVariable(pool, "hypha.signals", "on");
    expect(await runSignals(deps())).toMatchObject({ sent: 0 });
    expect(await states()).toContainEqual([`decision:${meanwhile}`, "before"]);
    expect(posts).toHaveLength(1);
  });

  it("never sends what is about one person or money, what a veto stopped, or what may still be stopped", async () => {
    await runSignals(deps());
    for (const subject of ["role_seat", "role_unseat", "role_application", "badge_grant", "token_send", "mint_request", "funding_round", "village_launch", "something_new"]) await decision("Quiet hours", { subject });
    await decision("It failed", { status: "failed" });
    await decision("Stopped", { vetoed: new Date() });
    const waiting = await decision("Still open to a veto", { veto: new Date(Date.now() + HOUR) });
    expect(await runSignals(deps())).toMatchObject({ sent: 0 });
    expect(posts).toEqual([]);
    await sql("UPDATE ballots SET veto_closes_at = ? WHERE id = ?", [new Date(Date.now() - HOUR), waiting]);
    expect(await runSignals(deps())).toMatchObject({ sent: 1 });
  });

  it("says only that it happened when the title names a member or a figure, and looks again as it goes", async () => {
    await runSignals(deps());
    await decision("José may keep 300 beans");
    await runSignals(deps());
    expect(posts[0].body).toMatchObject({ title: "A decision passed" });
    expect(JSON.stringify(posts[0].body)).not.toMatch(/Jos|300|beans/);

    // Written down while nobody here was called Bell. By the time it goes, somebody is.
    answer = () => new Response("", { status: 503 });
    await decision("Ring the Bell");
    await runSignals(deps());
    answer = () => landed();
    clock += HOUR;
    await runSignals(deps({ roster: async () => [...roster, { id: "u9", names: ["Bell"] }] }));
    expect(posts[posts.length - 1].body.title).toBe("A decision passed");
    // No names to check against is no reason to send.
    await decision("Another");
    const sent = posts.length;
    await expect(runSignals(deps({ roster: async () => { throw new Error("no roster"); } }))).rejects.toThrow("no roster");
    expect(posts).toHaveLength(sent);
  });

  it("names a decision only while a visitor here could read it too", async () => {
    await runSignals(deps());
    await governance("members");
    await decision("Quiet hours");
    await runSignals(deps());
    expect(posts[0].body).toMatchObject({ title: "A decision passed", description: "The village passed a decision. https://village.test/decisions" });
    await governance("off");
    await decision("Quiet mornings");
    await runSignals(deps());
    expect(posts[1].body.title).toBe("A decision passed");

    // Written down while governance was open to visitors, and closed to them before it went.
    await governance("public");
    answer = () => new Response("", { status: 503 });
    await decision("Quiet evenings");
    await runSignals(deps());
    await governance("members");
    answer = () => landed();
    clock += HOUR;
    await runSignals(deps());
    expect(posts.at(-1)!.body.title).toBe("A decision passed");
    expect(JSON.stringify([posts[0], posts[1], posts.at(-1)])).not.toContain("Quiet");
  });

  it("sends the other kinds only when each is chosen", async () => {
    let season: any = { id: "s1", name: "Season of Rooting" };
    const d = () => deps({ season: () => season });
    await runSignals(d());
    await quest("Mend the gate");
    await sql("INSERT INTO gratitude_cycles (id, cycle_number, starts_at, ends_at, status, clock) VALUES ('lunar-1', 1, NOW(), NOW(), 'closed', 'lunar')");
    expect(await runSignals(d())).toMatchObject({ sent: 0 });

    for (const k of ["seasons", "moons", "quests"]) await setVariable(pool, `hypha.signal_${k}`, "true");
    expect(await runSignals(d()), "all of it was already there").toMatchObject({ sent: 0 });
    season = { id: "s2", name: "Season of Rest" };
    await quest("Paint the hall");
    await quest("Still a draft", "draft");
    await quest("An example", "open", 1);
    await sql("INSERT INTO gratitude_cycles (id, cycle_number, starts_at, ends_at, status, clock) VALUES ('lunar-2', 2, NOW(), NOW(), 'closed', 'lunar'), ('lunar-3', 3, NOW(), NOW(), 'open', 'lunar')");
    expect(await runSignals(d())).toMatchObject({ sent: 3 });
    expect(posts.map((p) => p.body.title).sort()).toEqual(["A moon closed", "A quest opened: Paint the hall", "A season opened: Season of Rest"]);
  });

  it("waits longer each time nobody answers, gives up after days, and goes again when a person asks", async () => {
    await runSignals(deps());
    const id = await decision("Quiet hours");
    answer = () => { throw new Error("connection reset"); };
    expect(await runSignals(deps())).toMatchObject({ failed: 1, tell: false });
    expect(await runSignals(deps()), "not before its time").toMatchObject({ failed: 0 });
    let tries = 1;
    for (let hours = 0; hours < 24 * 6; hours++) {
      clock += HOUR;
      const r = await runSignals(deps());
      if (r!.failed) tries += 1;
      if (r!.tell) break;
    }
    expect(tries).toBe(9);
    expect(await states()).toEqual([[`decision:${id}`, "gave_up"]]);
    clock += 30 * 24 * HOUR;
    expect(await runSignals(deps())).toMatchObject({ failed: 0 });

    const row = (await adminSignals(pool, { moduleOn: true, hasKey: true })).signals[0];
    expect(row).toMatchObject({ state: "gave_up", lastError: "no-answer", attempts: 9 });
    answer = () => landed(200);
    expect(await trySignalAgain(pool, row.id)).toBe(true);
    expect(await trySignalAgain(pool, row.id), "it is waiting now").toBe(false);
    expect(await runSignals(deps())).toMatchObject({ sent: 1 });
    expect(new Set(posts.map((p) => p.body.externalId)).size, "one id however often").toBe(1);
  });

  it("stops at a refused key and says so, and lets one bad signal go without holding the rest", async () => {
    await runSignals(deps());
    await decision("First");
    await decision("Second");
    answer = () => new Response("{}", { status: 401 });
    expect(await runSignals(deps())).toEqual({ sent: 0, failed: 1, tell: true });
    expect(posts, "the second would meet the same answer").toHaveLength(1);
    expect((await states()).map((s: any) => s[1])).toEqual(["waiting", "waiting"]);

    clock += HOUR;
    let first = true;
    answer = () => { const r = first ? new Response("{}", { status: 400 }) : landed(); first = false; return r; };
    expect(await runSignals(deps())).toEqual({ sent: 1, failed: 1, tell: true });
    expect((await states()).map((s: any) => s[1]).sort()).toEqual(["gave_up", "sent"]);
  });

  it("takes a page that is not Hypha's answer for no answer, and keeps no link to anywhere else", async () => {
    await runSignals(deps());
    await decision("Quiet hours");
    for (const page of ["<html>Sign in</html>", "{}", "[]", "null"]) {
      answer = () => new Response(page, { status: 200 });
      expect(await runSignals(deps()), page).toMatchObject({ sent: 0, failed: 1 });
      clock += 24 * HOUR;
    }
    clock += HOUR;
    answer = () => new Response(JSON.stringify({ id: 4, url: "https://elsewhere.test/x" }), { status: 201 });
    expect(await runSignals(deps())).toMatchObject({ sent: 1 });
    expect((await adminSignals(pool, { moduleOn: true, hasKey: true })).signals[0]).toMatchObject({ state: "sent", url: null });
  });

  it("sends once when two copies of the job run together", async () => {
    await runSignals(deps());
    await decision("Quiet hours");
    await Promise.all([1, 2, 3].map(() => runSignals(deps())));
    expect(posts).toHaveLength(1);
  });

  it("never hands out the key", async () => {
    expect(JSON.stringify(await adminSignals(pool, { moduleOn: true, hasKey: true }))).not.toContain("hyk_");
  });
});
