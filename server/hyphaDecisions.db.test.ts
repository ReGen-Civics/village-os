/**
 * DECISIONS AND HYPHA against a scratch schema, the real landing job and a chain
 * made of an array.
 *
 * What this file holds it to:
 *
 *   1. Nothing chosen changes nothing: a village that decides here sees the same
 *      votes land at the same instants, and no record is written.
 *   2. A change that waits never takes effect before Hypha passed it, on any
 *      path, and never at all when Hypha ended it. It still waits its own
 *      instant and its steward's window.
 *   3. Two people stand behind every record, one proposal records one decision,
 *      and until both have spoken what Hypha says moves nothing.
 *   4. A silent chain changes nothing, and every step may be taken twice.
 *   5. A vote held on Hypha goes through the village's own verify and apply path.
 *   6. The village keeps the last word: what waits can be stopped or overtaken here,
 *      inside the limits of any veto, and nobody takes past its own vote what it votes on itself.
 *   7. No record names a member, and no page hands over other words than the record's.
 *   8. The text a code is made from is served beside the decision, byte for byte.
 */
import { createHash } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MODULES_BY_ID, type ModuleLifecycle } from "../shared/modules";
import { asIfBeforeLaunch, testPool, provisionTestDb, testDbConfigured, type TestDb } from "./db/testDb";
import { applyDueGovernance, landingRow, recordVeto, routeOutcome, vetoWindowOn, type LandingDeps, type SubjectCloser } from "./lib/applyDue";
import { ballotById, castVote, closeBallot, openBallot } from "./lib/ballots";
import type { DecisionChain, DecisionProposal } from "./lib/hypha/decisionChain";
import { ACCEPT_AGREEMENT_SELECTOR, BASE_AGREEMENTS_ADDRESS } from "./lib/hypha/decisionChain";
import type { HyphaDecisions } from "./lib/hypha/decisions";
import { landHyphaOutcome, type HyphaOutcome, type OutcomeLandingDeps } from "./lib/hypha/outcomeLanding";
import { proposalById } from "./lib/mechanics";
import { loadModuleSettings, setModuleLifecycle } from "./lib/modules";
import { setVariable } from "./lib/variables";
import { countUnfinishedBefore } from "./repos/ballotLandings";
import { recordGpsChangeProposal } from "./repos/gpsChangeProposals";
import { insertSeal, sealById } from "./repos/hyphaBooks";
import * as repo from "./repos/hyphaDecisions";
import { register } from "./routes/hyphaDecisions";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MOON = 20 * DAY;
const SPACE = "7";
const word = (n: string | number) => BigInt(n).toString(16).padStart(64, "0");

class FakeChain implements DecisionChain {
  id = 84531;
  silent = false;
  list: DecisionProposal[] = [];
  async chainId() {
    return this.silent ? null : this.id;
  }
  async proposal(id: string) {
    return this.silent ? null : (this.list.find((p) => p.id === id) ?? ("none" as const));
  }
  async openedSince(space: string, since: number) {
    return this.silent ? null : this.list.filter((p) => p.spaceId === space && p.openedAt >= since).reverse();
  }
  /** Somebody publishes a plain agreement there, and gets its number. */
  agree(over: Partial<DecisionProposal> = {}): DecisionProposal {
    const id = String(this.list.length + 1);
    const p: DecisionProposal = {
      id, spaceId: SPACE, openedAt: Date.now(), endsAt: Date.now() + 3 * DAY, executed: false, expired: false, withdrawn: false, turnedDown: false,
      calls: [{ target: BASE_AGREEMENTS_ADDRESS, value: BigInt(0), data: `${ACCEPT_AGREEMENT_SELECTOR}${word(over.spaceId ?? SPACE)}${word(id)}` }],
      ...over,
    };
    this.list.push(p);
    return p;
  }
}

