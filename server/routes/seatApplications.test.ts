/**
 * THE MEMBER DOOR OVER REAL HTTP AND A REAL SCHEMA (seat settings PR4).
 *
 * What is pinned, each against the route as it ships and the S5 scratch schema:
 *
 *   - every read answers 401 to a visitor and a signed-in guest, BEFORE the
 *     database is touched (the pool throws);
 *   - an application is judged by `parseSeatSettings`, and an example seat, a
 *     full seat and more than five seats are refused;
 *   - who adopts: a ballot when the village holds `org.seat` or nobody does; a
 *     holder when a live holder who is not the candidate exists; and the
 *     SELF-DEALING FALLTHROUGH, where a candidate who is the only holder goes to
 *     a ballot;
 *   - a holder who is the candidate is refused at :id/adopt, and the other
 *     holder adopts (control);
 *   - the closer re-reads the stored row and COUNTS THE SEATS AGAIN at landing,
 *     holding the whole application (`held-full`) when a place filled while the
 *     vote ran, with a control that seats when the place is still free;
 *   - a candidate already seated is renewed: the old seating ends and a new
 *     one carries the application's terms and term (red team G1);
 *   - the ballot's title and document carry no amount, currency, candidate
 *     name, note or hash, against a control fixture that carries every one;
 *   - withdrawing while voting withdraws the ballot;
 *   - `starts_at` in the future: adopted, nobody seated, then seated on the day
 *     by `seatFromApplication`;
 *   - one application over three seats seats all three on one term.
 *
 * Every figure is fake: XTS is the ISO 4217 code reserved for testing.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hasCapability, type CapabilityCtx } from "../../shared/capabilities";
import type { SeatCalendar } from "../../shared/seatTerms";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { ballotById, openBallotFor } from "../lib/ballots";
import type { LandingDeps, SubjectCloser } from "../lib/applyDue";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { latestBallotsFor, readApplication, rewriteTermsOffer, seatingsHolding, setTogether } from "../repos/seatApplications";
import { register, seatFromApplication } from "./seatApplications";
import { WAITING_COPY, WAITING_URL } from "../../shared/waitingOnYou";
import { loadVariables } from "../lib/variables";
import { GOAL_LIMITS } from "../../shared/proposalGoals";

const LADDER = ["visitor", "guest", "member"];
const DAY = 24 * 60 * 60 * 1000;

const PEOPLE: Record<string, { id: string; name: string }> = {
  "u-ana": { id: "u-ana", name: "Ana Quillfeather", email: "ana@example.test" } as any,
  "u-hal": { id: "u-hal", name: "Hal Keeper" },
  "u-ivo": { id: "u-ivo", name: "Ivo Lantern" },
  "u-guest": { id: "u-guest", name: "Gale Visitor" },
};

/** Terms carrying money, so the ballot privacy test has something to leak. */
const MONEY_TERMS = {
  v: 1,
  pay: { kind: "fixed", currency: "XTS", amountMinor: 4321000, per: "month", note: "Stipend reviewed with the stewards." },
  allowance: { kind: "flat", currency: "XTS", amountMinor: 87600, per: "month" },
  bonus: { kind: "equity", capWords: "up to a small share, rated each moon" },
};
const NOTE = "I kept the orchard ledger for the whole of last season.";
const DELIVERABLES = "By the end of the season two more people can run the orchard ledger without me.";

const CALENDAR: SeatCalendar = {
  seasons: [
    { id: "s-now", startsOn: "2026-01-01", endsOn: "2029-12-31" },
    { id: "s-next", startsOn: "2029-12-31", endsOn: "2031-01-01" },
  ],
  currentSeasonId: "s-now",
  timezone: "UTC",
};

