/**
 * THE BEFORE-AND-AFTER PROOF TOOL, proved on a seeded scratch village
 * (docs/POWER_SOURCES.md, "The proof"; server/lib/powerSnapshot.ts).
 *
 * The tool exists so a later migration of power sources can show that nobody
 * gained or lost a power it did not name, and that rolling it back gives the
 * village back exactly. So this suite does that whole dance on real tables:
 * seed a village, snapshot it, make one named change, snapshot again, hold the
 * diff to the named change, roll back, and require the third snapshot to match
 * the first. Every answer about a person is checked against what the gate and
 * the holder counter say on the same rows, never against a number typed here.
 *
 * Above the database suite sit the pure cases: the diff and the expectation
 * check on snapshots built by hand, the twin lists held to the server's own,
 * the season pick, and the builder's planes one at a time.
 *
 * Every person here is invented.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Pool } from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { guardPool, runReadOnly } from "./db/readOnlyRequest";
import {
  AGENT_NEVER_KEYS_TWIN,
  buildPowerSnapshot,
  checkExpected,
  diffIsEmpty,
  diffLines,
  diffSnapshots,
  holdersOf,
  powersOf,
  readPowerSnapshot,
  runningSeasonOf,
  sourceKey,
  type PersonPower,
  type PowerSnapshot,
  type SnapshotInput,
} from "./lib/powerSnapshot";

const ROOT = path.resolve(__dirname, "..");
/*
 * Every date is measured from the real clock, never fixed: the holder counter reads `new Date()` itself, so a
 * fixed "now" here would turn into a date bomb the day the real clock passed a term written beside it.
 */
const NOW = new Date();
const DAY = 86_400_000;
const PAST = new Date(NOW.getTime() - 58 * DAY).toISOString();
const ENDED = new Date(NOW.getTime() - DAY).toISOString();
const AHEAD = new Date(NOW.getTime() + 120 * DAY).toISOString();

function power(s: PowerSnapshot, userId: string, cap: string): PersonPower | undefined {
  return s.people.find((p) => p.userId === userId)?.powers.find((x) => x.capability === cap);
}

/** A village as rows, small enough to read in one go. Each case changes one thing. */
function village(over: Partial<SnapshotInput> = {}): SnapshotInput {
  return {
    now: NOW,
    users: [
      { id: "u-iris", role: "admin", isAgent: false, isExample: false, email: "iris@example.invalid", membershipGranted: true, stageGranted: null },
      { id: "u-tomas", role: "founder", isAgent: false, isExample: false, email: "tomas@example.invalid", membershipGranted: true, stageGranted: null },
      { id: "u-noor", role: "member", isAgent: false, isExample: false, email: "noor@example.invalid", membershipGranted: true, stageGranted: null },
      { id: "u-pell", role: "member", isAgent: false, isExample: false, email: "pell@example.invalid", membershipGranted: true, stageGranted: null },
      { id: "u-bot", role: "member", isAgent: true, isExample: false, email: "bot@example.invalid", membershipGranted: true, stageGranted: null },
    ],
    roles: [
      { id: "treasury", name: "Treasury", capabilities: ["role.pay", "cash.pay"], isExample: false },
      { id: "keepers", name: "Library Keepers", capabilities: ["library.keep"], isExample: false },
      { id: "vouchers", name: "Vouchers", capabilities: ["member.superVouch"], isExample: false },
      { id: "steward", name: "Steward", capabilities: ["steward.veto", "role.pay"], isExample: false },
    ],
    holdings: [
      { id: "h1", roleId: "treasury", userId: "u-noor", grantedBy: "u-iris", grantedAt: PAST, termEndsAt: null, seasonId: null },
      { id: "h2", roleId: "keepers", userId: "u-pell", grantedBy: "u-iris", grantedAt: PAST, termEndsAt: null, seasonId: null },
    ],
    bridged: [],
    awards: [],
    grants: [],
    village: [],
    rungs: {},
    context: { launched: false, gameStarted: false, badgesLive: true, currentSeasonId: "s-2026", cadence: "season_turn", dormantBadgeIds: [] },
    ...over,
  };
}

