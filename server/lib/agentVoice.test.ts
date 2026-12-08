/**
 * AN AGENT ACCOUNT HAS NO VOICE: on no ballot's roll, never giving or holding a delegation, and never counted through
 * one (the coordinator's round 2 on train 150, B1: an agent delegating to a member had its weight counted, "Eli: yes
 * (following Mara)", and agents sat on every roll but the launch's, so they counted toward quorum).
 *
 * Against the S5 scratch schema. The legacy cases write the rows a village could already hold (a roll frozen with an
 * agent on it, a delegation given before giving one was refused) by fixture SQL, and prove the derivation ignores
 * them. No TEST_DATABASE_URL: the cases skip loudly.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mysql from "mysql2/promise";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "../db/testDb";
import { castVote, openBallot, talliesFor, voteOf, type OpenBallotInput } from "./ballots";
import { AGENT_DELEGATION, applyDelegatedVotes, setDelegation } from "./delegation";
import { closeAndOpenQuorumRerun } from "../repos/ballotReruns";

const configured = testDbConfigured();
if (!configured) console.warn("[agentVoice] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");

let db: TestDb | undefined;
let pool: mysql.Pool;
let n = 0;

const MARA = "av-mara";
const RUTH = "av-ruth";
const ELI = "av-eli"; // an agent account

const person = async (id: string, name: string, agent: boolean) => {
  await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "INSERT INTO users (id, name, email, password_hash, paths, is_agent) VALUES (?, ?, ?, 'x', '[]', ?)",
    [id, name, `${id}@example.test`, agent ? 1 : null],
  );
};

const open = async (electorate: string[], over: Partial<OpenBallotInput> = {}) => {
  const result = await openBallot(pool, {
    subjectType: "mechanics",
    subjectRef: `agent-voice-${++n}`,
    title: `Ballot ${n}`,
    docMarkdown: "# The document as checked",
    method: "custom",
    weightMode: "equal",
    unityPct: 80,
    quorumPct: 20,
    durationDays: 7,
    openedBy: MARA,
    electorate: electorate.map((userId) => ({ userId, weight: 1 })),
    ...over,
  });
  if (!result.ok) throw new Error(`ballot refused to open: ${result.error}`);
  return result.ballot;
};

const rollOf = async (ballotId: string): Promise<string[]> => {
  const [rows] = await pool.query<any[]>("SELECT user_id FROM ballot_electorate WHERE ballot_id = ?", [ballotId]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  return rows.map((r) => String(r.user_id)).sort();
};

/** A carrying delegation written the way one stood before giving one to or from an agent was refused. */
const legacyDelegation = async (from: string, to: string) => {
  await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "INSERT INTO delegations (delegator_id, delegate_id, created_at, revoked_at, accepted_at) VALUES (?, ?, NOW(), NULL, NOW()) " +
      "ON DUPLICATE KEY UPDATE delegate_id = VALUES(delegate_id), revoked_at = NULL, accepted_at = NOW()",
    [from, to],
  );
};

const clearDelegations = async () => {
  await pool.query("DELETE FROM delegations WHERE delegator_id LIKE 'av-%'"); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
};