const configured = testDbConfigured();
if (!configured) console.warn("[seatApplications] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

interface State {
  viewer: { id: string; stage: string } | null;
  villageHeld: string[];
  holders: string[];
  /** Powers the reader holds through a role, for a case that needs one (the capability ctx's roleCapabilities). */
  roleCaps?: string[];
  pool: () => any;
}

function harness() {
  const state: State = {
    viewer: null,
    villageHeld: [],
    holders: [],
    pool: () => {
      throw new Error("the database was read before the gate answered");
    },
  };
  const mails: any[] = [];
  const notices: Array<{ userId: string; type: string; title: string; body?: string | null; link?: string | null; dedupeKey: string }> = [];
  const closers: Record<string, SubjectCloser> = {};
  let server: http.Server;
  let base = "";

  const landing = {
    vetoHours: () => 72,
    autoApplyEnabled: () => true,
    stewardCouncil: () => false,
    stewardVetoTiers: () => "all",
    consentNoticeHours: () => 0,
    nextBoundaryAfter: (after: Date) => new Date(after.getTime() + 20 * DAY),
    cycleNumberAt: () => 1,
    landingExpiryCycles: () => 3,
    closerFor: (t: string) => closers[t],
    notify: async () => {},
    endedUnclosedCycle: async () => false,
    waitsForCycleClose: () => false,
    snapsToBoundary: () => false,
  };

  const start = async () => {
    const app = express();
    app.use(express.json());
    register(app, {
      // A fresh identity confirmation (PR5), so money terms align without the re-confirm here; alignments.test.ts covers a stale one.
      authedUser: async () =>
        state.viewer
          ? { ...(PEOPLE[state.viewer.id] ?? { id: state.viewer.id, name: "Someone" }), tokenVersion: 0, prefs: { identityConfirmedAt: { at: Date.now(), v: 0 } } }
          : null,
      capabilityCtx: async () =>
        ({
          stageIndex: LADDER.indexOf(state.viewer?.stage ?? "visitor"),
          stageIndexOf: (id: string) => LADDER.indexOf(id),
          roleCapabilities: [...(state.roleCaps ?? [])],
          villageHeld: [...state.villageHeld],
        }) as unknown as CapabilityCtx,
      // The one gate's shape: refuse with the route's own refusal unless the reader holds the key.
      guardCapability: async (_req: any, res: any, cap: any, refusal?: { status: number; body: Record<string, unknown> }) => {
        const ctx = {
          stageIndex: LADDER.indexOf(state.viewer?.stage ?? "visitor"),
          stageIndexOf: (id: string) => LADDER.indexOf(id),
          roleCapabilities: [],
        } as unknown as CapabilityCtx;
        if (state.viewer && hasCapability(cap, ctx)) return true;
        res.status(refusal?.status ?? 401).json(refusal?.body ?? { error: "auth_required" });
        return false;
      },
      getPool: () => state.pool(),
      notify: async (input: any) => {
        notices.push(input);
        return { inserted: true } as any;
      },
      notifyAdmins: async () => {},
      postEmail: async (email: any) => {
        mails.push(email);
        return { status: "sent", messageId: "m-1" } as any;
      },
      projectName: () => "Test Village",
      overLimit: async () => false,
      members: { byId: async (id: string) => PEOPLE[id] ?? null, all: async () => Object.values(PEOPLE) } as any,
      firstName: (n: string) => String(n ?? "").split(" ")[0] ?? "",
      liveHoldersOf: async () => [...state.holders],
      rolesCarrying: () => [{ id: "role-stewards", name: "Stewards" }],
      loadRoleHolders: () => state.holders.map((userId) => ({ roleId: "role-stewards", userId })),
      roleBallotSetup: async () => ({
        method: "majority",
        dials: { unityPct: 50, quorumPct: 0 },
        snapshot: { mode: "equal", token: null },
        tokenProblem: null,
        electorate: Object.keys(PEOPLE).filter((id) => id !== "u-guest").map((userId) => ({ userId, weight: 1 })),
        durationDays: 7,
      }),
      seatCalendar: () => CALENDAR,
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      landingDeps: () => ({ pool: state.pool(), ...landing }) as unknown as LandingDeps,
      closers,
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("the test server did not report a port");
    base = `http://127.0.0.1:${addr.port}`;
  };
  const stop = () => new Promise<void>((resolve) => server?.close(() => resolve()));
  const call = async (method: string, url: string, body?: unknown) => {
    const res = await fetch(`${base}${url}`, { // module-review-ok: this suite's own loopback server, not an outbound call
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
  };
  return { state, notices, mails, closers, start, stop, call };
}

describe("the reads refuse everyone below the member rung", () => {
  const h = harness();
  beforeAll(h.start);
  afterAll(h.stop);

  it("a visitor gets 401 on the list and on one, and the database is never read", async () => {
    h.state.viewer = null;
    for (const url of ["/api/governance/role-applications", "/api/governance/role-applications/sa-0123456789abcdef"]) {
      const r = await h.call("GET", url);
      expect(r.status, url).toBe(401);
      expect(r.body).not.toHaveProperty("applications");
      expect(r.body).not.toHaveProperty("application");
    }
  });

  it("a signed-in guest gets 401 too, and cannot apply", async () => {
    h.state.viewer = { id: "u-guest", stage: "guest" };
    expect((await h.call("GET", "/api/governance/role-applications")).status).toBe(401);
    expect((await h.call("POST", "/api/governance/role-applications", { seatIds: ["x"] })).status).toBe(403);
  });

  it("registers the role_application closer into the table it is handed", () => {
    expect(typeof h.closers.role_application?.settle).toBe("function");
    expect(typeof h.closers.role_application?.execute).toBe("function");
    expect(typeof h.closers.role_application?.onWithdraw).toBe("function");
  });
});

describe.skipIf(!configured)("applying, adopting and seating, on a real schema", () => {
  const h = harness();
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    h.state.pool = () => pool;
    await h.start();
  });

  afterAll(async () => {
    await h.stop();
    await pool?.end();
    await db?.drop();
  });

  beforeEach(() => {
    h.state.viewer = { id: "u-ana", stage: "member" };
    h.state.villageHeld = [];
    h.state.holders = [];
    h.notices.length = 0;
  });

  /** A fresh seat of this village's own, with `places` places. */
  const seat = async (name: string, places = 1, aim: string | null = null) => {
    n += 1;
    return createOrgRole(pool, { id: `seat-${n}-${name.toLowerCase().replace(/[^a-z]+/g, "-")}`, name, seats: places, aim });
  };

  const apply = (body: Record<string, unknown>) =>
    h.call("POST", "/api/governance/role-applications", { deliverables: DELIVERABLES, fitStatement: NOTE, seatSettings: { v: 1 }, ...body });

  const seatingsOf = async (userId: string, seatId: string) =>
    (
      await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
        "SELECT id, application_id, term_ends_at, season_id FROM org_role_assignments WHERE user_id = ? AND org_role_id = ? AND ended_at IS NULL",
        [userId, seatId],
      )
    )[0];

  /** Run the closer's landing half on an application's open ballot, as the dispatcher would. */
  const land = async (applicationId: string) => {
    const ballot = await openBallotFor(pool, "role_application", applicationId);
    if (!ballot) throw new Error("no open ballot for the application");
    return h.closers.role_application!.execute!(ballot, "governance");
  };

  // ── Validation ───────────────────────────────────────────────────────────

  it("judges the terms with parseSeatSettings, and refuses payment details in the words", async () => {
    const s = await seat("Ledger keeper");
    const voice = await apply({ seatIds: [s], seatSettings: { v: 1, voice: 3 } });
    expect(voice.status).toBe(400);
    expect(voice.body.error).toMatch(/Voice is never a term/);
    const digits = await apply({ seatIds: [s], fitStatement: "Pay me at 1234 5678 9012 please, I kept the ledger." });
    expect(digits.status).toBe(400);
    expect(digits.body.field).toBe("note");
    // Control: the same seat with clean terms and words is taken.
    expect((await apply({ seatIds: [s] })).status).toBe(201);
  });

  it("keeps the member door's answers on the proposal, and forgets them with the member's other words (0369, guide v2 B1)", async () => {
    const s = await seat("Answer keeper");
    // Beyond the role rides in the same answers, kept as written and forgotten with them (the lead, 1 Dec 2026).
    const answers = { aim: "Every newcomer feels at home.", servesGoal: "Food grown on the land", terms: { choice: "talk", note: "The moon rate" }, beyond: { grow: "Patience.", team: "", land: "", gift: "A Friday loaf." } };
    const a = await apply({ seatIds: [s], answers });
    expect(a.status).toBe(201);
    expect((await readApplication(pool, a.body.id))!.answers).toEqual({ ...answers, timeZone: null, windows: [], earliestStart: null, goals: [] });
    // CONTROL: a proposal sent with no answers keeps none.
    const b = await apply({ seatIds: [await seat("Answerless keeper")] });
    expect((await readApplication(pool, b.body.id))!.answers).toBeNull();
    const { eraseApplicationWords } = await import("../repos/seatApplications");
    const stored = await readApplication(pool, a.body.id);
    await eraseApplicationWords(pool, stored!.candidateUserId);
    expect((await readApplication(pool, a.body.id))!.answers).toBeNull();
  });

  describe("the goals list (joining lane PR 1)", () => {
    const GOAL = { title: "Plant the first three beds", doneWhen: "they are planted and watered", moves: "", serves: "", date: "", roleId: "" };
    const goalSeat = async (goals: string[]) => {
      n += 1;
      return createOrgRole(pool, { id: `seat-${n}-goals`, name: `Goal keeper ${n}`, seats: 1, accountabilities: goals });
    };

    it("keeps a good list in the answers, shows it with the role goal it moves, and writes the older words from it", async () => {
      const s = await goalSeat(["Food grows every season"]);
      const a = await apply({ seatIds: [s], deliverables: undefined, answers: { aim: "Food grows.", goals: [{ ...GOAL, moves: "Food grows every season" }, { ...GOAL, title: "Share the plan", doneWhen: "every lead has it" }] } });
      expect(a.status).toBe(201);
      const stored = await readApplication(pool, a.body.id);
      expect(stored!.answers!.goals.map((g) => g.title)).toEqual(["Plant the first three beds", "Share the plan"]);
      expect(stored!.answers!.goals[0]).toMatchObject({ moves: "Food grows every season", roleId: s });
      expect(stored!.deliverables).toContain("- Share the plan, done when every lead has it");
      const read = await h.call("GET", `/api/governance/role-applications/${a.body.id}`);
      expect(read.body.application.goals).toHaveLength(2);
    });

    it("says whether this reader may read the saved split, by the split route's own key, so no other page asks it", async () => {
      const s = await goalSeat(["Food grows every season"]);
      const a = await apply({ seatIds: [s], deliverables: undefined, answers: { aim: "Food grows.", goals: [{ ...GOAL, moves: "Food grows every season" }] } });
      expect(a.status).toBe(201);
      const url = `/api/governance/role-applications/${a.body.id}`;
      expect((await h.call("GET", url)).body.application.readsSavedSplit).toBe(false);
      // Nor a walkthrough: no reviewer, final call or interviewer reads one on an application with no steps.
      expect((await h.call("GET", url)).body.application.readsWalkthrough).toBe(false);
      h.state.roleCaps = ["intake.moderate"];
      try {
        expect((await h.call("GET", url)).body.application.readsSavedSplit).toBe(true);
      } finally {
        h.state.roleCaps = [];
      }
    });

    it("the terms step: each written setting is answered and the commitment chosen, and both are kept", async () => {
      const s = await goalSeat(["Food grows every season"]);
      await rewriteTermsOffer(pool, s, { v: 1, words: { term: "We renew each moon.", bonus: "Earned Equity." } });
      const terms = (answers: unknown, commitmentPct?: number) => ({ choice: "accept", note: "", answers, ...(commitmentPct === undefined ? {} : { commitmentPct }) });
      const goals = [{ ...GOAL, moves: "Food grows every season" }];
      // Bonus is written and not answered; no commitment; a commitment off the steps.
      expect((await apply({ seatIds: [s], answers: { goals, terms: terms({ term: { choice: "accept" } }, 50) } })).body).toMatchObject({ field: "terms" });
      expect((await apply({ seatIds: [s], answers: { goals, terms: terms({ term: { choice: "accept" }, bonus: { choice: "accept" } }) } })).body).toMatchObject({ field: "terms" });
      expect((await apply({ seatIds: [s], answers: { goals, terms: terms({ term: { choice: "accept" }, bonus: { choice: "accept" } }, 45) } })).body).toMatchObject({ field: "terms" });
      // CONTROL: all answered, commitment 0.
      const ok = await apply({ seatIds: [s], answers: { goals, terms: terms({ term: { choice: "accept" }, bonus: { choice: "talk", note: "the mix" } }, 0) } });
      expect(ok.status).toBe(201);
      const kept = (await readApplication(pool, ok.body.id))!.answers!.terms;
      expect(kept).toMatchObject({ commitmentPct: 0, answers: { bonus: { choice: "talk", note: "the mix" } } });
    });

    it("refuses a goal that moves a goal the role does not have, with the field and the words", async () => {
      const s = await goalSeat(["Food grows every season"]);
      const bad = await apply({ seatIds: [s], answers: { goals: [{ ...GOAL, moves: "Something the role never listed" }] } });
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ field: "goals", error: expect.stringMatching(/does not have/) });
      // CONTROL: the same goal moving one the role does have is taken.
      expect((await apply({ seatIds: [s], answers: { goals: [{ ...GOAL, moves: "Food grows every season" }] } })).status).toBe(201);
    });

    it("refuses malformed goals: none, no done when, too many, a date outside this moon", async () => {
      const s = await goalSeat([]);
      for (const goals of [[], [{ ...GOAL, doneWhen: "" }], Array.from({ length: GOAL_LIMITS.max + 1 }, () => GOAL), [{ ...GOAL, date: "2031-01-01" }], "beds"]) {
        const r = await apply({ seatIds: [s], answers: { goals } });
        expect(r.status, JSON.stringify(goals).slice(0, 40)).toBe(400);
        expect(r.body.field).toBe("goals");
      }
    });

    it("reads an application made before the list as one goal", async () => {
      const s = await goalSeat([]);
      const old = await apply({ seatIds: [s] });
      expect(old.status).toBe(201);
      const read = await h.call("GET", `/api/governance/role-applications/${old.body.id}`);
      expect(read.body.application.goals).toEqual([expect.objectContaining({ title: DELIVERABLES })]);
      expect(read.body.application.deliverables).toBeNull();
    });
  });

  it("refuses an example seat, a full seat and more than three roles (D3)", async () => {
    const example = await seat("Demo seat");
    await pool.query("UPDATE org_roles SET is_example = 1 WHERE id = ?", [example]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    const ex = await apply({ seatIds: [example] });
    expect(ex.status).toBe(409);
    expect(ex.body.error).toMatch(/example roles/);

    const full = await seat("Full seat");
    await seatHolder(pool, full, { userId: "u-ivo", seasonId: "s-now", termEndsAt: new Date("2029-06-01T00:00:00Z") });
    const f = await apply({ seatIds: [full] });
    expect(f.status).toBe(409);
    expect(f.body.code).toBe("seat_full");

    const four = await Promise.all(["a", "b", "c", "d"].map((x) => seat(`Four ${x}`)));
    const over = await apply({ seatIds: four });
    expect(over.status).toBe(400);
    expect(over.body.error).toMatch(/at most 3 roles/);
    // Control: three of them is one application.
    expect((await apply({ seatIds: four.slice(0, 3) })).status).toBe(201);
  });

  it("takes an application to a full role that is still recruiting, and refuses the same role once its door closes (the lead, 17 Nov 2026)", async () => {
    const full = await seat("Held and recruiting");
    await seatHolder(pool, full, { userId: "u-ivo", seasonId: "s-now", termEndsAt: new Date("2029-06-01T00:00:00Z") });
    await pool.query("UPDATE org_roles SET recruiting = 1 WHERE id = ?", [full]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    const open = await apply({ seatIds: [full] });
    expect(open.status).toBe(201);

    // CONTROL: the same full role with its door closed refuses, by name.
    const closed = await seat("Held and closed");
    await seatHolder(pool, closed, { userId: "u-ivo", seasonId: "s-now", termEndsAt: new Date("2029-06-01T00:00:00Z") });
    await pool.query("UPDATE org_roles SET recruiting = 0 WHERE id = ?", [closed]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    const refused = await apply({ seatIds: [closed] });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("seat_full");
  });

  // ── Who adopts ───────────────────────────────────────────────────────────

  it("opens a ballot when the village holds org.seat, and when nobody holds it", async () => {
    h.state.villageHeld = ["org.seat"];
    h.state.holders = ["u-hal"];
    const a = await apply({ seatIds: [await seat("Village held")] });
    expect(a.status).toBe(201);
    expect(a.body.status).toBe("voting");
    expect(a.body.ballot.id).toBeTruthy();

    h.state.villageHeld = [];
    h.state.holders = [];
    const b = await apply({ seatIds: [await seat("Nobody holds")] });
    expect(b.body.status).toBe("voting");
  });

  it("waits for a live holder who is not the candidate, and tells them with the seat name and a link only", async () => {
    h.state.holders = ["u-hal"];
    const s = await seat("Holder path");
    const a = await apply({ seatIds: [s], seatSettings: MONEY_TERMS });
    expect(a.body.status).toBe("awaiting-holder");
    expect(await openBallotFor(pool, "role_application", a.body.id)).toBeNull();
    const told = h.notices.filter((x) => x.userId === "u-hal");
    expect(told).toHaveLength(1);
    expect(told[0].title).toContain("Holder path");
    expect(told[0].link).toBe(`/role-applications/${a.body.id}`);
    // The body is one fixed sentence pointing at the task board: nothing the member wrote, no name, no money.
    expect(told[0].body).toBe(WAITING_COPY.holderNoticeBody);
    expect(JSON.stringify(told[0])).not.toMatch(/Ana|XTS|43,?210|orchard/);
  });

  it("SELF-DEALING: a candidate who is the only live holder falls through to a ballot", async () => {
    h.state.holders = ["u-ana"];
    const a = await apply({ seatIds: [await seat("Sole holder")] });
    expect(a.status).toBe(201);
    expect(a.body.status).toBe("voting");
    expect(await openBallotFor(pool, "role_application", a.body.id)).not.toBeNull();
    // Control: the same member with a second live holder beside them waits for that holder.
    h.state.holders = ["u-ana", "u-hal"];
    const b = await apply({ seatIds: [await seat("Two holders")] });
    expect(b.body.status).toBe("awaiting-holder");
  });

  it("the counter-offer on the member door: the holder who may adopt edits, nobody else, one bell per revision, the history for deciders only (joining lane PR 4)", async () => {
    h.state.holders = ["u-ana", "u-hal"];
    const s = await seat("Terms keeper");
    const a = await apply({ seatIds: [s], answers: { terms: { choice: "accept", note: "" } } });
    const url = `/api/governance/role-applications/${a.body.id}/terms`;
    const body = { words: { ending: "One moon's notice." }, expectedRevision: 0 };
    // The candidate (who also holds the power) and a member who holds nothing are refused.
    expect((await h.call("POST", url, body)).status).toBe(403);
    h.state.viewer = { id: "u-ivo", stage: "member" };
    expect((await h.call("POST", url, body)).status).toBe(403);
    h.state.viewer = { id: "u-hal", stage: "member" };
    h.notices.length = 0;
    h.mails.length = 0;
    const ok = await h.call("POST", url, body);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.offer.revision).toBe(1);
    // A retried save is refused and rings nobody again.
    expect((await h.call("POST", url, body)).status).toBe(409);
    expect(h.notices.filter((n: any) => n.type === "applicant_update").map((n: any) => n.dedupeKey)).toEqual([`sa:${a.body.id}:update:terms:1:u-ana`]);
    expect(h.mails.map((m: any) => [m.idempotencyKey, m.to.email, m.subject])).toEqual([[`role-application:${a.body.id}:update:terms:1`, "ana@example.test", "We've suggested some changes"]]);
    expect((await readApplication(pool, a.body.id))!.answers!.counterOffer!.revisions).toHaveLength(1);
    const page = await h.call("GET", `/api/governance/role-applications/${a.body.id}`);
    expect(page.body.application.offer.history).toHaveLength(1);
    expect(page.body.application.you.mayEditTerms).toBe(true);
    h.state.viewer = { id: "u-ana", stage: "member" };
    expect((await h.call("GET", `/api/governance/role-applications/${a.body.id}`)).body.application.offer).toBeNull();
  });

  it("a holder who is the candidate is refused at :id/adopt, and the other holder adopts", async () => {
    h.state.holders = ["u-ana", "u-hal"];
    const s = await seat("Self adopt");
    const a = await apply({ seatIds: [s] });
    expect(a.body.status).toBe("awaiting-holder");

    const self = await h.call("POST", `/api/governance/role-applications/${a.body.id}/adopt`);
    expect(self.status).toBe(403);
    expect(self.body.error).toBe("own_terms");
    expect(self.body.message).toBe("Your own terms go to the village to adopt.");
    expect(await seatingsOf("u-ana", s)).toHaveLength(0);

    // A member who holds nothing is refused too.
    h.state.viewer = { id: "u-ivo", stage: "member" };
    expect((await h.call("POST", `/api/governance/role-applications/${a.body.id}/adopt`)).status).toBe(403);

    h.state.viewer = { id: "u-hal", stage: "member" };
    const page = await h.call("GET", `/api/governance/role-applications/${a.body.id}`);
    expect(page.body.application.you).toMatchObject({ mayAdopt: true, mayPutToVillage: true, isCandidate: false });
    const ok = await h.call("POST", `/api/governance/role-applications/${a.body.id}/adopt`);
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe("adopted");
    const rows = await seatingsOf("u-ana", s);
    expect(rows).toHaveLength(1);
    expect(rows[0].application_id).toBe(a.body.id);
    const stored = await readApplication(pool, a.body.id);
    expect(stored).toMatchObject({ status: "adopted", adoptedVia: "holder", adoptedRef: "u-hal", authorityRef: "org.seat@role-stewards" });
  });

  it("a holder can send it to the village instead, and a second click finds it already voting", async () => {
    h.state.holders = ["u-hal"];
    const a = await apply({ seatIds: [await seat("To the village")] });
    h.state.viewer = { id: "u-hal", stage: "member" };
    const r = await h.call("POST", `/api/governance/role-applications/${a.body.id}/put-to-village`);
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("voting");
    expect((await readApplication(pool, a.body.id))!.status).toBe("voting");
    expect((await h.call("POST", `/api/governance/role-applications/${a.body.id}/put-to-village`)).status).toBe(409);
    // The applicant's story names who put it to the vote (applicant timeline, 30 Nov 2026); the second click stamps nothing.
    const sa = String(a.body.id).startsWith("sa-") ? a.body.id : `sa-${a.body.id}`;
    const [steps] = await pool.query<mysql.RowDataPacket[]>("SELECT kind, actor_user_id FROM application_steps WHERE application_ref = ? AND kind = 'to_village'", [sa]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect(steps.map((x) => [x.kind, x.actor_user_id])).toEqual([["to_village", "u-hal"]]);
  });

  it("ONE VOTE FOR A PROPOSAL'S ROLES (the lead, 18 Nov 2026): the applications made together go to the village in one ballot, and its landing adopts them all", async () => {
    h.state.holders = ["u-hal"];
    const first = await apply({ seatIds: [await seat("Together one")] });
    const second = await apply({ seatIds: [await seat("Together two")] });
    expect([first.body.status, second.body.status]).toEqual(["awaiting-holder", "awaiting-holder"]);
    await setTogether(pool, [first.body.id, second.body.id]);
    h.state.viewer = { id: "u-hal", stage: "member" };
    // Sent from either one, the vote opens on the group's lead and names both.
    const r = await h.call("POST", `/api/governance/role-applications/${second.body.id}/put-to-village`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.applications.map((x: { id: string }) => x.id)).toEqual([first.body.id, second.body.id]);
    expect((await readApplication(pool, first.body.id))!.status).toBe("voting");
    expect((await readApplication(pool, second.body.id))!.status).toBe("voting");
    const ballot = (await openBallotFor(pool, "role_application", first.body.id))!;
    expect(ballot.title).toMatch(/Together one/);
    expect(ballot.title).toMatch(/Together two/);
    // CONTROL: no second ballot on the other application; it reads its group's.
    expect(await openBallotFor(pool, "role_application", second.body.id)).toBeNull();
    expect((await latestBallotsFor(pool, [second.body.id])).get(second.body.id)).toMatchObject({ id: ballot.id, ledBy: first.body.id });
    const routed = await land(first.body.id);
    expect(routed.applied).toEqual([`seat_application:${first.body.id}`, `seat_application:${second.body.id}`]);
    expect((await readApplication(pool, first.body.id))!.status).not.toBe("voting");
    expect((await readApplication(pool, second.body.id))!.status).not.toBe("voting");
  });

  it("a group's vote that does not carry marks every application in it not adopted", async () => {
    h.state.holders = ["u-hal"];
    const first = await apply({ seatIds: [await seat("Lost together one")] });
    const second = await apply({ seatIds: [await seat("Lost together two")] });
    await setTogether(pool, [first.body.id, second.body.id]);
    h.state.viewer = { id: "u-hal", stage: "member" };
    expect((await h.call("POST", `/api/governance/role-applications/${first.body.id}/put-to-village`)).status).toBe(200);
    const ballot = (await openBallotFor(pool, "role_application", first.body.id))!;
    await h.closers.role_application!.settle(ballot, "failed", "Not this season.", "governance");
    expect((await readApplication(pool, first.body.id))!.status).toBe("not-adopted");
    expect((await readApplication(pool, second.body.id))!.status).toBe("not-adopted");
  });

  // ── The closer ───────────────────────────────────────────────────────────

  it("the closer re-reads the row and counts again at landing: a seat filled while voting holds it", async () => {
    const s = await seat("Raced seat");
    const a = await apply({ seatIds: [s] });
    expect(a.body.status).toBe("voting");
    // Another door fills the only place while the vote runs.
    await seatHolder(pool, s, { userId: "u-ivo", seasonId: "s-now", termEndsAt: new Date("2029-06-01T00:00:00Z") });
    const routed = await land(a.body.id);
    expect(routed.held).toMatch(/no free place/);
    expect(routed.applied).toEqual([]);
    expect((await readApplication(pool, a.body.id))!.status).toBe("held-full");
    expect(await seatingsOf("u-ana", s)).toHaveLength(0);
    expect(h.notices.some((x) => x.userId === "u-ana" && /Held, a role is full/.test(x.title))).toBe(true);
  });

  it("CONTROL: the same landing with the place still free seats the candidate on the stored term", async () => {
    const s = await seat("Free seat");
    const a = await apply({ seatIds: [s], seatSettings: { v: 1, term: { endsOn: "2029-06-30" } } });
    const routed = await land(a.body.id);
    expect(routed.held).toBeNull();
    expect(routed.applied).toEqual([`seat_application:${a.body.id}`]);
    const rows = await seatingsOf("u-ana", s);
    expect(rows).toHaveLength(1);
    expect(new Date(rows[0].term_ends_at).toISOString()).toBe("2029-06-30T00:00:00.000Z");
    expect((await readApplication(pool, a.body.id))).toMatchObject({ status: "adopted", adoptedVia: "ballot" });
  });

  it("a candidate already seated is renewed: the old seating ends and a new one carries the terms", async () => {
    const s = await seat("Already mine");
    const first = await seatHolder(pool, s, { userId: "u-ana", seasonId: "s-now", termEndsAt: new Date("2029-03-01T00:00:00Z") });
    // The seat's one place is theirs, so the application is not refused as full.
    const a = await apply({ seatIds: [s] });
    expect(a.status).toBe(201);
    await land(a.body.id);
    const rows = await seatingsOf("u-ana", s);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).not.toBe(first.assignmentId);
    expect(rows[0].application_id).toBe(a.body.id);
    // The application's term, not the old seating's (red team G1).
    expect(new Date(rows[0].term_ends_at).toISOString()).toBe((await readApplication(pool, a.body.id))!.termEndsAt.toISOString());
    expect(new Date(rows[0].term_ends_at).toISOString()).not.toBe("2029-03-01T00:00:00.000Z");
    // THE STORED ENGLISH of the notice, word for word (`words` rides beside it and is held by the gate).
    const told = h.notices.filter((n) => n.dedupeKey === `org-seat:${rows[0].id}`);
    expect(told).toHaveLength(1);
    const { words: _words, ...english } = told[0] as any;
    expect(english).toEqual({ userId: "u-ana", type: "role_appointed", title: "Your role as Already mine was renewed on your new terms", body: null, link: expect.any(String), actorUserId: expect.anything(), dedupeKey: `org-seat:${rows[0].id}` });
  });

  it("one application over three seats seats all three on the same term", async () => {
    const seats = [await seat("Lead steward"), await seat("Platform steward"), await seat("Design facilitator")];
    const a = await apply({ seatIds: seats, seatSettings: { ...MONEY_TERMS, term: { endsOn: "2029-09-30" } } });
    expect(a.body.status).toBe("voting");
    await land(a.body.id);
    const ends = new Set<string>();
    for (const s of seats) {
      const rows = await seatingsOf("u-ana", s);
      expect(rows, s).toHaveLength(1);
      expect(rows[0].application_id).toBe(a.body.id);
      ends.add(new Date(rows[0].term_ends_at).toISOString());
      const told = h.notices.filter((n) => n.dedupeKey === `org-seat:${rows[0].id}`);
      expect(told.map((n) => [n.userId, n.type, n.title, n.body])).toEqual([["u-ana", "role_appointed", `You took up the role of ${["Lead steward", "Platform steward", "Design facilitator"][seats.indexOf(s)]}`, null]]);
    }
    expect([...ends]).toEqual(["2029-09-30T00:00:00.000Z"]);
    expect(await seatingsHolding(pool, a.body.id)).toHaveLength(3);
  });

  it("starts_at in the future: adopted and nobody seated, then seated on the day", async () => {
    h.state.holders = ["u-hal"];
    const s = await seat("Next season seat");
    const a = await apply({ seatIds: [s], startsNoEarlierThan: "2029-12-31" });
    expect(a.body.status).toBe("awaiting-holder");
    h.state.viewer = { id: "u-hal", stage: "member" };
    const r = await h.call("POST", `/api/governance/role-applications/${a.body.id}/adopt`);
    expect(r.body.status).toBe("adopted");
    expect(await seatingsOf("u-ana", s)).toHaveLength(0);
    const stored = (await readApplication(pool, a.body.id))!;
    expect(stored.status).toBe("adopted");
    expect(stored.termSeasonId).toBe("s-next");

    // Too early, the later job seats nobody.
    const early = await seatFromApplication(pool, a.body.id, { now: new Date(), lapse: { currentSeasonId: "s-now", cadence: "season_turn" }, calendar: CALENDAR });
    expect(early.outcome.kind).toBe("later");
    // On the day it seats, in the season it was adopted for.
    const day = new Date("2030-01-02T00:00:00Z");
    const on = await seatFromApplication(pool, a.body.id, { now: day, lapse: { currentSeasonId: "s-next", cadence: "season_turn", now: day }, calendar: { ...CALENDAR, currentSeasonId: "s-next" } });
    expect(on.outcome.kind).toBe("seated");
    const rows = await seatingsOf("u-ana", s);
    expect(rows).toHaveLength(1);
    expect(rows[0].season_id).toBe("s-next");
    // And never twice.
    expect((await seatFromApplication(pool, a.body.id, { now: day, lapse: { currentSeasonId: "s-next", cadence: "season_turn" }, calendar: CALENDAR })).outcome.kind).toBe("lost");
  });

  it("CONTROL for starts_at: with no first day, the holder's adoption seats at once", async () => {
    h.state.holders = ["u-hal"];
    const s = await seat("Seat now");
    const a = await apply({ seatIds: [s] });
    h.state.viewer = { id: "u-hal", stage: "member" };
    await h.call("POST", `/api/governance/role-applications/${a.body.id}/adopt`);
    expect(await seatingsOf("u-ana", s)).toHaveLength(1);
  });

  it("SEASON PLANS: a season still to come sets the first day, so the term sits in that season", async () => {
    const s = await seat("Planned seat");
    const a = await apply({ seatIds: [s], seasonId: "s-next" });
    expect(a.status).toBe(201);
    const stored = (await readApplication(pool, a.body.id))!;
    expect(stored.termSeasonId).toBe("s-next");
    expect(stored.startsAt?.toISOString().slice(0, 10)).toBe("2029-12-31");
    // The running season sets nothing: the term sits in it, from adoption.
    const now = await apply({ seatIds: [await seat("Planned now")], seasonId: "s-now" });
    const nowRow = (await readApplication(pool, now.body.id))!;
    expect(nowRow.termSeasonId).toBe("s-now");
    expect(nowRow.startsAt).toBeNull();
    // A season the calendar does not have is refused in words.
    const stray = await apply({ seatIds: [await seat("Planned stray")], seasonId: "s-nowhere" });
    expect(stray.status).toBe(400);
    expect(stray.body.field).toBe("seasonId");
  });

  it("a vote that does not carry marks it not adopted and tells the candidate", async () => {
    const a = await apply({ seatIds: [await seat("Lost vote")] });
    const ballot = (await openBallotFor(pool, "role_application", a.body.id))!;
    await h.closers.role_application!.settle(ballot, "failed", "Not this season.", "governance");
    expect((await readApplication(pool, a.body.id))!.status).toBe("not-adopted");
    expect(h.notices.some((x) => x.userId === "u-ana" && /Not accepted/.test(x.title))).toBe(true);
  });

  // ── The ballot carries seats and aims only ───────────────────────────────

  it("the ballot's title and document carry no amount, currency, name, note or hash", async () => {
    const s = await seat("Orchard steward", 1, "Keep the orchard bearing and the ledger true.");
    const a = await apply({ seatIds: [s], seatSettings: MONEY_TERMS });
    const ballot = (await ballotById(pool, (await openBallotFor(pool, "role_application", a.body.id))!.id))!;
    const stored = (await readApplication(pool, a.body.id))!;
    const needles = [
      "Ana",
      "Quillfeather",
      "XTS",
      "4321000",
      "87600",
      "Stipend reviewed",
      "small share",
      "orchard ledger",
      NOTE,
      DELIVERABLES,
      stored.settingsHash,
    ];
    // CONTROL: the application as members read it carries every needle, so an
    // absence below is about the ballot and not about a needle nobody wrote.
    h.state.viewer = { id: "u-hal", stage: "member" };
    const served = await h.call("GET", `/api/governance/role-applications/${a.body.id}`);
    const fixture = `${JSON.stringify(served.body)} ${JSON.stringify(stored)}`;
    for (const needle of needles) expect(fixture, needle).toContain(needle);

    // The ballot links the application by its id (asserted below), and that id is
    // `sa-` plus 16 random hex characters: 87600 or 4321000 can turn up inside it by
    // chance. One did, as sa-87600aeff7d1af71, and turned main red at e42387f (ci run
    // 45740823817, 26 Nov 2026) with no amount anywhere in the ballot. So the one
    // random value the ballot is meant to carry is blanked before the needles look.
    const publicText = `${ballot.title}\n${ballot.docMarkdown}`.replaceAll(a.body.id, "<application id>");
    // CONTROL: the blank landed on the link and nowhere else the needles look.
    expect(publicText).toContain("/role-applications/<application id>");
    for (const needle of needles) expect(publicText, needle).not.toContain(needle);
    expect(publicText).not.toMatch(/[0-9a-f]{64}/);
    // What it does carry: the seat and its aim, and where members read the rest.
    expect(ballot.title).toBe("Who holds Orchard steward");
    expect(ballot.docMarkdown).toContain("Keep the orchard bearing and the ledger true.");
    expect(ballot.docMarkdown).toContain(`/role-applications/${a.body.id}`);
    // Plain lines: the decision page prints the document as written.
    expect(ballot.docMarkdown).not.toMatch(/^#|\*\*/m);
  });

  // ── Withdraw ─────────────────────────────────────────────────────────────

  it("withdrawing while voting withdraws the ballot", async () => {
    const a = await apply({ seatIds: [await seat("Withdrawn seat")] });
    const ballot = (await openBallotFor(pool, "role_application", a.body.id))!;
    // Somebody else may not withdraw it.
    h.state.viewer = { id: "u-hal", stage: "member" };
    expect((await h.call("POST", `/api/governance/role-applications/${a.body.id}/withdraw`)).status).toBe(403);
    h.state.viewer = { id: "u-ana", stage: "member" };
    const r = await h.call("POST", `/api/governance/role-applications/${a.body.id}/withdraw`);
    expect(r.status).toBe(200);
    expect((await ballotById(pool, ballot.id))!.status).toBe("withdrawn");
    expect((await readApplication(pool, a.body.id))!.status).toBe("withdrawn");
    expect(await openBallotFor(pool, "role_application", a.body.id)).toBeNull();
  });
});

describe("no public event anywhere in this feature", () => {
  it("names neither recordEvent nor addActivity in the files the door adds", () => {
    const root = path.resolve(__dirname, "..", "..");
    const files = [
      "server/routes/seatApplications.ts",
      "server/lib/seatApplicationCloser.ts",
      "server/repos/seatApplications.ts",
      "shared/seatApplications.ts",
    ];
    for (const f of files) {
      const text = fs.readFileSync(path.join(root, f), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(text, f).not.toMatch(/\brecordEvent\s*\(/);
      expect(text, f).not.toMatch(/\baddActivity\s*\(/);
    }
    // Control: the scan finds a call where one exists.
    const sibling = fs.readFileSync(path.join(root, "server/routes/powerHands.ts"), "utf8");
    expect(sibling).toMatch(/\brecordEvent\s*\(/);
  });
});

describe.skipIf(!configured)("a role's limit is its commitment, and going above it is a person's recorded choice (the lead, 20 Nov 2026)", () => {
  const h = harness();
  let db: TestDb;
  let pool: mysql.Pool;
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    h.state.pool = () => pool;
    await h.start();
  });
  afterAll(async () => {
    await h.stop();
    await pool?.end();
    await db?.drop();
  });

  /** One application at `pct`, by its own candidate, adopted (or refused) by the steward. */
  const applyAt = async (candidate: string, seatId: string, pct: number) => {
    h.state.viewer = { id: candidate, stage: "member" };
    const a = await h.call("POST", "/api/governance/role-applications", {
      seatIds: [seatId],
      deliverables: DELIVERABLES,
      fitStatement: NOTE,
      seatSettings: { v: 1 },
      answers: { terms: { choice: "accept", note: "", answers: {}, commitmentPct: pct } },
    });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect((await readApplication(pool, a.body.id))!.answers!.terms!.commitmentPct).toBe(pct);
    return a.body.id as string;
  };
  const adopt = (id: string, body?: Record<string, unknown>) => {
    h.state.viewer = { id: "u-hal", stage: "member" };
    return h.call("POST", `/api/governance/role-applications/${id}/adopt`, body);
  };
  const seated = async (seatId: string) =>
    (await pool.query<any[]>("SELECT user_id FROM org_role_assignments WHERE org_role_id = ? AND ended_at IS NULL ORDER BY id", [seatId]))[0].map((r: any) => r.user_id); // module-review-ok: fixture SQL against the S5 scratch schema

  it("seats people by commitment up to the limit, refuses one above it, and takes it only on the explicit choice, stamped and audited", async () => {
    h.state.holders = ["u-hal"];
    // One place on the chart and a need of 100%: by places this role took one person.
    const s = await createOrgRole(pool, { id: "seat-limit-garden", name: "Garden steward", seats: 1, aim: null });
    await pool.query("UPDATE org_roles SET commitment_target = 100 WHERE id = ?", [s]); // module-review-ok: fixture SQL against the S5 scratch schema

    // UNDER the limit: 40% then 50%, two people on a one-place role.
    for (const [who, pct] of [["u-c1", 40], ["u-c2", 50]] as const) {
      const id = await applyAt(who, s, pct);
      const r = await adopt(id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.status).toBe("adopted");
    }
    expect(await seated(s)).toEqual(["u-c1", "u-c2"]);

    // AT the limit: 10% more makes exactly 100%.
    const at = await applyAt("u-c3", s, 10);
    expect((await adopt(at)).body.status).toBe("adopted");
    expect(await seated(s)).toHaveLength(3);

    // OVER the limit, no choice made: refused with the lead's words and the numbers, nobody seated, nothing stamped.
    const over = await applyAt("u-c4", s, 30);
    h.state.viewer = { id: "u-hal", stage: "member" };
    const page = await h.call("GET", `/api/governance/role-applications/${over}`);
    expect(page.body.application.overLimit).toMatchObject({ ask: "This is above the limit set for this role, continue anyway?", roles: [{ roleId: s, used: 100, adding: 30, target: 100 }] });
    const refused = await adopt(over);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ error: "over_limit", message: "This is above the limit set for this role, continue anyway?" });
    expect(refused.body.overLimit[0]).toMatchObject({ roleId: s, used: 100, adding: 30, target: 100 });
    expect(await seated(s)).toHaveLength(3);
    expect((await readApplication(pool, over))!).toMatchObject({ status: "awaiting-holder" });
    expect((await readApplication(pool, over))!.overLimit).toBeUndefined();

    // A member who may not adopt cannot make the choice either.
    h.state.viewer = { id: "u-ivo", stage: "member" };
    expect((await h.call("POST", `/api/governance/role-applications/${over}/adopt`, { confirmOverLimit: true })).status).toBe(403);

    // OVER the limit, with the steward's explicit choice: adopted and seated, the choice stamped and audited.
    const ok = await adopt(over, { confirmOverLimit: true });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.status).toBe("adopted");
    expect(await seated(s)).toEqual(["u-c1", "u-c2", "u-c3", "u-c4"]);
    expect((await readApplication(pool, over))!.overLimit).toEqual([expect.objectContaining({ roleId: s, by: "u-hal", used: 100, adding: 30, target: 100 })]);
    const [events] = await pool.query<any[]>("SELECT kind, text, actor_user_id, audience, entity_ref FROM health_events WHERE entity_ref = ?", [over]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(events).toEqual([expect.objectContaining({ kind: "audit", actor_user_id: "u-hal", audience: "admin" })]);
    expect(events[0].text).toContain(`role-limit:over:${over}:${s}`);
    // CONTROL: the audit names the role and the numbers, never the person proposed.
    expect(events[0].text).not.toContain("u-c4");
  });

  it("a newcomer who gave no commitment is still counted by places", async () => {
    h.state.holders = ["u-hal"];
    const s = await createOrgRole(pool, { id: "seat-limit-places", name: "Places keeper", seats: 1, aim: null });
    h.state.viewer = { id: "u-c5", stage: "member" };
    const first = await h.call("POST", "/api/governance/role-applications", { seatIds: [s], deliverables: DELIVERABLES, fitStatement: NOTE, seatSettings: { v: 1 } });
    expect((await adopt(first.body.id)).body.status).toBe("adopted");
    h.state.viewer = { id: "u-c6", stage: "member" };
    const second = await h.call("POST", "/api/governance/role-applications", { seatIds: [s], deliverables: DELIVERABLES, fitStatement: NOTE, seatSettings: { v: 1 } });
    // No commitment to weigh: the one place is taken, so the door says the role is full, as it always did.
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("seat_full");
    // CONTROL: the same person WITH a commitment is taken, and weighed at adoption by the limit.
    const weighed = await applyAt("u-c6", s, 20);
    const r = await adopt(weighed);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("over_limit");
  });
});

/*
 * THE ROLE THAT WELCOMES PEOPLE ACCEPTS A MEMBER'S APPLICATION (Rye, 29 Nov 2026: "full ability to ... accept or deny
 * applicants"). Three people: u-dee holds the onboarding role (passes), u-ivo holds nothing (refused), u-oro is an
 * agent account seated in the role (refused). The holder of `org.seat` is u-hal, as in the suite above.
 */
describe.skipIf(!configured)("the role that welcomes people, on the member door (Rye, 29 Nov 2026)", () => {
  const h = harness();
  let db: TestDb;
  let pool: mysql.Pool;
  let welcome = "";
  let n = 0;
  const WELCOMER = "u-dee";
  const AGENT = "u-oro";
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  const variable = async (value: string) => {
    await q("INSERT INTO game_variables (config_key, value) VALUES ('org.onboarding_role', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [value]);
    await loadVariables(pool);
  };
  const as = (id: string) => {
    h.state.viewer = { id, stage: "member" };
  };
  const apply = async (seatName: string) => {
    n += 1;
    const s = await createOrgRole(pool, { id: `seat-w${n}`, name: seatName, seats: 1, aim: null });
    as("u-ana");
    const a = await h.call("POST", "/api/governance/role-applications", { seatIds: [s], deliverables: DELIVERABLES, fitStatement: NOTE, seatSettings: { v: 1 } });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    return { id: String(a.body.id), status: String(a.body.status), seat: s };
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    h.state.pool = () => pool;
    for (const [id, name] of [[WELCOMER, "Dee Gatewell"], [AGENT, "Oro Connector"], ["u-ivo", "Ivo Lantern"], ["u-hal", "Hal Keeper"], ["u-ana", "Ana Quillfeather"]]) {
      await q("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, 'x')", [id, name, `${id}@example.test`]);
    }
    welcome = await createOrgRole(pool, { id: "seat-welcome", name: "Welcome Keeper", seats: 4, aim: "Welcome the people who apply." });
    expect(await seatHolder(pool, welcome, { userId: WELCOMER, seasonId: "s-now" })).toMatchObject({ ok: true });
    // An agent account cannot be seated: seated as a person, then marked an agent's, is the case to refuse.
    expect(await seatHolder(pool, welcome, { userId: AGENT, seasonId: "s-now" })).toMatchObject({ ok: true });
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT]);
    await variable(welcome);
    await h.start();
  });

  afterAll(async () => {
    await variable("");
    await h.stop();
    await pool?.end();
    await db?.drop();
  });

  beforeEach(() => {
    h.state.villageHeld = [];
    h.state.holders = ["u-hal"];
  });

  it("reads it, is told it waits on her, and adopts it; a member without the role and an agent seated in it are refused", async () => {
    const a = await apply("Orchard steward");
    expect(a.status).toBe("awaiting-holder");
    as("u-ivo");
    const outsider = (await h.call("GET", `/api/governance/role-applications/${a.id}`)).body.application;
    expect(outsider.aboutYou).toBeNull();
    expect(outsider.you).toMatchObject({ mayAdopt: false, holdsThePower: false });
    expect((await h.call("GET", WAITING_URL)).body.applications.map((w: any) => w.id)).not.toContain(a.id);
    expect((await h.call("POST", `/api/governance/role-applications/${a.id}/adopt`)).status).toBe(403);
    expect((await h.call("POST", `/api/governance/role-applications/${a.id}/terms`, { words: { ending: "One moon." }, expectedRevision: 0 })).status).toBe(403);
    // The agent account seated in the role is refused at the door, reading or acting (Rye: "Actually 2 is no").
    as(AGENT);
    for (const [m, url, body] of [
      ["GET", `/api/governance/role-applications/${a.id}`, undefined],
      ["POST", `/api/governance/role-applications/${a.id}/adopt`, undefined],
      ["POST", `/api/governance/role-applications/${a.id}/terms`, { words: { ending: "One moon." }, expectedRevision: 0 }],
    ] as const) {
      const r = await h.call(m, url, body);
      expect(r.status, `${m} ${url}`).toBe(403);
      expect(r.body, `${m} ${url}`).toMatchObject({ error: "agent_account" });
    }
    // What waits on a reader carries applicants' names, so the agent account is refused there too (train 155's review).
    const waits = await h.call("GET", WAITING_URL);
    expect(waits.status).toBe(403);
    expect(waits.body).toMatchObject({ error: "agent_account" });
    as(WELCOMER);
    const page = (await h.call("GET", `/api/governance/role-applications/${a.id}`)).body.application;
    expect(page.aboutYou).not.toBeNull();
    expect(page.you).toMatchObject({ mayAdopt: true, mayEditTerms: true, holdsThePower: true });
    expect((await h.call("GET", WAITING_URL)).body.applications.map((w: any) => w.id)).toContain(a.id);
    const ok = await h.call("POST", `/api/governance/role-applications/${a.id}/adopt`);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.status).toBe("adopted");
    // The record names the role she decided through, never `org.seat@badge`.
    expect(await readApplication(pool, a.id)).toMatchObject({ status: "adopted", adoptedVia: "holder", adoptedRef: WELCOMER, authorityRef: `org.onboarding_role@${welcome}` });
  });

  it("Beyond the role: the welcoming role and the candidate read it as written, a member who does not decide it never does, and an empty section reads as nothing", async () => {
    n += 1;
    const s = await createOrgRole(pool, { id: `seat-w${n}`, name: "Seed steward", seats: 1, aim: null });
    const beyond = { grow: "Patience,  honestly.\nI rush.", team: "", land: "Soil that holds water.", gift: "A Friday loaf." };
    as("u-ana");
    const sent = await h.call("POST", "/api/governance/role-applications", { seatIds: [s], deliverables: DELIVERABLES, fitStatement: NOTE, seatSettings: { v: 1 }, answers: { beyond } });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const id = String(sent.body.id);
    const read = async (who: string) => {
      as(who);
      return (await h.call("GET", `/api/governance/role-applications/${id}`)).body.application;
    };
    // A member who neither decides it nor holds the welcoming role: nothing, not even an empty shape.
    expect((await read("u-ivo")).beyond).toBeNull();
    // The welcoming role reads it, exactly as written.
    expect((await read(WELCOMER)).beyond).toEqual(beyond);
    // The candidate reads their own back, as written (the lead, 1 Dec 2026).
    expect((await read("u-ana")).beyond).toEqual(beyond);
    // CONTROL: an application with nothing written reads as null to the same reader, so a page draws nothing.
    const empty = await apply("Hedge steward");
    as(WELCOMER);
    expect((await h.call("GET", `/api/governance/role-applications/${empty.id}`)).body.application.beyond).toBeNull();
    // The prompts as this village words them: members read them, a village that set none keeps the platform's (null).
    as("u-ivo");
    expect((await h.call("GET", "/api/governance/beyond-the-role/prompts")).body).toEqual({ prompts: { grow: null, team: null, land: null, gift: null } });
  });

  it("an accepted person keeps a COPY of their own words in their profile, every part private, and the application is untouched (0453)", async () => {
    n += 1;
    const s = await createOrgRole(pool, { id: `seat-w${n}`, name: "Bread steward", seats: 1, aim: null });
    const beyond = { grow: "Patience.", team: "", land: "", gift: "A Friday loaf." };
    as("u-ana");
    const sent = await h.call("POST", "/api/governance/role-applications", { seatIds: [s], deliverables: DELIVERABLES, fitStatement: NOTE, seatSettings: { v: 1 }, answers: { beyond } });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const id = String(sent.body.id);
    await q("DELETE FROM member_joining_words WHERE user_id = 'u-ana'");
    as(WELCOMER);
    const ok = await h.call("POST", `/api/governance/role-applications/${id}/adopt`);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const { readJoiningWords } = await import("../repos/joiningWords");
    const kept = await readJoiningWords(pool, "u-ana");
    expect(kept?.words.beyond).toEqual(beyond);
    expect(kept?.shown).toEqual({ about: false, place: false, beyond: false });
    // A copy: the deciders' application still reads the words as accepted.
    expect((await readApplication(pool, id))?.answers?.beyond).toEqual(beyond);
  });

  it("leaves the vote to the village: once the village holds org.seat she adopts nothing at the door, and any member sends it to the vote", async () => {
    const a = await apply("Well steward");
    expect(a.status).toBe("awaiting-holder");
    h.state.villageHeld = ["org.seat"];
    as(WELCOMER);
    const refused = await h.call("POST", `/api/governance/role-applications/${a.id}/adopt`);
    expect(refused.status).toBe(403);
    expect(refused.body.error).toBe("not_a_holder");
    // Reading is not deciding: she still reads it.
    expect((await h.call("GET", `/api/governance/role-applications/${a.id}`)).body.application.aboutYou).not.toBeNull();
    as("u-ivo");
    expect((await h.call("POST", `/api/governance/role-applications/${a.id}/put-to-village`)).status).toBe(200);
    // And an application written while the village holds it goes straight to a ballot, as before.
    expect((await apply("Gate steward")).status).toBe("voting");
  });

  it("never adopts an application whose role proposal changes roles: that is the structure's, decided by org.seat alone", async () => {
    const a = await apply("Compost steward");
    await q("INSERT INTO role_proposals (id, user_id, status, body_json, application_id, submitted_at) VALUES ('rp-welcome-1', 'u-ana', 'submitted', ?, ?, NOW())", [
      JSON.stringify({ roles: [{ roleId: a.seat, words: { aim: "Turn the heap every moon." } }], newRoles: [] }),
      a.id,
    ]);
    as(WELCOMER);
    expect((await h.call("GET", `/api/governance/role-applications/${a.id}`)).body.application.you).toMatchObject({ mayAdopt: false, holdsThePower: false });
    expect((await h.call("GET", WAITING_URL)).body.applications.map((w: any) => w.id)).not.toContain(a.id);
    const refused = await h.call("POST", `/api/governance/role-applications/${a.id}/adopt`);
    expect(refused.status).toBe(403);
    expect(refused.body.error).toBe("not_a_holder");
    // CONTROL: the holder of org.seat still may.
    as("u-hal");
    expect((await h.call("GET", `/api/governance/role-applications/${a.id}`)).body.application.you).toMatchObject({ mayAdopt: true });
  });
});