describe("a snapshot built from rows: one plane at a time", () => {
  it("names the role a member holds a power through, with its dates", async () => {
    const s = await buildPowerSnapshot(village());
    const p = power(s, "u-noor", "role.pay");
    expect(p?.held).toBe(true);
    expect(p?.sources).toEqual([{ kind: "role", ref: "treasury", since: PAST, until: null, grantedBy: "u-iris" }]);
    expect(p?.counted).toBe(true);
  });

  it("names the title for an admin and a founder, on a key the village does not hold", async () => {
    const s = await buildPowerSnapshot(village());
    expect(power(s, "u-iris", "role.pay")?.sources.map((x) => x.kind)).toEqual(["title"]);
    // A founder holds role.pay twice over: the title's short-circuit, and by name (Q29), which the pay door counts.
    expect(power(s, "u-tomas", "role.pay")?.sources).toEqual([
      { kind: "title", ref: "founder", since: null, until: null },
      { kind: "title", ref: "founder", via: "by name", since: null, until: null },
    ]);
    expect(power(s, "u-tomas", "role.pay")?.counted).toBe(true);
    expect(power(s, "u-tomas", "library.keep")?.sources).toEqual([{ kind: "title", ref: "founder", since: null, until: null }]);
    // The counter leaves the title out by design, and that is not reported as a disagreement.
    expect(power(s, "u-iris", "role.pay")?.counted).toBe(false);
    expect(s.disagreements.filter((d) => d.userId === "u-iris" || d.userId === "u-tomas")).toEqual([]);
  });

  it("drops the title on a key the village holds, and keeps the role that holds it", async () => {
    const s = await buildPowerSnapshot(
      village({ village: [{ capability: "cash.pay", holderRoleId: "treasury", movedByBallotId: "bal-1", movedByUserId: null, movedAt: PAST }] }),
    );
    expect(power(s, "u-iris", "cash.pay")?.held ?? false).toBe(false);
    expect(power(s, "u-noor", "cash.pay")?.held).toBe(true);
    expect(s.village).toEqual([{ capability: "cash.pay", holderRoleId: "treasury", movedByBallotId: "bal-1", movedByUserId: null, movedAt: PAST, counts: true }]);
  });

  it("lets a holding with a term that ran out grant nothing", async () => {
    const s = await buildPowerSnapshot(
      village({ holdings: [{ id: "h2", roleId: "keepers", userId: "u-pell", grantedBy: null, grantedAt: PAST, termEndsAt: ENDED, seasonId: null }] }),
    );
    expect(power(s, "u-pell", "library.keep")).toBeUndefined();
  });

  it("shows two sources when a member holds one power two ways", async () => {
    const s = await buildPowerSnapshot(
      village({ awards: [{ userId: "u-pell", badgeId: "b-keeper", awardedBy: "u-iris", awardedAt: PAST, expiresAt: null, capabilities: ["library.keep"], denies: [] }] }),
    );
    const p = power(s, "u-pell", "library.keep");
    expect(p?.held).toBe(true);
    expect(p?.sources.map(sourceKey)).toEqual(["badge:b-keeper until taken away", "role:keepers until taken away"]);
  });

  it("a warning badge's deny beats the role, and is named", async () => {
    const s = await buildPowerSnapshot(
      village({ awards: [{ userId: "u-pell", badgeId: "b-warn", awardedBy: "u-iris", awardedAt: PAST, expiresAt: null, capabilities: [], denies: ["library.keep"] }] }),
    );
    const p = power(s, "u-pell", "library.keep");
    expect(p?.held).toBe(false);
    expect(p?.deniedBy).toEqual(["b-warn"]);
    expect(p?.counted).toBe(false);
  });

  it("a sleeping seasonal badge grants nothing, and the badges module off reads no badge at all", async () => {
    const award = { userId: "u-noor", badgeId: "b-keeper", awardedBy: null, awardedAt: PAST, expiresAt: null, capabilities: ["library.keep"], denies: [] };
    const asleep = await buildPowerSnapshot(village({ awards: [award], context: { ...village().context, dormantBadgeIds: ["b-keeper"] } }));
    expect(power(asleep, "u-noor", "library.keep")).toBeUndefined();
    const off = await buildPowerSnapshot(village({ awards: [award], context: { ...village().context, badgesLive: false } }));
    expect(power(off, "u-noor", "library.keep")).toBeUndefined();
  });

  it("names a power that reaches somebody through a seat on the org chart", async () => {
    const s = await buildPowerSnapshot(
      village({ bridged: [{ id: "seat:a1:keepers", roleId: "keepers", userId: "u-noor", grantedAt: PAST, termEndsAt: null, viaOrgRoleId: "r-library" }] }),
    );
    expect(power(s, "u-noor", "library.keep")?.sources).toEqual([{ kind: "seat", ref: "keepers", via: "r-library", since: PAST, until: null }]);
  });

  it("names the greater key a carried power comes through", async () => {
    const s = await buildPowerSnapshot(
      village({ holdings: [{ id: "h3", roleId: "vouchers", userId: "u-pell", grantedBy: null, grantedAt: PAST, termEndsAt: null, seasonId: null }] }),
    );
    expect(power(s, "u-pell", "member.vouch")?.sources).toEqual([
      { kind: "role", ref: "vouchers", carriedBy: "member.superVouch", since: PAST, until: null, grantedBy: null },
    ]);
  });

  it("an agent gains nothing from a role or a badge, and the holder count leaves it out too", async () => {
    const s = await buildPowerSnapshot(
      village({
        holdings: [...village().holdings, { id: "h4", roleId: "treasury", userId: "u-bot", grantedBy: "u-iris", grantedAt: PAST, termEndsAt: null, seasonId: null }],
        awards: [{ userId: "u-bot", badgeId: "b-keeper", awardedBy: "u-iris", awardedAt: PAST, expiresAt: null, capabilities: ["library.keep"], denies: [] }],
      }),
    );
    expect(power(s, "u-bot", "role.pay")?.held ?? false).toBe(false);
    expect(power(s, "u-bot", "role.pay")?.sources ?? []).toEqual([]);
    expect(power(s, "u-bot", "library.keep")?.held ?? false).toBe(false);
    // The holder count masks agents as the gate does (docs/POWER_SOURCES.md, 2.9), so it and the gate agree.
    expect(power(s, "u-bot", "role.pay")?.counted ?? false).toBe(false);
    expect(power(s, "u-bot", "library.keep")?.counted ?? false).toBe(false);
    expect(s.disagreements).toEqual([]);
  });

  it("records the holder's door: open to the title before launch, shut after it while a steward sits, and a founder holds pay by name", async () => {
    const before = await buildPowerSnapshot(village());
    expect(power(before, "u-iris", "role.pay")?.standing).toBe("admin-before-launch");
    expect(power(before, "u-tomas", "role.pay")?.standing).toBe("holder");
    const seated = [...village().holdings, { id: "h5", roleId: "steward", userId: "u-pell", grantedBy: "bal-launch", grantedAt: PAST, termEndsAt: AHEAD, seasonId: "s-2026" }];
    const after = await buildPowerSnapshot(village({ holdings: seated, context: { ...village().context, launched: true, gameStarted: true } }));
    expect(after.context.stewardSeatHolders).toEqual(["u-pell"]);
    // An admin who holds no role carrying role.pay is refused by the pay door after launch; a founder holds it by name (Q29).
    expect(power(after, "u-iris", "role.pay")?.standing).toBeNull();
    expect(power(after, "u-tomas", "role.pay")?.held).toBe(true);
    expect(power(after, "u-tomas", "role.pay")?.standing).toBe("holder");
    expect(power(after, "u-noor", "role.pay")?.standing).toBe("holder");
    expect(power(after, "u-pell", "role.pay")?.standing).toBe("holder");
  });
});