describe.skipIf(!testDbConfigured())("decisions on Hypha", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let engine: HyphaDecisions;
  let server: http.Server;
  let base = "";
  let n = 0;
  const chain = new FakeChain();
  const stewards = new Set<string>();
  /** What took effect, by proposal or ballot, and what was let go without taking effect. */
  let applied: string[] = [];
  let unlanded: string[] = [];
  let told: string[] = [];
  let autoApply = true;
  let snaps = false;

  const sql = (q: string, v: unknown[] = []) => pool.query<mysql.RowDataPacket[]>(q, v); // module-review-ok: fixture SQL against a scratch schema, never a production table

  const closer: SubjectCloser = {
    async settle(b, outcome) {
      if (b.subjectType !== "gps_change") await sql("UPDATE mechanics_proposals SET status = ? WHERE id = ? AND status = 'onsite_vote'", [outcome === "passed" ? "passed_onsite" : "failed", b.subjectRef]);
      return { applied: [], held: null, proposerTold: null };
    },
    async execute(b) {
      applied.push(b.subjectRef);
      await sql("UPDATE mechanics_proposals SET status = 'applied' WHERE id = ?", [b.subjectRef]);
      return { applied: [], held: null, proposerTold: null };
    },
    async onUnlanded(b, why) {
      unlanded.push(`${b.subjectRef}:${why}`);
    },
  };
  const landing = (over: Partial<LandingDeps> = {}): LandingDeps => ({
    pool, vetoHours: () => 72, autoApplyEnabled: () => autoApply, stewardCouncil: () => false, stewardVetoTiers: () => "all",
    nextBoundaryAfter: (after) => new Date(after.getTime() + MOON), cycleNumberAt: () => 1, landingExpiryCycles: () => 3,
    closerFor: (s) => (["mechanics", "mint_rule", "gps_change"].includes(s) ? closer : undefined),
    notify: async () => {}, endedUnclosedCycle: async () => false, waitsForCycleClose: () => false, snapsToBoundary: () => snaps,
    onHypha: engine.wait, ...over,
  });
  const outcomeDeps = (): OutcomeLandingDeps => ({
    getPool: () => pool,
    notify: async (i) => { told.push(`${i.userId}: ${i.title}`); return {} as never; },
    notifyAdmins: async (_t, title) => { told.push(title); },
    proposalLink: (id) => `/p/${id}`,
    autoApply: () => autoApply,
    apply: async (p) => {
      applied.push(p.id);
      await sql("UPDATE mechanics_proposals SET status = 'applied' WHERE id = ?", [p.id]);
      return { ok: true, applied: p.changeSet.map((c) => c.key), queued: [], landsAtCycle: null, refusal: null, failed: [] };
    },
    checksItself: (id) => engine.checksItself(id),
    votedHere: (p) => engine.votedHere(p),
  });

  const call = async (as: string, method: string, path: string, body?: object) => {
    const res = await fetch(`${base}${path}`, { method, headers: { "x-as": as, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); // module-review-ok: the test calling its own server on this machine
    return { status: res.status, body: (await res.json()) as any };
  };
  const post = (as: string, id: string, what: string, body: object = {}) => call(as, "POST", `/api/admin/hypha/decisions/${id}/${what}`, body);

  const BIG = { key: "governance.tier_routine_quorum_pct", from: "0", to: "5", kind: "dial" };
  const SMALL = { key: "gratitude.base_budget", from: "100", to: "120", kind: "dial" };

  const proposal = async (set: object[], status: string, why = "Because it is better."): Promise<string> => {
    const id = `gmp-dec-${(n += 1)}`;
    await sql("INSERT INTO mechanics_proposals (id, title, rationale, status, proposer_user_id, change_set) VALUES (?,?,?,?,?,?)", [
      id, `Change number ${n}`, why, status, "u-proposer", JSON.stringify(set),
    ]);
    return id;
  };

  /** A vote here that carried. Its window ended an hour ago, so its own instant is three days on. */
  const carried = async (set: object[], over: { subjectType?: string; title?: string; why?: string; while?: () => Promise<unknown> } = {}) => {
    const subjectType = over.subjectType ?? "mechanics";
    const ref = subjectType === "gps_change" ? `gps-${(n += 1)}` : await proposal(set, "onsite_vote", over.why);
    const opened = await openBallot(pool, {
      subjectType, subjectRef: ref, title: over.title ?? `Vote on ${ref}`, docMarkdown: `# All of ${ref}\nProposed by Wren on 2027-01-01; 2 member(s) supported it.\n\nAsked by Wren on 2027-01-01.`, method: "custom", weightMode: "equal",
      unityPct: 60, quorumPct: 20, durationDays: 7, openedBy: "u-proposer", timing: "at_acceptance",
      electorate: ["u-a", "u-b", "u-st"].map((userId) => ({ userId, weight: 1 })),
    });
    if (!opened.ok) throw new Error(opened.error);
    if (subjectType === "gps_change") await recordGpsChangeProposal(pool, { ballotId: opened.ballot.id, statement: "We keep the river with Wren", proposedBy: "u-proposer" });
    else await sql("UPDATE mechanics_proposals SET ballot_id = ? WHERE id = ?", [opened.ballot.id, ref]);
    await over.while?.();
    for (const u of ["u-a", "u-b"]) await castVote(pool, opened.ballot.id, u, "yes");
    const closesAt = new Date(Date.now() - HOUR);
    await sql("UPDATE ballots SET closes_at = ? WHERE id = ?", [closesAt, opened.ballot.id]);
    const closed = await closeBallot(pool, { ballotId: opened.ballot.id, closedBy: "u-a", outcomeNote: "Carried.", closerMayCloseEarly: true });
    if (!closed.ok) throw new Error("the fixture did not close");
    const routing = await routeOutcome(landing(), closed.ballot!, "passed", "Carried.", "u-a", set.map((c: any) => String(c.kind ?? "dial")));
    return { id: opened.ballot.id, ref, routing, record: await repo.recordFor(pool, "ballot", opened.ballot.id) };
  };
  const later = (days: number) => new Date(Date.now() + days * DAY);
  const recordOf = async (id: string) => (await repo.recordById(pool, id))!;
  const statusOf = async (ref: string) => (await proposalById(pool, ref))?.status;
  /** Ana names the proposal and Ben reads it. */
  const onHypha = async (recordId: string, p: DecisionProposal) => {
    expect((await post("ana", recordId, "bind", { proposal: p.id })).status).toBe(200);
    expect((await post("ben", recordId, "match", { proposalId: p.id, matches: true })).status).toBe(200);
  };

  const moduleAt = async (lifecycle: ModuleLifecycle, id = "hypha") => {
    await loadModuleSettings(pool);
    // A change that waits holds the module on. Some of these cases need it off all the same, as a village whose row was changed before this build.
    const hypha = MODULES_BY_ID[id]!;
    const holds = hypha.openStateCheck;
    hypha.openStateCheck = undefined;
    try {
      expect(await setModuleLifecycle(id, lifecycle, null, { sharedPasswordPosture: () => false })).toMatchObject({ ok: true });
    } finally {
      hypha.openStateCheck = holds;
    }
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db);
    const people = ["ana", "ben", "cai", "u-proposer"].map((id) => ({ id, name: `${id} Person`, role: "member" }));
    const app = express();
    app.use(express.json());
    const may = (req: any) => stewards.has(String(req.headers["x-as"]));
    engine = register(app, {
      chain,
      authedUser: async (req: any) => people.find((p) => p.id === req.headers["x-as"]) ?? null,
      getPool: () => pool,
      members: { byId: async (id: string) => people.find((p) => p.id === id) ?? null, all: async () => people },
      firstName: (name: string) => name.split(" ")[0],
      isAdmin: async () => false,
      mayStillSee: async (req: any) => may(req),
      guardCapability: async (req: any, res: any) => may(req) || (res.status(403).json({ error: "no" }), false),
      capabilityCtx: async (u: any) => ({ stageIndex: 0, stageIndexOf: () => 99, roleCapabilities: stewards.has(u.id) ? ["proposal.decide"] : [] }),
      liveHoldersOf: async () => Array.from(stewards),
      notify: async (i: any) => void told.push(`${i.userId}: ${i.title}`),
      notifyAdmins: async (_t: string, title: string) => void told.push(title),
      villageName: () => "Our Village",
      origin: () => "https://village.example/",
      proposalDocument: async (id: string) => `# All of ${id}\nProposed by Wren on 2027-01-02; 0 member(s) supported it.\n\nWren Alder worked it out.`,
      land: (o: HyphaOutcome) => landHyphaOutcome(outcomeDeps(), o),
      landingDeps: () => landing(),
    } as any);
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 120_000);
  afterAll(async () => {
    await new Promise((r) => server?.close(r));
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    applied = []; unlanded = []; told = [];
    autoApply = true; snaps = false;
    chain.silent = false; chain.list = [];
    stewards.clear();
    for (const s of ["ana", "ben"]) stewards.add(s);
    await sql("DELETE FROM hypha_decisions");
    await sql("UPDATE ballots SET landing_status = 'not_applicable'");
    await setVariable(pool, "hypha.space_id", SPACE);
    await setVariable(pool, "hypha.org_url", "https://app.hypha.earth/en/dho/our-village");
    await setVariable(pool, "hypha.decisions_home", "both");
    await setVariable(pool, "hypha.decisions_confirm", "structural");
    await setVariable(pool, "governance.default_method", "custom");
    await moduleAt("members");
    await moduleAt("members", "governance");
  });

  // ── 1. Nothing chosen changes nothing ─────────────────────────────────────

  it.each([
    ["the village decides here", async () => void (await setVariable(pool, "hypha.decisions_home", "village"))],
    ["the module is off", () => moduleAt("off")],
    ["the module is only previewed by admins, before the Game has started", () => moduleAt("preview"), true],
  ] as Array<[string, () => Promise<void>, boolean?]>)("writes no record and holds nothing when %s", async (_why, set, early) => {
    await set();
    const v = await (early ? asIfBeforeLaunch(pool, () => carried([BIG])) : carried([BIG]));
    expect(v.record).toBeNull();
    expect(v.routing.held).not.toContain("Hypha");
    await applyDueGovernance(landing(), later(2));
    expect(applied).toEqual([]);
    await applyDueGovernance(landing(), later(4));
    expect(applied).toEqual([v.ref]);
    expect(await engine.lineFor(v.id)).toBeNull();
  });

  it("leaves a kind of vote that stays home alone", async () => {
    expect(await engine.wait.carried({ id: "b-x", subjectType: "role_seat", subjectRef: "r" } as never)).toBeNull();
    expect(await engine.wait.carried({ id: "b-y", subjectType: "village_launch", subjectRef: "start" } as never)).toBeNull();
    expect(await repo.openRecords(pool)).toEqual([]);
  });

  // ── 2. A change that waits ────────────────────────────────────────────────

  it("holds a big change past its own instant until Hypha passes it, then it lands by itself", async () => {
    const v = await carried([BIG]);
    expect(v.record).toMatchObject({ state: "prepared", waits: true });
    expect(v.routing.held).toContain("passes there");
    expect(told).toContain(`A carried change waits to be put on Hypha: ${v.record!.title}`);
    expect(v.record!.body).toContain("Our Village decided this by its own vote");
    expect(v.record!.body).toContain(`https://village.example/governance/decisions/${v.id}`);
    expect(v.record!.body).toContain(v.record!.digest);

    expect(await applyDueGovernance(landing(), later(4))).toMatchObject({ landed: 0, deferred: 1 });
    const p = chain.agree();
    await onHypha(v.record!.id, p);
    await engine.settle();
    await applyDueGovernance(landing(), later(4));
    expect(applied).toEqual([]);
    expect(await recordOf(v.record!.id)).toMatchObject({ state: "matched", seen: "open" });

    p.executed = true;
    // Hypha can mark one that ran as expired. It ran.
    p.expired = true;
    expect(await engine.settle()).toMatchObject({ passed: 1, ended: 0 });
    expect(await engine.settle()).toMatchObject({ passed: 0, ended: 0, dropped: 0 });
    // Hypha said yes early: the steward's window is still the village's own.
    await applyDueGovernance(landing(), later(2));
    expect(applied).toEqual([]);
    await applyDueGovernance(landing(), later(4));
    await applyDueGovernance(landing(), later(4));
    expect(applied).toEqual([v.ref]);
    expect(await engine.lineFor(v.id)).toMatchObject({ state: "confirmed", waits: true, proposalId: p.id });
  });

  it("never lands a change Hypha ended, and gives the proposal back to its proposer", async () => {
    const v = await carried([BIG]);
    const p = chain.agree();
    await onHypha(v.record!.id, p);
    p.expired = p.turnedDown = true;
    expect(await engine.settle()).toMatchObject({ ended: 1 });
    expect(await ballotById(pool, v.id)).toMatchObject({ status: "failed" });
    expect((await landingRow(pool, v.id))?.landingStatus).toBe("expired");
    expect(await statusOf(v.ref)).toBe("open");
    expect(unlanded).toEqual([`${v.ref}:written_off`]);
    expect(told).toContain(`u-proposer: The vote did not pass: Vote on ${v.ref}`);
    await applyDueGovernance(landing(), later(90));
    expect(await engine.settle()).toMatchObject({ ended: 0, dropped: 0 });
    expect(applied).toEqual([]);
    // It is over: the record cannot be tied to a second proposal to bring the change back.
    expect((await post("ana", v.record!.id, "bind", { proposal: chain.agree().id })).status).toBe(409);
  });

  it("finishes what a run that stopped halfway began", async () => {
    const v = await carried([BIG]);
    const p = chain.agree();
    await onHypha(v.record!.id, p);
    p.expired = p.turnedDown = true;
    await repo.noteSeen(pool, v.record!.id, "ended", p.endsAt);
    await sql("UPDATE ballots SET status = 'failed', landing_status = 'expired' WHERE id = ?", [v.id]);
    expect(await engine.settle()).toMatchObject({ ended: 1, dropped: 0 });
    expect((await recordOf(v.record!.id)).state).toBe("refused");
  });

  it("keeps the steward's stop: a vetoed change is dropped, and a later yes on Hypha brings nothing back", async () => {
    const v = await carried([BIG]);
    const p = chain.agree();
    await onHypha(v.record!.id, p);
    const veto = await recordVeto({ pool, closerFor: () => closer }, { ballotId: v.id, stewardId: "u-st", reason: "Not like this" });
    expect(veto.ok).toBe(true);
    p.executed = true;
    expect(await engine.settle()).toMatchObject({ dropped: 1, passed: 0 });
    await applyDueGovernance(landing(), later(4));
    expect(applied).toEqual([]);
    expect(await engine.lineFor(v.id)).toBeNull();
  });

  it("writes off a change nobody put on Hypha like any other, and never one that is there", async () => {
    const [left, there] = [await carried([BIG]), await carried([BIG])];
    await onHypha(there.record!.id, chain.agree({ endsAt: later(90).getTime() }));
    await applyDueGovernance(landing(), later(4 + 65));
    expect((await landingRow(pool, left.id))?.landingStatus).toBe("expired");
    expect((await landingRow(pool, there.id))?.landingStatus).toBe("pending");
    expect(await engine.settle()).toMatchObject({ dropped: 1 });
    expect((await recordOf(left.record!.id)).state).toBe("dropped");
  });

  it("does not wait for good on a proposal Hypha never settles, and still takes its yes until then", async () => {
    const [stuck, late] = [await carried([BIG]), await carried([BIG])];
    const [a, b] = [chain.agree(), chain.agree()];
    await onHypha(stuck.record!.id, a);
    await onHypha(late.record!.id, b);
    a.endsAt = b.endsAt = Date.now() - 2 * HOUR;
    expect(await engine.settle()).toMatchObject({ passed: 0, ended: 0, dropped: 0 });
    await applyDueGovernance(landing(), later(4));
    expect(applied).toEqual([]);
    b.executed = true;
    await engine.settle();
    await applyDueGovernance(landing(), later(4 + 65));
    expect(applied).toEqual([late.ref]);
    expect((await landingRow(pool, stuck.id))?.landingStatus).toBe("expired");
    a.executed = true;
    expect(await engine.settle()).toMatchObject({ dropped: 1, passed: 0 });
    expect(applied).toEqual([late.ref]);
  });

  it("holds a change that would have taken effect at the close", async () => {
    await setVariable(pool, "hypha.decisions_confirm", "all");
    const v = await carried([{ key: "token_send", kind: "token_send", to: "1" }]);
    expect(applied).toEqual([]);
    expect(v.routing.held).toContain("Hypha");
    // A change that may be about a person is named on Hypha only as one more change.
    expect(v.record!.body).toContain("One more change, written out in the full decision");
    await applyDueGovernance(landing());
    expect(applied).toEqual([]);
    const p = chain.agree();
    await onHypha(v.record!.id, p);
    p.executed = true;
    await engine.settle();
    await applyDueGovernance(landing(), later(4));
    expect(applied).toEqual([v.ref]);
  });

  it("gives a cycle-timed change that Hypha passed late the next turn of the cycle, never the middle of one", async () => {
    snaps = true;
    const v = await carried([BIG]);
    const p = chain.agree();
    await onHypha(v.record!.id, p);
    await sql("UPDATE ballots SET lands_at = ? WHERE id = ?", [new Date(Date.now() - 5 * DAY), v.id]);
    p.executed = true;
    await engine.settle();
    const at = (await landingRow(pool, v.id))!.landsAt!.getTime();
    expect(Math.abs(at - (Date.now() + 3 * DAY + MOON))).toBeLessThan(60_000);
    await applyDueGovernance(landing(), later(21));
    expect(applied).toEqual([]);
    await applyDueGovernance(landing(), later(24));
    expect(applied).toEqual([v.ref]);
  });

  it("lets a village vote its way back without Hypha, and nothing else ride along", async () => {
    await setVariable(pool, "hypha.decisions_confirm", "all");
    const back = { key: "hypha.decisions_home", from: "both", to: "village", kind: "dial" };
    expect((await carried([back])).record).toMatchObject({ waits: false });
    expect((await carried([back, SMALL])).record).toMatchObject({ waits: true });
  });

  it("does not hold a moon's digest for a change that waits", async () => {
    const v = await carried([BIG]);
    await sql("UPDATE ballots SET lands_at = ? WHERE id = ?", [new Date(Date.now() - DAY), v.id]);
    expect(await countUnfinishedBefore(pool, new Date())).toBe(0);
    await sql("DELETE FROM hypha_decisions");
    expect(await countUnfinishedBefore(pool, new Date())).toBe(1);
  });

  // ── The village keeps the last word ───────────────────────────────────────

  it("keeps the steward's door open while a change waits, long after its own instant", async () => {
    const v = await carried([BIG]);
    await sql("UPDATE ballots SET lands_at = ? WHERE id = ?", [new Date(Date.now() - 5 * DAY), v.id]);
    expect(await vetoWindowOn(pool, v.id)).toEqual({ open: true, known: true });
    // The brake does not turn it into a landing that failed.
    autoApply = false;
    await applyDueGovernance(landing());
    expect(await recordVeto({ pool, closerFor: () => closer }, { ballotId: v.id, stewardId: "u-st", reason: "Not like this" })).toMatchObject({ ok: true });
    expect(await statusOf(v.ref)).toBe("open");
    // One that waits for nothing keeps its own window.
    await setVariable(pool, "hypha.decisions_confirm", "none");
    const plain = await carried([BIG]);
    await sql("UPDATE ballots SET lands_at = ? WHERE id = ?", [new Date(Date.now() - DAY), plain.id]);
    expect((await vetoWindowOn(pool, plain.id)).open).toBe(false);
  });

  it("starts a whole window of notice when Hypha passes a change that waited past its own instant", async () => {
    const v = await carried([BIG]);
    const p = chain.agree();
    await onHypha(v.record!.id, p);
    await sql("UPDATE ballots SET lands_at = ? WHERE id = ?", [new Date(Date.now() - 20 * DAY), v.id]);
    p.executed = true;
    expect(await engine.settle()).toMatchObject({ passed: 1 });
    await applyDueGovernance(landing(), later(2.9));
    expect(applied).toEqual([]);
    expect(await vetoWindowOn(pool, v.id)).toEqual({ open: true, known: true });
    await applyDueGovernance(landing(), later(3.1));
    expect(applied).toEqual([v.ref]);
  });

  it("lets no steward stop a change that waits when the vote locked it, or when the village brought it back over a veto", async () => {
    const stop = (ballotId: string) => recordVeto({ pool, closerFor: () => closer }, { ballotId, stewardId: "u-st", reason: "Not this" });
    const locked = await carried([{ key: "governance.steward_subjects", from: "", to: "gratitude", kind: "dial" }]);
    expect(locked.record).toMatchObject({ waits: true });
    expect(await landingRow(pool, locked.id)).toMatchObject({ vetoLocked: true });
    expect(await stop(locked.id)).toMatchObject({ ok: false });

    const first = await carried([BIG]);
    expect(await stop(first.id)).toMatchObject({ ok: true });
    const again = await carried([BIG]);
    await sql("UPDATE mechanics_proposals SET supersedes_proposal_id = ?, supersedes_relation = 'overrides' WHERE id = ?", [first.ref, again.ref]);
    expect(await stop(again.id)).toMatchObject({ ok: false });
    for (const v of [locked, again]) expect((await landingRow(pool, v.id))?.landingStatus).toBe("pending");
  });

  it("drops a change that waited once a later decision has changed the same setting, before Hypha answers and after", async () => {
    await setVariable(pool, "hypha.decisions_confirm", "all");
    const [early, passed, other] = [await carried([BIG]), await carried([BIG]), await carried([SMALL])];
    for (const v of [early, passed, other]) await sql("UPDATE ballots SET closed_at = DATE_SUB(closed_at, INTERVAL 2 DAY) WHERE id = ?", [v.id]);
    const p = chain.agree({ executed: true });
    await onHypha(passed.record!.id, p);
    await engine.settle();
    await setVariable(pool, "hypha.decisions_confirm", "none");
    const newer = await carried([{ ...BIG, to: "9" }]);
    // Carried is not yet changed: until the newer one is in effect, nothing lapses.
    expect(await engine.settle()).toMatchObject({ dropped: 0 });
    await sql("UPDATE ballots SET lands_at = ? WHERE id = ?", [new Date(Date.now() - HOUR), newer.id]);
    await applyDueGovernance(landing());
    expect(applied).toEqual([newer.ref]);

    await applyDueGovernance(landing(), later(9));
    expect(applied, "neither older change lands over it").toEqual([newer.ref]);
    for (const v of [early, passed]) {
      expect((await landingRow(pool, v.id))?.landingStatus).toBe("expired");
      expect(await statusOf(v.ref)).toBe("open");
      expect(told).toContain(`u-proposer: This no longer waits for Hypha, and it is yours again: Vote on ${v.ref}`);
    }
    await engine.settle();
    expect((await recordOf(early.record!.id)).state).toBe("dropped");
    expect((await recordOf(other.record!.id)).state, "another setting waits on").toBe("prepared");
  });

  it.each([
    ["switches the module off by its vote", async () => {
      // By hand it is asked to settle first. By the village's vote it goes off.
      expect(await setModuleLifecycle("hypha", "off", "ana", { sharedPasswordPosture: () => false })).toMatchObject({ ok: false, status: 409 });
      expect(await setModuleLifecycle("hypha", "off", null, { sharedPasswordPosture: () => false, byVillageVote: true })).toMatchObject({ ok: true });
    }],
    ["brings its decisions home", async () => void (await setVariable(pool, "hypha.decisions_home", "village"))],
  ])("gives back what waits when the village %s, with Base silent", async (_how, goHome) => {
    const v = await carried([BIG]);
    await onHypha(v.record!.id, chain.agree());
    chain.silent = true;
    expect(await MODULES_BY_ID["hypha"].openStateCheck!()).toMatchObject({ count: 1 });
    await goHome();
    expect(await engine.settle()).toMatchObject({ dropped: 1, silent: 0 });
    expect(await statusOf(v.ref)).toBe("open");
    expect(told).toContain(`u-proposer: This no longer waits for Hypha, and it is yours again: Vote on ${v.ref}`);
    await applyDueGovernance(landing(), later(9));
    expect(applied).toEqual([]);
    expect(await MODULES_BY_ID["hypha"].openStateCheck!()).toMatchObject({ count: 0 });
  });

  it("fixes whether a change waits when its vote opens, whatever anybody's hand does to the module while it runs", async () => {
    const v = await carried([BIG], { while: () => moduleAt("preview") });
    expect(v.record).toMatchObject({ waits: true, state: "prepared" });
    await applyDueGovernance(landing(), later(9));
    expect(applied).toEqual([]);
    // Lowered before the vote opens, in a village that has started, it is the same choice of the village's.
    expect((await carried([BIG])).record).toMatchObject({ waits: true });
    await moduleAt("members");
    // The dial that says what waits is the village's too, and a vote already open keeps what it was opened on.
    expect((await carried([BIG], { while: () => setVariable(pool, "hypha.decisions_confirm", "none") })).record).toMatchObject({ waits: true });
    expect((await carried([SMALL], { while: () => setVariable(pool, "hypha.decisions_confirm", "all") })).record).toMatchObject({ waits: false });
    await setVariable(pool, "hypha.decisions_confirm", "structural");
    // Only the village's own choice to decide in one place ends it.
    expect((await carried([BIG], { while: () => setVariable(pool, "hypha.decisions_home", "village") })).record).toBeNull();
  });

  it("asks a person to let a vote finish that was opened on those terms, before the module goes off", async () => {
    let asked: unknown;
    await carried([BIG], { while: async () => { asked = await MODULES_BY_ID["hypha"].openStateCheck!(); } });
    expect(asked).toMatchObject({ count: 1, description: expect.stringContaining("running now") });
    await carried([SMALL], { while: async () => { asked = await MODULES_BY_ID["hypha"].openStateCheck!(); } });
    expect(asked, "the one above waits, and this one will not").toMatchObject({ count: 1, description: expect.not.stringContaining("running now") });
  });

  it("keeps waiting when only an admin's hand lowers the module to preview", async () => {
    const v = await carried([BIG]);
    await moduleAt("preview");
    expect(await engine.settle()).toMatchObject({ dropped: 0 });
    expect((await recordOf(v.record!.id)).state).toBe("prepared");
  });

  it("writes off a change that is on Hypha once its vote there is over, though Base never answers again", async () => {
    const v = await carried([BIG]);
    await onHypha(v.record!.id, chain.agree());
    await engine.settle();
    chain.silent = true;
    expect(await applyDueGovernance(landing(), later(4 + 65))).toMatchObject({ expired: 1 });
    expect(await recordOf(v.record!.id)).toMatchObject({ seen: "open" });
    expect((await landingRow(pool, v.id))?.landingStatus).toBe("expired");
  });

  it.each([
    ["the one who published it took it back", { withdrawn: true }],
    ["too few voted before its time ran out", { expired: true }],
  ])("keeps the village's decision when %s on Hypha, and lets it be published again", async (_why, over) => {
    const v = await carried([BIG]);
    const id = v.record!.id;
    const first = chain.agree();
    await onHypha(id, first);
    Object.assign(first, over);
    expect(await engine.settle()).toMatchObject({ freed: 1, ended: 0, dropped: 0 });
    expect(await recordOf(id)).toMatchObject({ state: "prepared", proposalId: null, endsAt: null, matchedBy: null, note: expect.stringContaining("Put this there again") });
    expect(told).toContain(`Hypha closed this with no answer, so it can be put there again: ${v.record!.title}`);
    expect(await ballotById(pool, v.id)).toMatchObject({ status: "passed" });
    expect((await post("ana", id, "bind", { proposal: first.id })).body.code).toBe("hypha.proposalEnded");
    const second = chain.agree();
    await onHypha(id, second);
    second.executed = true;
    expect(await engine.settle()).toMatchObject({ passed: 1 });
    await applyDueGovernance(landing(), later(4));
    expect(applied).toEqual([v.ref]);
  });

  it("lets nobody take a change to Hypha past the village's own vote", async () => {
    const small = (await proposalById(pool, await proposal([SMALL], "open")))!;
    const big = (await proposalById(pool, await proposal([BIG], "open")))!;
    expect(await engine.votedHere(small)).toMatchObject({ code: "hypha.voteIsHere" });
    await engine.sent(small.id);
    expect(await repo.recordFor(pool, "proposal", small.id)).toBeNull();

    await setVariable(pool, "governance.default_method", "hypha");
    expect(await engine.votedHere(small)).toBeNull();
    expect(await engine.votedHere(big), "constitutional, whatever was chosen").toMatchObject({ code: "hypha.voteIsHereConstitutional" });
    await engine.sent(big.id);
    expect(await repo.recordFor(pool, "proposal", big.id)).toBeNull();

    // A steward stopped it here, so Hypha is no way around that.
    await setVariable(pool, "governance.default_method", "custom");
    await setVariable(pool, "hypha.decisions_confirm", "none");
    const v = await carried([SMALL]);
    await recordVeto({ pool, closerFor: () => closer }, { ballotId: v.id, stewardId: "u-st", reason: "No" });
    await setVariable(pool, "governance.default_method", "hypha");
    expect(await engine.votedHere((await proposalById(pool, v.ref))!)).toMatchObject({ code: "hypha.voteIsHereStopped" });
  });

  it("names what opens the vote when a change is always voted here and nobody can vote here", async () => {
    await setVariable(pool, "governance.default_method", "hypha");
    const [big, small] = [(await proposalById(pool, await proposal([BIG], "open")))!, (await proposalById(pool, await proposal([SMALL], "open")))!];
    await moduleAt("off", "governance");
    expect(await engine.votedHere(big)).toMatchObject({ code: "hypha.voteIsHereSwitchOn" });
    expect(await engine.votedHere(small), "this one still has its door to Hypha").toBeNull();
    await setVariable(pool, "governance.default_method", "custom");
    await setVariable(pool, "hypha.decisions_home", "village");
    expect(await engine.votedHere(big)).toMatchObject({ code: "hypha.voteIsHereSwitchOn" });
    await setVariable(pool, "hypha.decisions_home", "both");
    expect(await engine.votedHere(small)).toMatchObject({ code: "hypha.voteIsHereSwitchOn" });
  });

  // ── One set of words ──────────────────────────────────────────────────────

  const sha = (text: string) => createHash("sha256").update(text).digest("hex");

  it("serves the very text each code is made from, where the record says it is", async () => {
    const v = await carried([BIG]);
    const view = (await call("ana", "GET", "/api/admin/hypha/decisions")).body.records[0];
    const line = (await engine.lineFor(v.id))!;
    for (const said of [view, line]) {
      expect(said.digest).toBe(v.record!.digest);
      expect(sha(said.document)).toBe(said.digest);
    }
    expect(v.record!.body.endsWith(line.digest)).toBe(true);
    expect(v.record!.body).not.toContain("full text");

    await setVariable(pool, "governance.default_method", "hypha");
    const ref = await proposal([SMALL], "open");
    await sql("UPDATE mechanics_proposals SET status = 'to_hypha' WHERE id = ?", [ref]);
    await engine.sent(ref);
    const doc = await engine.documentFor((await proposalById(pool, ref))!);
    expect(sha(doc.markdown)).toBe(doc.digest);
    expect((await repo.recordFor(pool, "proposal", ref))!.body.endsWith(doc.digest!)).toBe(true);
  });

  it("hands a page the record's own words, none before there is a record, and no name where there never is one", async () => {
    await sql("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", ["u-wren", "Wren Alder", "wren@example.test", "h"]);
    try {
      await setVariable(pool, "governance.default_method", "hypha");
      const ref = await proposal([SMALL], "open", "Wren Alder worked it out.");
      const at = async () => (await proposalById(pool, ref))!;
      const to = (status: string) => sql("UPDATE mechanics_proposals SET status = ? WHERE id = ?", [status, ref]);
      expect(await engine.handoff(await at())).toMatchObject({ ok: false, status: 409, code: "hypha.takeItFirst" });
      const big = (await proposalById(pool, await proposal([BIG], "open")))!;
      expect(await engine.handoff(big)).toMatchObject({ ok: false, code: "hypha.voteIsHereConstitutional" });

      await to("to_hypha");
      await engine.sent(ref);
      const r = (await repo.recordFor(pool, "proposal", ref))!;
      expect(await engine.handoff(await at())).toMatchObject({ ok: true, handoff: { title: r.title, text: r.body } });

      // It came back here, and goes there once more: new words, and a record somebody can name a proposal for.
      await setVariable(pool, "governance.default_method", "custom");
      expect(await engine.settle()).toMatchObject({ dropped: 1 });
      expect(await statusOf(ref)).toBe("open");
      await setVariable(pool, "governance.default_method", "hypha");
      expect(await engine.handoff(await at())).toMatchObject({ ok: false, code: "hypha.takeItFirst" });
      await to("to_hypha");
      await engine.sent(ref);
      expect((await repo.recordFor(pool, "proposal", ref))!.state).toBe("prepared");

      // With the module off nothing is recorded, and the page hands over the document with nobody in it.
      await moduleAt("off");
      const plain = await proposal([SMALL], "to_hypha", "Wren Alder worked it out.");
      await sql("UPDATE mechanics_proposals SET title = 'Ask Wren' WHERE id = ?", [plain]);
      const p = (await proposalById(pool, plain))!;
      expect(await engine.handoff(p)).toMatchObject({ ok: true, handoff: { title: null, nameless: "Ask a member" } });
      const out = JSON.stringify([await engine.handoff(p), await engine.documentFor(p)]);
      expect(out).toContain("All of");
      expect(out).not.toMatch(/Wren|Alder|Proposed by/);
    } finally {
      await sql("DELETE FROM users WHERE id = 'u-wren'");
    }
  });

  it("names no member in anything it writes for Hypha or keeps beside it", async () => {
    await sql("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", ["u-wren", "Wren Alder", "wren@example.test", "h"]);
    try {
      const gps = await carried([], { subjectType: "gps_change" });
      const rule = await carried([BIG], { title: "What Wren asked for", why: "Wren Alder worked it out.\nIt is kinder." });
      for (const v of [gps, rule]) {
        const text = [v.record!.title, v.record!.body, await repo.documentOf(pool, v.record!.id)].join("\n");
        expect(text).not.toMatch(/Wren|Alder|u-wren/);
        expect(text).not.toMatch(/Asked by|Proposed by/);
      }
      expect(gps.record!.body).toContain("What this village is for: We keep the river with a member");
      expect(rule.record!.body).toContain("It is kinder.");
      expect(rule.record!.title).toContain("What a member asked for");
    } finally {
      await sql("DELETE FROM users WHERE id = 'u-wren'");
    }
  });

  // ── A change that is only recorded ────────────────────────────────────────

  it("lands a small change on its own time, and records it once it is in effect", async () => {
    const v = await carried([SMALL]);
    expect(v.record).toMatchObject({ state: "waiting", waits: false });
    expect(await engine.settle()).toMatchObject({ dropped: 0 });
    expect((await recordOf(v.record!.id)).state).toBe("waiting");
    expect(await engine.lineFor(v.id)).toBeNull();
    expect((await post("ana", v.record!.id, "bind", { proposal: chain.agree().id })).status).toBe(409);
    await applyDueGovernance(landing(), later(4));
    expect(applied).toEqual([v.ref]);
    await engine.settle();
    expect((await recordOf(v.record!.id)).state).toBe("prepared");
    expect(v.record!.body).toContain("It is in effect");

    // Hypha says no: the decision here stands, and the record may be tried again.
    const no = chain.agree();
    await onHypha(v.record!.id, no);
    no.expired = no.turnedDown = true;
    expect(await engine.settle()).toMatchObject({ ended: 1 });
    expect(await statusOf(v.ref)).toBe("applied");
    expect(unlanded).toEqual([]);
    const again = chain.agree();
    await onHypha(v.record!.id, again);
    again.executed = true;
    expect(await engine.settle()).toMatchObject({ passed: 1 });
  });

  it("never records a small change a steward stopped", async () => {
    const v = await carried([SMALL]);
    await recordVeto({ pool, closerFor: () => closer }, { ballotId: v.id, stewardId: "u-st", reason: "No" });
    expect(await engine.settle()).toMatchObject({ dropped: 1 });
    expect((await call("ana", "GET", "/api/admin/hypha/decisions")).body.records[0]).toMatchObject({ state: "dropped" });
  });

  it("records the governing purpose with its own text, and waits for it only when everything waits", async () => {
    const quiet = await carried([], { subjectType: "gps_change" });
    expect(quiet.record).toMatchObject({ waits: false });
    await setVariable(pool, "hypha.decisions_confirm", "all");
    const held = await carried([], { subjectType: "gps_change" });
    expect(held.record).toMatchObject({ waits: true });
    expect(held.record!.body).toContain("What this village is for: We keep the river");
    expect(held.record!.body, "the document says who asked, and stays here").not.toContain("# All of");
  });

  // ── 3. Naming a proposal, and reading it ──────────────────────────────────

  it("needs a second reader, and lets one person do both only when there is nobody else", async () => {
    const v = await carried([BIG]);
    const id = v.record!.id;
    const p = chain.agree({ executed: true });
    await post("ana", id, "bind", { proposal: p.id });
    // Passed on Hypha, and nobody has read whether it says the same thing.
    expect(await engine.settle()).toMatchObject({ passed: 0 });
    expect(await recordOf(id)).toMatchObject({ state: "bound", seen: "passed" });
    expect(await post("ana", id, "match", { proposalId: p.id, matches: true })).toMatchObject({ status: 409, body: { code: "hypha.secondReader" } });
    const view = async (as: string) => (await call(as, "GET", "/api/admin/hypha/decisions")).body.records[0];
    expect([(await view("ana")).mayMatch, (await view("ben")).mayMatch]).toEqual([false, true]);
    // An answer about a proposal the record no longer names is about nothing.
    expect((await post("ben", id, "match", { proposalId: "999", matches: true })).status).toBe(409);

    stewards.delete("ben");
    expect((await post("ben", id, "match", { proposalId: p.id, matches: true })).status).toBe(403);
    expect((await view("ana")).mayMatch).toBe(true);
    expect((await post("ana", id, "match", { proposalId: p.id, matches: true })).status).toBe(200);
    expect(await recordOf(id)).toMatchObject({ state: "matched", matchedAlone: true });
    expect(await engine.settle()).toMatchObject({ passed: 1 });
  });

  it("lets go of a proposal whose words differ, and of one named by mistake", async () => {
    const v = await carried([BIG]);
    const id = v.record!.id;
    const [wrong, right] = [chain.agree(), chain.agree()];
    await post("ana", id, "bind", { proposal: wrong.id });
    expect(await post("ben", id, "match", { proposalId: wrong.id, matches: false })).toMatchObject({ status: 200, body: { matched: false } });
    expect(await recordOf(id)).toMatchObject({ state: "prepared", proposalId: null, note: expect.stringContaining("A steward read proposal") });
    await post("ana", id, "bind", { proposal: wrong.id });
    expect((await post("ana", id, "bind", { proposal: right.id })).status).toBe(200);
    wrong.withdrawn = true;
    await engine.settle();
    expect(await recordOf(id)).toMatchObject({ state: "bound", proposalId: right.id, seen: "open" });
    // Once two people agreed, nobody swaps it alone.
    await post("ben", id, "match", { proposalId: right.id, matches: true });
    expect((await post("ana", id, "bind", { proposal: chain.agree().id })).status).toBe(409);
  });

  it("lets one proposal record one decision, even when two people press at once", async () => {
    const [a, b] = [await carried([BIG]), await carried([BIG])];
    const p = chain.agree();
    const both = await Promise.all([post("ana", a.record!.id, "bind", { proposal: p.id }), post("ben", b.record!.id, "bind", { proposal: p.id })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(both.find((r) => r.status === 409)!.body.code).toBe("hypha.proposalTaken");
  });

  it("finds the agreement by itself, and takes Hypha's own address for it", async () => {
    const v = await carried([BIG]);
    const id = v.record!.id;
    const link = "https://app.hypha.earth/en/dho/our-village/agreements/proposal/change-1a2b3c4d";
    expect(await post("ana", id, "bind", { proposal: link })).toMatchObject({ status: 404, body: { code: "hypha.proposalNotFound" } });
    chain.agree({ spaceId: "8" });
    chain.agree({ calls: [] });
    chain.agree({ openedAt: Date.now() - DAY });
    chain.agree({ expired: true });
    const p = chain.agree();
    expect((await post("ben", id, "find")).body.found).toEqual([{ id: p.id, openedAt: expect.any(String), seen: "open" }]);
    expect(await post("ana", id, "bind", { proposal: link })).toMatchObject({ status: 200, body: { proposalId: p.id } });
    expect((await call("ana", "GET", "/api/admin/hypha/decisions")).body.records[0]).toMatchObject({ proposalUrl: link, boundBy: "ana" });

    const w = await carried([BIG]);
    chain.agree();
    chain.agree();
    expect(await post("ana", w.record!.id, "bind", { proposal: link })).toMatchObject({ status: 409, body: { code: "hypha.proposalSeveral" } });
  });

  it("refuses every proposal that is not this village's plain agreement, in a sentence", async () => {
    const id = (await carried([BIG])).record!.id;
    const code = async (proposal: unknown) => (await post("ana", id, "bind", { proposal })).body.code;
    expect(await code(chain.agree({ spaceId: "8" }).id)).toBe("hypha.proposalOtherSpace");
    expect(await code(chain.agree({ openedAt: Date.now() - DAY }).id)).toBe("hypha.proposalTooEarly");
    expect(await code(chain.agree({ calls: [] }).id)).toBe("hypha.proposalDoesMore");
    expect(await code(chain.agree({ calls: [{ target: "0x" + "1".repeat(40), value: BigInt(0), data: "0x" }] }).id)).toBe("hypha.proposalNotAgreement");
    expect(await code(chain.agree({ id: "900" }).id)).toBe("hypha.proposalWrongNumber");
    expect(await code(chain.agree({ withdrawn: true }).id)).toBe("hypha.proposalEnded");
    expect(await code("12345")).toBe("hypha.proposalNotSettled");
    expect(await code("our proposal")).toBe("hypha.proposalUnreadable");
    // Members would be shown this address as the proposal's own page.
    expect(await code("https://elsewhere.example/en/dho/our-village/agreements/proposal/change-1a2b3c4d")).toBe("hypha.proposalUnreadable");
    await setVariable(pool, "hypha.space_id", "");
    expect(await code("1")).toBe("hypha.spaceMissing");
    expect(await recordOf(id)).toMatchObject({ state: "prepared", proposalId: null });
  });

  // ── 4. A silent chain ─────────────────────────────────────────────────────

  it("changes nothing while Base does not answer, or answers for another chain", async () => {
    const v = await carried([BIG]);
    const id = v.record!.id;
    chain.silent = true;
    expect((await post("ana", id, "find")).status).toBe(503);
    expect((await post("ana", id, "bind", { proposal: "1" })).status).toBe(503);
    chain.silent = false;
    const p = chain.agree();
    await onHypha(id, p);
    p.executed = true;
    chain.silent = true;
    expect(await engine.settle()).toMatchObject({ silent: 1, passed: 0 });
    chain.silent = false;
    chain.id = 1;
    expect(await engine.settle()).toMatchObject({ silent: 1, passed: 0 });
    chain.id = 84531;
    await applyDueGovernance(landing(), later(4));
    expect(applied).toEqual([]);
    expect(await engine.settle()).toMatchObject({ passed: 1 });
  });

  // ── The sealed books ──────────────────────────────────────────────────────

  it("gives each sealed moon a record of its own while decisions live in both places, and a seal Hypha passed says where it stands", async () => {
    const seal = (k: number) => ({ id: `seal-dec-${k}`, moon: `lunar-${k}`, until: `2026-12-0${k}T00:00:00.000Z`, seal: String(k).repeat(64) });
    const rows = async () => (await repo.openRecords(pool)).filter((r) => r.kind === "note").sort((a, b) => a.ref.localeCompare(b.ref)); // two made in one second have no order of their own
    await setVariable(pool, "hypha.decisions_home", "village");
    await engine.sealed(seal(1));
    await setVariable(pool, "hypha.decisions_home", "both");
    await moduleAt("off");
    await engine.sealed(seal(1));
    expect(await rows(), "nothing for a village that did not choose it").toEqual([]);

    await moduleAt("members");
    await insertSeal(pool as never, { ...seal(1), until: Date.parse(seal(1).until), rows: 0, header: "h", previous: "p" });
    for (const s of [seal(1), seal(1), seal(2)]) await engine.sealed(s);
    const made = await rows();
    expect(made.map((r) => [r.ref, r.state, r.waits])).toEqual([["seal:seal-dec-1", "prepared", false], ["seal:seal-dec-2", "prepared", false]]);
    expect(made[0].title).toMatch(/^Sealed books: lunar-1 V[0-9A-Z]{7}$/);
    expect(made[0].body).toContain(`Village books, lunar-1. Seal: ${"1".repeat(64)}`);
    expect(made[0].body).toContain("Our Village sealed its books up to 2026-12-01");

    const p = chain.agree();
    await onHypha(made[0].id, p);
    p.executed = true;
    expect(await engine.settle()).toMatchObject({ passed: 1 });
    expect((await recordOf(made[0].id)).state).toBe("confirmed");
    expect((await sealById(pool, "seal-dec-1"))?.publishedRef).toBe(p.id);
  });

  // ── 5. The vote held on Hypha ─────────────────────────────────────────────

  describe("when the village votes on Hypha", () => {
    const taken = async (set: object[] = [SMALL]) => {
      await setVariable(pool, "governance.default_method", "hypha");
      const ref = await proposal(set, "to_hypha");
      await engine.sent(ref);
      return { ref, record: (await repo.recordFor(pool, "proposal", ref))! };
    };
    const hub = (ref: string, outcome: "passed" | "failed", about: { number?: string; titled?: string } = {}) =>
      landHyphaOutcome(outcomeDeps(), { proposalId: ref, outcome, txHash: "0xabc", hyphaRef: null, space: "match", from: "hub", ...about });

    it("applies what Hypha passed, through the same path the callback takes, once", async () => {
      const { ref, record } = await taken();
      expect(record).toMatchObject({ state: "prepared", waits: true });
      expect(record.body).toContain("brings this change to a vote here");
      expect((await call("ana", "GET", "/api/admin/hypha/decisions")).body).toMatchObject({ home: "hypha", createUrl: "https://app.hypha.earth/en/dho/our-village/agreements/create" });
      const p = chain.agree();
      expect(await engine.numberOf(ref)).toBe(p.id);
      // Somebody outside says it passed. This village asks Base and two people.
      expect((await hub(ref, "passed")).body).toMatchObject({ status: "to_hypha", held: expect.any(String) });
      await onHypha(record.id, p);
      p.executed = true;
      await engine.settle();
      await engine.settle();
      expect(applied).toEqual([ref]);
      expect(await statusOf(ref)).toBe("applied");
      expect((await recordOf(record.id)).state).toBe("confirmed");
      expect((await hub(ref, "failed")).body).toMatchObject({ idempotent: true, status: "applied" });
    });

    it("closes what Hypha ended, and tells the proposer", async () => {
      const { ref, record } = await taken();
      const p = chain.agree();
      await onHypha(record.id, p);
      p.expired = p.turnedDown = true;
      await engine.settle();
      expect(await statusOf(ref)).toBe("failed");
      expect(applied).toEqual([]);
      expect(told.some((t) => t.startsWith("u-proposer: The vote did not pass"))).toBe(true);
    });

    it("gives a change back when the village votes here again before Hypha answered, and applies no late yes", async () => {
      const { ref, record } = await taken();
      const p = chain.agree();
      await onHypha(record.id, p);
      await setVariable(pool, "governance.default_method", "custom");
      p.executed = true;
      expect(await engine.settle()).toMatchObject({ dropped: 1, passed: 0 });
      expect([await statusOf(ref), applied]).toEqual(["open", []]);
    });

    it("holds what Hypha passed for the village's own vote when it is the village's to vote on", async () => {
      const big = await taken([BIG]).then((t) => t.ref);
      expect(await repo.recordFor(pool, "proposal", big)).toBeNull();
      expect((await hub(big, "passed")).body).toMatchObject({ status: "passed_verified", held: expect.stringContaining("always voted here") });
      expect(told.some((t) => t.startsWith("Hypha passed this, and the village votes on it here"))).toBe(true);
      const { ref } = await taken();
      await setVariable(pool, "governance.default_method", "custom");
      const chainSays = (r: string) => landHyphaOutcome(outcomeDeps(), { proposalId: r, outcome: "passed", txHash: null, hyphaRef: null, space: "match", from: "chain" });
      expect((await chainSays(ref)).body).toMatchObject({ status: "passed_verified", held: expect.stringContaining("votes on its rules here") });
      expect(applied).toEqual([]);
    });

    it("keeps the brake and the limit on what may come from Hypha", async () => {
      autoApply = false;
      const braked = await taken();
      const p = chain.agree({ executed: true });
      await onHypha(braked.record.id, p);
      await engine.settle();
      expect(await statusOf(braked.ref)).toBe("passed_verified");
      expect((await recordOf(braked.record.id)).note).toContain("applying is switched off");
      autoApply = true;
      const role = await taken([{ key: "module:tools", from: "off", to: "members", kind: "module_lifecycle", moduleId: "tools" }]);
      await onHypha(role.record.id, chain.agree({ executed: true }));
      await engine.settle();
      expect([await statusOf(role.ref), applied]).toEqual(["passed_verified", []]);
    });

    it.each(["off", "preview"] as const)("holds a delivery that only a number somebody linked ties to the change, with the module at %s", async (at) => {
      await moduleAt(at);
      await setVariable(pool, "governance.default_method", "hypha");
      const linked = async (number: string) => {
        const ref = await proposal([SMALL], "to_hypha");
        await sql("UPDATE mechanics_proposals SET hypha_proposal_id = ? WHERE id = ?", [number, ref]);
        return ref;
      };
      const number = `50${n}`;
      const a = await linked(number);
      expect((await hub(a, "passed", { number, titled: "" })).body).toMatchObject({ status: "passed_verified", held: expect.stringContaining("somebody linked") });
      expect(told.some((t) => t.startsWith("Hypha passed a proposal whose number was linked to this"))).toBe(true);
      const b = await linked(`${number}1`);
      expect((await hub(b, "passed", { number: `${number}1`, titled: a })).body, "its words name another change").toMatchObject({ status: "passed_verified", held: expect.any(String) });
      const c = await linked(`${number}2`);
      expect((await hub(c, "passed", { number: "9", titled: c })).body, "and its number is another one").toMatchObject({ status: "passed_verified" });
      expect(applied).toEqual([]);
      const d = await linked(`${number}3`);
      expect((await hub(d, "passed", { number: `${number}3`, titled: d })).body, "both agree").toMatchObject({ status: "applied" });
      expect([await repo.numberIsTaken(pool, number, a), await repo.numberIsTaken(pool, number, b), await repo.numberIsTaken(pool, "77", b)]).toEqual([false, true, false]);
    });

    it("leaves the callback exactly as it was where no record was made", async () => {
      await moduleAt("off");
      const { ref } = await taken().catch(() => ({ ref: "" }) as never);
      expect(ref).not.toBe("");
      expect(await repo.recordFor(pool, "proposal", ref)).toBeNull();
      expect((await hub(ref, "passed")).body).toMatchObject({ status: "applied" });
      const unchecked = await proposal([SMALL], "to_hypha");
      expect((await landHyphaOutcome(outcomeDeps(), { proposalId: unchecked, outcome: "passed", txHash: null, hyphaRef: null, space: "unconfigured", from: "hub" })).body).toMatchObject({
        status: "passed_verified", held: expect.stringContaining("recorded no Hypha space"),
      });
    });
  });

  // ── The doors, and who is remembered ──────────────────────────────────────

  it("lets only a steward in, and forgets an erased steward's hand while the record stays", async () => {
    const v = await carried([BIG]);
    const p = chain.agree();
    for (const what of ["find", "bind", "match"]) expect((await post("cai", v.record!.id, what, { proposal: p.id })).status).toBe(403);
    expect((await call("cai", "GET", "/api/admin/hypha/decisions")).status).toBe(401);
    expect((await call("cai", "POST", "/api/admin/hypha/decisions/run", {})).status).toBe(403);
    expect(await call("ana", "POST", "/api/admin/hypha/decisions/run", {})).toMatchObject({ status: 200, body: { passed: 0 } });
    expect((await post("ana", "nobody", "bind", { proposal: p.id })).status).toBe(404);
    await onHypha(v.record!.id, p);
    await repo.forgetRecordHands(pool, "ana");
    expect(await recordOf(v.record!.id)).toMatchObject({ boundBy: null, matchedBy: "ben", state: "matched" });
  });
});