describe.skipIf(!configured)("an agent account has no voice (MySQL)", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the S5 scratch-schema harness pool
    await person(MARA, "Mara Fenn", false);
    await person(RUTH, "Ruth Ashby", false);
    await person(ELI, "Eli Varden", true);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("is on no ballot's roll, whoever built the roll: the frozen roll and its count leave it out", async () => {
    const ballot = await open([MARA, RUTH, ELI]);
    expect(await rollOf(ballot.id)).toEqual([MARA, RUTH].sort());
    const [rows] = await pool.query<any[]>("SELECT electorate_count, total_weight FROM ballots WHERE id = ?", [ballot.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect(Number(rows[0].electorate_count)).toBe(2);
    expect(Number(rows[0].total_weight)).toBe(2);
  });

  it("and a roll of agents alone opens nothing", async () => {
    await expect(open([ELI])).rejects.toThrow(/Nobody is eligible to vote/);
  });

  it("never hands its voice to anybody, and never holds anybody's", async () => {
    await clearDelegations();
    const gives = await setDelegation(pool, ELI, MARA);
    expect(gives).toEqual({ ok: false, error: AGENT_DELEGATION, code: "delegation.agentAccountDoesNotVote" });
    const holds = await setDelegation(pool, RUTH, ELI);
    expect(holds).toEqual({ ok: false, error: AGENT_DELEGATION, code: "delegation.agentAccountDoesNotVote" });
    const [rows] = await pool.query<any[]>("SELECT delegator_id FROM delegations WHERE delegator_id IN (?, ?)", [ELI, RUTH]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect(rows).toEqual([]);
    // A person may still hand their voice to a person.
    expect((await setDelegation(pool, RUTH, MARA)).ok).toBe(true);
  });

  it("A DELEGATION IT GAVE BEFORE THE REFUSAL COUNTS NOTHING, on a roll frozen with it on (the review's 'Eli: yes (following Mara)')", async () => {
    await clearDelegations();
    const ballot = await open([MARA, RUTH]);
    // The roll as one frozen before agents left the rolls: Eli on it, following Mara.
    await pool.query("INSERT INTO ballot_electorate (ballot_id, user_id, weight) VALUES (?, ?, 1)", [ballot.id, ELI]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await legacyDelegation(ELI, MARA);
    expect((await castVote(pool, ballot.id, MARA, "yes", "")).ok).toBe(true);
    await applyDelegatedVotes(pool, ballot.id);
    expect(await voteOf(pool, ballot.id, ELI)).toBeNull();
    expect((await talliesFor(pool, ballot.id)).yesW).toBe(1);
  });

  it("A DELEGATION A PERSON GAVE IT BEFORE THE REFUSAL DECIDES NOTHING: the person's row is never derived through it", async () => {
    await clearDelegations();
    const ballot = await open([MARA, RUTH]);
    // Ruth follows Eli, and Eli's own vote stands from before agents left the rolls.
    await pool.query("INSERT INTO ballot_electorate (ballot_id, user_id, weight) VALUES (?, ?, 1)", [ballot.id, ELI]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await pool.query("INSERT INTO ballot_votes (ballot_id, user_id, choice, reason, followed_user_id) VALUES (?, ?, 'yes', NULL, NULL)", [ballot.id, ELI]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await legacyDelegation(RUTH, ELI);
    await applyDelegatedVotes(pool, ballot.id);
    expect(await voteOf(pool, ballot.id, RUTH)).toBeNull();
  });

  it("nor through a chain that passes through it: Ruth follows Eli, who follows Mara", async () => {
    await clearDelegations();
    const ballot = await open([MARA, RUTH]);
    await legacyDelegation(RUTH, ELI);
    await legacyDelegation(ELI, MARA);
    expect((await castVote(pool, ballot.id, MARA, "yes", "")).ok).toBe(true);
    await applyDelegatedVotes(pool, ballot.id);
    expect(await voteOf(pool, ballot.id, RUTH)).toBeNull();
    expect((await talliesFor(pool, ballot.id)).yesW).toBe(1);
  });

  it("A RERUN OF A BALLOT FROZEN WITH AN AGENT ON ITS ROLL LEAVES IT OFF, and counts its own totals from the roll it carried", async () => {
    const first = await open([MARA, RUTH]);
    await pool.query("INSERT INTO ballot_electorate (ballot_id, user_id, weight) VALUES (?, ?, 1)", [first.id, ELI]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await pool.query("UPDATE ballots SET total_weight = 3, electorate_count = 3 WHERE id = ?", [first.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    const rerunId = `bal-rerun-${++n}`;
    const done = await closeAndOpenQuorumRerun(pool, {
      firstId: first.id, rerunId, openKey: `mechanics:agent-voice-rerun-${n}`, outcomeNote: "asked again", closedBy: MARA,
      rerunQuorumPct: 10, opensAt: new Date(), closesAt: new Date(Date.now() + 7 * 86_400_000),
    });
    expect(done).toBe(true);
    expect(await rollOf(rerunId)).toEqual([MARA, RUTH].sort());
    const [rows] = await pool.query<any[]>("SELECT electorate_count, total_weight FROM ballots WHERE id = ?", [rerunId]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect({ count: Number(rows[0].electorate_count), weight: Number(rows[0].total_weight) }).toEqual({ count: 2, weight: 2 });
  });

  it("a control: the same chain between people carries, so the cases above fail for the agent and nothing else", async () => {
    await clearDelegations();
    const ballot = await open([MARA, RUTH]);
    await legacyDelegation(RUTH, MARA);
    expect((await castVote(pool, ballot.id, MARA, "yes", "")).ok).toBe(true);
    await applyDelegatedVotes(pool, ballot.id);
    expect(await voteOf(pool, ballot.id, RUTH)).toMatchObject({ choice: "yes", followedUserId: MARA });
  });
});