describe("the one read's two questions", () => {
  it("who holds a power and why a person holds what they hold come from the same walk", async () => {
    const award = { userId: "u-pell", badgeId: "b-keeper", awardedBy: "u-iris", awardedAt: PAST, expiresAt: null, capabilities: ["library.keep"], denies: [] };
    const s = await buildPowerSnapshot(village({ awards: [award] }));
    const keepers = holdersOf(s, "library.keep");
    expect(keepers.map((h) => h.userId)).toEqual(["u-iris", "u-pell", "u-tomas"]);
    expect(keepers.find((h) => h.userId === "u-pell")?.sources.map(sourceKey)).toEqual(["badge:b-keeper until taken away", "role:keepers until taken away"]);
    const pells = powersOf(s, "u-pell");
    expect(pells.every((p) => p.held)).toBe(true);
    for (const p of pells) expect(holdersOf(s, p.capability).some((h) => h.userId === "u-pell")).toBe(true);
    expect(powersOf(s, "u-nobody")).toEqual([]);
  });
});

describe("the diff and the named changes", () => {
  it("lists a lost power, a source that went while the power stayed, and holds both to the names", async () => {
    const award = { userId: "u-pell", badgeId: "b-keeper", awardedBy: "u-iris", awardedAt: PAST, expiresAt: null, capabilities: ["library.keep"], denies: [] };
    const award2 = { ...award, userId: "u-noor" };
    const a = await buildPowerSnapshot(village({ awards: [award, award2] }));
    const b = await buildPowerSnapshot(village());
    const d = diffSnapshots(a, b);
    expect(d.gained).toEqual([]);
    expect(d.lost).toEqual([{ userId: "u-noor", capability: "library.keep" }]);
    expect(d.sources).toEqual(
      expect.arrayContaining([{ userId: "u-pell", capability: "library.keep", added: [], removed: ["badge:b-keeper until taken away"] }]),
    );
    expect(checkExpected(d, { lost: [{ userId: "u-noor", capability: "library.keep" }] }).ok).toBe(true);
    const unnamed = checkExpected(d, {});
    expect(unnamed.ok).toBe(false);
    expect(unnamed.unexpected).toEqual([{ userId: "u-noor", capability: "library.keep", change: "lost" }]);
    const overNamed = checkExpected(d, { lost: [{ userId: "u-noor", capability: "library.keep" }], gained: [{ userId: "u-pell", capability: "role.pay" }] });
    expect(overNamed.missing).toEqual([{ userId: "u-pell", capability: "role.pay", change: "gained" }]);
    expect(diffLines(d)).toContain("LOST    u-noor  library.keep");
  });

  it("a snapshot against itself is empty, and a context that moved is reported", async () => {
    const a = await buildPowerSnapshot(village());
    expect(diffIsEmpty(diffSnapshots(a, a))).toBe(true);
    const b = await buildPowerSnapshot(village({ context: { ...village().context, currentSeasonId: "s-2027" } }));
    const d = diffSnapshots(a, b);
    expect(d.context).toEqual(["season: s-2026 then s-2027"]);
    expect(diffIsEmpty(d)).toBe(false);
  });

  it("refuses two snapshots of different shapes", async () => {
    const a = await buildPowerSnapshot(village());
    expect(() => diffSnapshots(a, { ...a, version: a.version + 1 })).toThrow(/different shapes/);
  });
});

describe("the twins this tool keeps, held to the originals", () => {
  it("the agent's never-keys are the server's own list", () => {
    const src = fs.readFileSync(path.join(ROOT, "server", "index.ts"), "utf8");
    const m = src.match(/const AGENT_NEVER_KEYS = \[([^\]]*)\] as const;/);
    expect(m, "AGENT_NEVER_KEYS moved in server/index.ts; point this test and the twin at its new home").not.toBeNull();
    const server = m![1].split(",").map((s) => s.trim().replace(/^"|"$/g, "")).filter(Boolean);
    expect([...AGENT_NEVER_KEYS_TWIN].sort()).toEqual(server.sort());
  });

  it("the running season is the latest begun and not ended, and an open end runs on", () => {
    const seasons = [
      { id: "a", startsOn: "2026-03-01", endsOn: "2026-09-01" },
      { id: "b", startsOn: "2026-09-01", endsOn: "", patternId: "p-rains" },
      { id: "c", startsOn: "2027-03-01", endsOn: "2027-09-01" },
    ];
    expect(runningSeasonOf(seasons, "2026-11-28")).toEqual({ id: "b", patternId: "p-rains" });
    expect(runningSeasonOf(seasons, "2026-08-31")).toEqual({ id: "a", patternId: null });
    expect(runningSeasonOf(seasons, "2026-01-01")).toBeNull();
  });
});

function runCli(args: string[], env: Record<string, string | undefined> = {}): { code: number; out: string } {
  try {
    const out = execFileSync(process.execPath, ["--import", "tsx", path.join("scripts", "power-snapshot.ts"), ...args], {
      cwd: ROOT,
      env: { ...process.env, ...env },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { code: 0, out };
  } catch (e: any) {
    return { code: Number(e.status ?? 2), out: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

describe("the command line's diff, by its exit code", () => {
  let dir: string;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "power-snapshot-"));
  });
  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("fails on an unnamed loss, passes when the loss is named, and passes strict on itself", async () => {
    const award = { userId: "u-noor", badgeId: "b-keeper", awardedBy: "u-iris", awardedAt: PAST, expiresAt: null, capabilities: ["library.keep"], denies: [] };
    const before = path.join(dir, "before.json");
    const after = path.join(dir, "after.json");
    const named = path.join(dir, "named.json");
    fs.writeFileSync(before, JSON.stringify(await buildPowerSnapshot(village({ awards: [award] }))));
    fs.writeFileSync(after, JSON.stringify(await buildPowerSnapshot(village())));
    fs.writeFileSync(named, JSON.stringify({ lost: [{ userId: "u-noor", capability: "library.keep" }] }));
    const bare = runCli(["diff", before, after]);
    expect(bare.code, bare.out).toBe(1);
    expect(bare.out).toContain("LOST    u-noor  library.keep");
    const held = runCli(["diff", before, after, "--expect", named]);
    expect(held.code, held.out).toBe(0);
    const same = runCli(["diff", before, before, "--strict"]);
    expect(same.code, same.out).toBe(0);
    expect(runCli(["diff", before]).code).toBe(2);
  }, 60_000);
});

const configured = testDbConfigured();

describe.skipIf(!configured)("a seeded scratch village, before, after and back", () => {
  let db: TestDb;
  let pool: Pool;
  const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: the suite's fixture helper onto the scratch schema it provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = guardPool(testPool(db, { connectionLimit: 4 }));
    const people: Array<[string, string, number]> = [
      ["u-iris", "admin", 0],
      ["u-tomas", "founder", 0],
      ["u-noor", "member", 0],
      ["u-pell", "member", 0],
      ["u-sade", "member", 0],
      ["u-ken", "member", 0],
      ["u-bot", "member", 1],
    ];
    for (const [id, role, agent] of people) {
      await q( // module-review-ok: fixture SQL against the S5 scratch schema
        "INSERT INTO users (id, name, email, password_hash, role, is_agent, membership_granted) VALUES (?,?,?,?,?,?,1)",
        [id, id.slice(2), `${id}@example.invalid`, "x", role, agent || null],
      );
    }
    const roles: Array<[string, string[]]> = [
      ["treasury", ["role.pay", "cash.pay"]],
      ["keepers", ["library.keep"]],
      ["vouchers", ["member.superVouch"]],
      ["gardeners", ["quest.consent"]],
    ];
    for (const [id, caps] of roles) {
      await q("INSERT INTO roles (id, name, description, capabilities, sort_order) VALUES (?,?,?,?,0)", [id, id, "", JSON.stringify(caps)]); // module-review-ok: fixture SQL against the S5 scratch schema
    }
    const holders: Array<[string, string, string, Date | null]> = [
      ["h-noor", "treasury", "u-noor", null],
      ["h-bot", "treasury", "u-bot", null],
      ["h-pell", "keepers", "u-pell", null],
      ["h-sade", "keepers", "u-sade", new Date("2026-01-01T00:00:00.000Z")],
      ["h-ken", "vouchers", "u-ken", null],
    ];
    for (const [id, roleId, userId, ends] of holders) {
      await q("INSERT INTO role_holders (id, role_id, user_id, granted_by, term_ends_at) VALUES (?,?,?,?,?)", [id, roleId, userId, "u-iris", ends]); // module-review-ok: fixture SQL against the S5 scratch schema
    }
    await q("INSERT INTO module_settings (module_id, lifecycle) VALUES ('badges','members')"); // module-review-ok: switching the badges module on in the scratch schema
    await q("INSERT INTO badges (id, name, kind, capabilities, denies, active) VALUES (?,?,?,?,?,1)", ["b-keeper", "Keeper", "granted", JSON.stringify(["library.keep"]), "[]"]); // module-review-ok: fixture SQL against the S5 scratch schema
    await q("INSERT INTO badges (id, name, kind, capabilities, denies, active) VALUES (?,?,?,?,?,1)", ["b-warn", "Pause", "warning", "[]", JSON.stringify(["role.pay"])]); // module-review-ok: fixture SQL against the S5 scratch schema
    for (const [id, badge, user] of [["a-pell", "b-keeper", "u-pell"], ["a-noor", "b-keeper", "u-noor"], ["a-bot", "b-keeper", "u-bot"]]) {
      await q("INSERT INTO badge_awards (id, badge_id, user_id, awarded_by) VALUES (?,?,?,?)", [id, badge, user, "u-iris"]); // module-review-ok: fixture SQL against the S5 scratch schema
    }
    await q("INSERT INTO capability_holding (capability, holder_role_id, moved_by_ballot_id) VALUES ('cash.pay','treasury','bal-fixture')"); // module-review-ok: fixture SQL against the S5 scratch schema
    await q("INSERT INTO org_roles (id, name, seats) VALUES ('r-garden', 'Garden seat', 1)"); // module-review-ok: fixture SQL against the S5 scratch schema
    await q("INSERT INTO org_role_power_groups (org_role_id, role_id) VALUES ('r-garden', 'gardeners')"); // module-review-ok: fixture SQL against the S5 scratch schema
    await q( // module-review-ok: fixture SQL against the S5 scratch schema
      "INSERT INTO org_role_assignments (id, org_role_id, holder_kind, user_id, holder_key) VALUES ('s-sade', 'r-garden', 'member', 'u-sade', 'u-sade')",
    );
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  const snap = () => runReadOnly("power snapshot test", () => readPowerSnapshot(pool));

  it("reads only: the same pool refuses a write inside the same guard", async () => {
    await expect(runReadOnly("control", () => q("INSERT INTO badges (id, name) VALUES ('b-x', 'X')"))).rejects.toThrow(/only reads/);
    await expect(snap()).resolves.toMatchObject({ version: 1 });
  });

  it("says who holds what and through which source, the way the gate and the counter do", async () => {
    const s = await snap();
    expect(s.context.badgesLive).toBe(true);
    expect(power(s, "u-noor", "role.pay")?.sources.map(sourceKey)).toEqual(["role:treasury until taken away"]);
    expect(power(s, "u-noor", "cash.pay")?.held).toBe(true);
    // The village holds cash.pay, so the admin's title no longer reaches it.
    expect(power(s, "u-iris", "cash.pay")?.held ?? false).toBe(false);
    expect(power(s, "u-iris", "role.pay")?.sources.map((x) => x.kind)).toEqual(["title"]);
    expect(power(s, "u-pell", "library.keep")?.sources.map(sourceKey)).toEqual(["badge:b-keeper until taken away", "role:keepers until taken away"]);
    expect(power(s, "u-noor", "library.keep")?.sources.map(sourceKey)).toEqual(["badge:b-keeper until taken away"]);
    expect(power(s, "u-sade", "library.keep")).toBeUndefined();
    expect(power(s, "u-sade", "quest.consent")?.sources).toEqual([expect.objectContaining({ kind: "seat", ref: "gardeners", via: "r-garden" })]);
    expect(power(s, "u-ken", "member.vouch")?.sources).toEqual([expect.objectContaining({ kind: "role", ref: "vouchers", carriedBy: "member.superVouch" })]);
    expect(power(s, "u-bot", "role.pay")?.held ?? false).toBe(false);
    expect(power(s, "u-bot", "library.keep")?.held ?? false).toBe(false);
    expect(s.disagreements).toEqual([]);
    expect(s.village.map((v) => v.capability)).toEqual(["cash.pay"]);
  });

  it("proves one named change and its way back", async () => {
    const before = await snap();
    // The change: take the keeper badge away from Noor, and lift Noor's pay through a warning badge.
    await q("DELETE FROM badge_awards WHERE id = 'a-noor'"); // module-review-ok: fixture SQL against the S5 scratch schema
    await q("INSERT INTO badge_awards (id, badge_id, user_id, awarded_by) VALUES ('a-warn', 'b-warn', 'u-noor', 'u-iris')"); // module-review-ok: fixture SQL against the S5 scratch schema
    const after = await snap();
    const d = diffSnapshots(before, after);
    expect(d.gained).toEqual([]);
    expect(d.lost).toEqual([
      { userId: "u-noor", capability: "library.keep" },
      { userId: "u-noor", capability: "role.pay" },
    ]);
    const named = { lost: [{ userId: "u-noor", capability: "library.keep" }, { userId: "u-noor", capability: "role.pay" }] };
    expect(checkExpected(d, named)).toEqual({ ok: true, unexpected: [], missing: [] });
    // Naming only half of it is caught.
    expect(checkExpected(d, { lost: [named.lost[0]] }).unexpected).toEqual([{ userId: "u-noor", capability: "role.pay", change: "lost" }]);

    // The way back.
    await q("DELETE FROM badge_awards WHERE id = 'a-warn'"); // module-review-ok: fixture SQL against the S5 scratch schema
    await q("INSERT INTO badge_awards (id, badge_id, user_id, awarded_by) VALUES ('a-noor', 'b-keeper', 'u-noor', 'u-iris')"); // module-review-ok: fixture SQL against the S5 scratch schema
    const back = await snap();
    const round = diffSnapshots(before, back);
    expect(diffLines(round)).toEqual([]);
    expect(diffIsEmpty(round)).toBe(true);
  });

  it("the command line takes the same snapshot from DATABASE_URL, read-only", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "power-snapshot-db-"));
    try {
      const out = path.join(dir, "village.json");
      const r = runCli(["snapshot", "--out", out], { DATABASE_URL: db.url });
      expect(r.code, r.out).toBe(0);
      const s = JSON.parse(fs.readFileSync(out, "utf8")) as PowerSnapshot;
      expect(power(s, "u-noor", "role.pay")?.held).toBe(true);
      expect(s.limits.length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
