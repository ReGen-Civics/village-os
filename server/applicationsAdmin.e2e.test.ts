/**
 * THE ADMIN SIDE OF APPLICATIONS, DRIVEN END TO END, against the built server (the lead, 30 Nov 2026: "a suite of whole
 * e2e tests of ... the admin side of application processing").
 *
 * Self-seeding and secret-free: it provisions a scratch schema (server/db/testDb.ts), points mail at a capture
 * (server/testkit/fakeResend.ts), boots dist/index.js, and makes a village with TEST applicants only ("Test Applicant
 * N", addresses @example.test). Every letter goes to the capture and is read back from it; nothing leaves the machine.
 *
 * WHO IS DRIVEN, by role:
 *   - a founder (a member who holds the steward seat, so the power to place people in roles);
 *   - a holder of the onboarding role who is not an admin (`org.onboarding_role`);
 *   - an admin who holds no seat;
 *   - a plain member;
 *   - a member who applies for a role themself;
 *   - an agent ACCOUNT with an admin title, which reads no application and acts on none
 *     (server/lib/applicantDoorGuard.ts, shared/capabilities.ts).
 *
 * WHAT IS HELD, in order (the file is order-dependent, like loop.e2e: run it whole, never with -t):
 *   1. the counts agree: the Gate's board total, the Sun Watchtower's applicants and "your move", and What needs you;
 *   2. who may read the Gate, and that a refusal is never a 200 with an empty list;
 *   3. votes and comments on the cards: they sort and send nothing, totals for the team only, one vote per person;
 *   4. one application walked from arrival to a yes by the onboarding role, every letter read back from the capture;
 *   5. a decline with its letter, and a member's own application adopted;
 *   6. the agent account refused on every write;
 *   7. Scarlet's applications read answers the person asking with the board's own numbers, and never an agent;
 *   8. the investors' keys: let in, listed, closed;
 *   9. retention and erasure: clearReviewOf and forgetMemberReview take the cards' votes and comments with them.
 *
 * No AI selects, ranks, scores or judges an applicant here: the votes are people's, cast by the suite as people.
 */
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { startFakeResend, type FakeResend } from "./testkit/fakeResend";
import { ONBOARDING_WORDS } from "../shared/applicantOnboarding";
import { votesForRole } from "../shared/gateCards";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) console.warn("[applicationsAdmin.e2e] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");

const DIST = path.resolve(process.cwd(), "dist/index.js");
// Its window is checked by scripts/check-e2e-ports.mjs, not claimed here.
const PORT = 20302 + (process.pid % 400);
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = "applications-admin-e2e-password-0123";
const PROVIDER_KEY = "re_test_applications_admin";
const PASSWORD = "TestPerson123!";
const DAY = 86_400_000;
const civil = (ms: number) => new Date(ms).toISOString().slice(0, 10);

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let fake: FakeResend | undefined;
let pool: mysql.Pool;
let dataDir = "";
const logs: string[] = [];

type Person = { token: string; id: string; email: string };
const P = {} as Record<"founder" | "host" | "admin" | "member" | "memberApplicant" | "agent", Person>;
const S = { gateRole: "", hostRole: "", goalId: "", outside: [] as Array<{ id: string; email: string }>, memberApp: "" };

async function call(method: string, route: string, body?: unknown, token = "", extra: Record<string, string> = {}): Promise<{ status: number; json: any; text: string }> {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on loopback, as every e2e suite does
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON stays visible through text */
  }
  return { status: res.status, json, text };
}
const ok = async (label: string, p: Promise<{ status: number; json: any; text: string }>, want = 200) => {
  const r = await p;
  expect(r.status, `${label}: ${r.text.slice(0, 400)}`).toBe(want);
  return r;
};
const mailTo = (email: string, subject?: RegExp) => fake!.emails().filter((e) => JSON.stringify(e.body.to ?? []).includes(email) && (!subject || subject.test(String(e.body.subject))));
const tokenIn = (text: string, pathPart: string, param = "token") => {
  const m = String(text).match(new RegExp(`https?://\\S+${pathPart}\\S*`));
  return m ? new URL(m[0]).searchParams.get(param) : null;
};
const app = (ref: string) => `/api/governance/applications/${ref}`;
const walk = async (ref: string, token = P.founder.token) => (await call("GET", `${app(ref)}/walkthrough`, undefined, token)).json?.walkthrough;

async function register(name: string, slug: string): Promise<Person> {
  const email = `${slug}-${PORT}@example.test`;
  const r = await ok(`register ${name}`, call("POST", "/api/auth/register", { name, email, password: PASSWORD, paths: ["resident"] }));
  return { token: String(r.json.token), id: String(r.json.user.id), email };
}

/** Admitted the way the pilot admits: the membership letter, accepted by the founder. */
async function admit(who: Person, name: string) {
  const letter = await call("GET", "/api/membership-letter");
  const signed = await ok(`letter ${name}`, call("POST", "/api/forms/submit", { type: "membership-508", data: { name, email: who.email, phone: "", paths: ["resident"], why: "Test.", monthlyContribution: "", acknowledgedGoodNeighbor: true, acknowledgedCommitments: true, signedAt: new Date().toISOString(), letterVersion: String(letter.json?.version ?? "") } }, who.token));
  await ok(`admit ${name}`, call("PUT", `/api/admin/submissions/${signed.json.id}/status`, { status: "accepted" }, P.founder.token));
}

/** The Gate's board total, read the way the board reads it (client/src/components/admin/gate/boardModel.ts). */
async function boardTotal(token: string): Promise<number> {
  const desk = await ok("desk", call("GET", "/api/admin/open-proposals", undefined, token));
  const TRACK = ["received", "review", "references", "final_interview", "agreement", "start"];
  const outside = (desk.json.proposals as any[]).filter((p) => TRACK.includes(p?.stage?.key)).length;
  const members = ((await ok("role applications", call("GET", "/api/governance/role-applications", undefined, token))).json.applications as any[]).filter((a) => ["awaiting-holder", "voting"].includes(a.status)).length;
  return outside + members;
}
const vitals = async (token: string) => (await ok("vitals", call("GET", "/api/admin/garden/vitals", undefined, token))).json.vitals;

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before the applications admin test.`);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-applications-admin-"));
  testDb = await provisionTestDb();
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
  fake = await startFakeResend({ apiKey: PROVIDER_KEY });
  await waitForPortFree(PORT);
  child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      SCHEDULER_ENABLED: "0",
      DATA_DIR: dataDir,
      DATABASE_URL: testDb.url,
      ADMIN_PASSWORD: ADMIN,
      AUTH_TOKEN_SECRET: "applications-admin-e2e-token-secret-0123456789", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      FRONTEND_URL: BASE,
      RESEND_API_BASE: fake.url,
      RESEND_API_KEY: PROVIDER_KEY,
      EMAIL_FROM: "Test Village <hello@village.example.test>",
      ANTHROPIC_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });
}, 300_000);

afterAll(async () => {
  child?.kill();
  await fake?.close();
  await pool?.end().catch(() => undefined);
  await testDb?.drop();
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe.skipIf(!DB_CONFIGURED)("the admin side of applications, driven as each kind of person", () => {
  it("seeds a village with TEST applications of every kind", async () => {
    const boot = await ok("bootstrap", call("POST", "/api/admin/bootstrap", { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Test Founder" }));
    const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
    const claimed = await ok("claim", call("POST", "/api/auth/set-password", { token: claim, password: PASSWORD }));
    P.founder = { token: String(claimed.json.token), id: String(claimed.json.user.id), email: `founder-${PORT}@example.test` };
    const F = P.founder.token;
    await admit(P.founder, "Test Founder");
    await ok("steward seat", call("POST", "/api/admin/roles/steward-circle/holders", { userId: P.founder.id, action: "add" }, F));
    await ok("governance", call("PUT", "/api/admin/modules/governance/lifecycle", { lifecycle: "public" }, F));
    const cfg = (await call("GET", "/api/admin/seasons", undefined, F)).json;
    const now = Date.now();
    await ok("seasons", call("PUT", "/api/admin/seasons", { ...cfg, seasons: [
      { id: "s-now", name: "Season of Seeds", startsOn: civil(now - 30 * DAY), endsOn: civil(now + 150 * DAY), goals: [{ id: "g-pages", text: "Pages that work", done: false }] },
      { id: "s-next", name: "Season Two", startsOn: civil(now + 151 * DAY), endsOn: civil(now + 240 * DAY), goals: [] },
    ] }, F));
    await ok("proposals open", call("PUT", "/api/admin/open-proposals/settings", { term: "moon", publicLink: true }, F));
    await ok("circle", call("POST", "/api/admin/circles", { id: "anchor", name: "Anchor Circle" }, F));
    const role = async (name: string, seats: number) => {
      const r = await ok(`role ${name}`, call("POST", "/api/admin/org/roles", { name, circleId: "anchor", seats }, F));
      await ok("role words", call("PUT", `/api/admin/org/roles/${r.json.id}`, { name, circleId: "anchor", seats, aim: `${name} keeps its part of the village well.`, accountabilities: ["One clear outcome", "A second clear outcome"] }, F));
      return String(r.json.id);
    };
    // A role that names no conversations: the final conversation is the first one, and the scorecard carries no criteria of its own.
    S.gateRole = await role("Gate Keeper", 20);
    S.hostRole = await role("Welcome Host", 3);
    await ok("garden", call("PUT", "/api/admin/variables/platform.admin_garden", { value: true }, F));
    await ok("onboarding role", call("PUT", "/api/admin/variables/org.onboarding_role", { value: S.hostRole }, F));

    P.host = await register("Test Onboarding Host", "test-host");
    await admit(P.host, "Test Onboarding Host");
    await ok("seat the host", call("POST", `/api/admin/org/roles/${S.hostRole}/holders`, { userId: P.host.id }, F));
    P.member = await register("Test Plain Member", "test-member");
    await admit(P.member, "Test Plain Member");
    P.memberApplicant = await register("Test Member Applicant", "test-member-applicant");
    await admit(P.memberApplicant, "Test Member Applicant");
    P.admin = await register("Test Admin", "test-admin");
    await admit(P.admin, "Test Admin");
    P.agent = await register("Test Agent", "test-agent");
    await pool.query("UPDATE users SET role = 'admin' WHERE id IN (?, ?)", [P.admin.id, P.agent.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await pool.query("UPDATE users SET is_agent = 1 WHERE id = ?", [P.agent.id]); // module-review-ok: no route makes an agent account; the same fixture agent.routes.e2e uses

    // Four people from outside, each from their own connection (the public form keeps five an hour per connection).
    const form = (await call("GET", "/api/open-proposals/form")).json;
    S.goalId = String(form.goals[0].id);
    for (let i = 1; i <= 4; i++) {
      const email = `test-applicant-${i}-${PORT}@example.test`;
      const from = { "X-Forwarded-For": `198.51.100.${i}` };
      const card = { roles: [{ roleId: S.gateRole, moves: [{ text: "One clear outcome", target: "daily" }], firstMoon: [{ quest: "Walk the gate", doneWhen: "walked" }] }], serves: [{ goalId: S.goalId, how: "By keeping pages." }], commitmentPct: 10, agreed: { loveLetter: true, nda: true }, terms: { choice: "accept", note: "" } };
      await ok(`apply ${i}`, call("POST", "/api/open-proposals", { name: `Test Applicant ${i}`, email, roles: [{ roleId: S.gateRole, note: "A TEST application." }], why: "A TEST application.", aim: "A TEST aim.", hp: "", card }, "", from));
      const confirm = mailTo(email, /^Confirm your proposal/).pop();
      expect(confirm, `the confirmation for applicant ${i}`).toBeTruthy();
      await ok(`confirm ${i}`, call("POST", "/api/open-proposals/confirm", { token: tokenIn(confirm!.body.text, "/propose-a-role/confirm") }, "", from));
      S.outside.push({ id: "", email });
    }
    const desk = await ok("desk", call("GET", "/api/admin/open-proposals", undefined, F));
    for (const o of S.outside) o.id = String((desk.json.proposals as any[]).find((p) => p.email === o.email)?.id ?? "");
    expect(S.outside.every((o) => o.id.startsWith("op-"))).toBe(true);

    // A member's own application, the resident and work-with-us forms, and an investor's interest.
    const sa = await ok("member application", call("POST", "/api/governance/role-applications", { seatIds: [S.gateRole], fitStatement: "A TEST member application.", deliverables: "TEST", seatSettings: { v: 1 } }, P.memberApplicant.token), 201);
    S.memberApp = String(sa.json.id);
    await ok("resident form", call("POST", "/api/forms/submit", { type: "resident", data: { name: "Test Resident 1", email: `test-resident-${PORT}@example.test`, why: "TEST" }, hp: "" }, "", { "X-Forwarded-For": "198.51.100.71" }));
    await ok("work with us", call("POST", "/api/forms/submit", { type: "work-with-us", data: { name: "Test Partner 1", email: `test-partner-${PORT}@example.test`, proposal: "TEST" }, hp: "" }, "", { "X-Forwarded-For": "198.51.100.72" }));
    await ok("investor interest", call("POST", "/api/investor/interest", { consent: "I agree.", website: "" }, P.member.token));
  });

  it("the counts agree: the board's total, the Watchtower's applicants and your move, and What needs you", async () => {
    for (const who of ["founder", "host"] as const) {
      const total = await boardTotal(P[who].token);
      expect(total, who).toBe(5);
      const v = await vitals(P[who].token);
      expect(v["gate.applicants"], who).toMatchObject({ state: "known", fact: { count: total } });
      const inbox = (await ok("inbox", call("GET", "/api/admin/review/inbox", undefined, P[who].token))).json;
      expect(v["gate.yourMove"], who).toMatchObject({ state: "known", fact: { waits: true, count: inbox.counts.applications } });
    }
    // An admin who holds no seat sees the same total; nothing waits on them.
    expect((await vitals(P.admin.token))["gate.applicants"]).toMatchObject({ state: "known", fact: { count: 5 } });
    expect((await vitals(P.admin.token))["gate.yourMove"]).toMatchObject({ state: "known", fact: { waits: false } });
    // What needs you lists the desk for them to read, and says none of it waits on them (QA #7): the words follow.
    const adminInbox = (await ok("admin inbox", call("GET", "/api/admin/review/inbox", undefined, P.admin.token))).json.counts;
    expect(adminInbox.applications).toBeGreaterThan(0);
    expect(adminInbox.applicationsYours).toBe(0);
    for (const who of ["founder", "host"] as const) {
      const c = (await call("GET", "/api/admin/review/inbox", undefined, P[who].token)).json.counts;
      expect(c.applicationsYours, who).toBe((await vitals(P[who].token))["gate.yourMove"].fact.count);
    }
    // A plain member and an agent account get no count of applicants at all.
    expect((await vitals(P.member.token))["gate.applicants"].state).toBe("refused");
    expect((await vitals(P.agent.token))["gate.applicants"].state).toBe("refused");
    expect((await vitals(P.agent.token))["gate.yourMove"].state).toBe("refused");
  });

  it("who may read the Gate: the team does; a member, the applicant and an agent account are refused, never served an empty list", async () => {
    const op = S.outside[0].id;
    const reads = ["/api/admin/open-proposals", "/api/admin/gate-cards", `${app(op)}/walkthrough`, `/api/admin/gate-cards/${op}/comments`];
    for (const r of reads) {
      for (const who of ["founder", "host"] as const) expect((await call("GET", r, undefined, P[who].token)).status, `${who} ${r}`).toBe(200);
      for (const who of ["member", "memberApplicant"] as const) {
        const x = await call("GET", r, undefined, P[who].token);
        expect(x.status, `${who} ${r}`).toBeGreaterThanOrEqual(400);
      }
      const agent = await call("GET", r, undefined, P.agent.token);
      expect(agent, `agent ${r}`).toMatchObject({ status: 403, json: { error: "agent_account" } });
    }
    for (const r of ["/api/governance/role-applications", "/api/governance/waiting-on-me", `/api/governance/open-proposals/${op}`]) {
      expect((await call("GET", r, undefined, P.agent.token)).json?.error, `agent ${r}`).toBe("agent_account");
    }
  });

  it("votes and comments sort and say; they move nobody, send nothing, and show totals to the team only", async () => {
    const [a, b] = S.outside;
    const before = fake!.emails().length;
    const stage = (await walk(b.id)).track.now;
    await ok("founder up", call("POST", `/api/admin/gate-cards/${b.id}/vote`, { vote: "up", role: S.gateRole }, P.founder.token));
    await ok("host up", call("POST", `/api/admin/gate-cards/${b.id}/vote`, { vote: "up", role: S.gateRole }, P.host.token));
    await ok("admin down", call("POST", `/api/admin/gate-cards/${a.id}/vote`, { vote: "down", role: S.gateRole }, P.admin.token));
    // One person, one vote: the host's second vote replaces the first.
    await ok("host changes", call("POST", `/api/admin/gate-cards/${b.id}/vote`, { vote: "down", role: S.gateRole }, P.host.token));
    await ok("host again", call("POST", `/api/admin/gate-cards/${b.id}/vote`, { vote: "up", role: S.gateRole }, P.host.token));
    const team = (await ok("cards", call("GET", "/api/admin/gate-cards", undefined, P.host.token))).json;
    expect(team.totals).toBe(true);
    // A vote is for one role application (0464): read the role's own votes.
    expect(votesForRole(team.cards[b.id], S.gateRole)).toMatchObject({ up: 2, down: 0, mine: "up" });
    expect(votesForRole(team.cards[b.id], S.gateRole)!.rank).toBeGreaterThan(votesForRole(team.cards[a.id], S.gateRole)!.rank);
    // The admin, not on the onboarding team, reads the order and their own vote, never the totals.
    const order = (await ok("cards as admin", call("GET", "/api/admin/gate-cards", undefined, P.admin.token))).json;
    expect(order.totals).toBe(false);
    expect(JSON.stringify(order.cards[b.id])).not.toMatch(/"(up|down)":/);
    expect(votesForRole(order.cards[a.id], S.gateRole)).toMatchObject({ mine: "down" });

    // Comments: added by the team, removed by their writer only.
    const mine = await ok("host comment", call("POST", `/api/admin/gate-cards/${b.id}/comments`, { body: "A TEST comment by the host." }, P.host.token));
    await ok("founder comment", call("POST", `/api/admin/gate-cards/${b.id}/comments`, { body: "A TEST comment by the founder." }, P.founder.token));
    const listed = (await ok("comments", call("GET", `/api/admin/gate-cards/${b.id}/comments`, undefined, P.host.token))).json.comments as any[];
    expect(listed.map((c) => c.mine)).toEqual([true, false]);
    const theirs = listed.find((c) => !c.mine);
    expect((await call("DELETE", `/api/admin/gate-cards/${b.id}/comments/${theirs.id}`, undefined, P.host.token)).status).toBe(404);
    await ok("remove own", call("DELETE", `/api/admin/gate-cards/${b.id}/comments/${mine.json.id}`, undefined, P.host.token));

    // Refused: a plain member, the agent account, and any write that came through the connector.
    expect((await call("POST", `/api/admin/gate-cards/${b.id}/vote`, { vote: "up", role: S.gateRole }, P.member.token)).status).toBeGreaterThanOrEqual(400);
    expect((await call("POST", `/api/admin/gate-cards/${b.id}/vote`, { vote: "up", role: S.gateRole }, P.agent.token)).json?.error).toBe("agent_account");
    expect((await call("POST", `/api/admin/gate-cards/${b.id}/comments`, { body: "x" }, P.agent.token)).json?.error).toBe("agent_account");
    expect((await call("POST", `/api/admin/gate-cards/${b.id}/vote`, { vote: "up", role: S.gateRole }, P.host.token, { "x-village-connector": "1" })).json?.error).toBe("person_only");

    // A vote moved nobody and sent nothing.
    expect((await walk(b.id)).track.now).toBe(stage);
    expect(fake!.emails().length).toBe(before);
  });

  it("one application, walked from arrival to a yes by the onboarding role, with every letter read back", async () => {
    const A = S.outside[0];
    const H = P.host.token;
    const letters = () => mailTo(A.email).map((e) => String(e.body.subject));

    const reply = await ok("first reply", call("POST", `${app(A.id)}/first-reply`, {}, H));
    expect(reply.json.letter).toEqual({ state: "sent" });
    expect(letters()).toContain("We've picked up your proposal");
    await ok("shortlist", call("POST", `${app(A.id)}/shortlist`, { answer: "yes" }, H));
    const asked = await ok("references asked", call("POST", `${app(A.id)}/references/ask`, {}, H));
    // "The letter went" only when it did (and here it did).
    expect(asked.json).toMatchObject({ message: ONBOARDING_WORDS.referencesAskedNow, letter: { state: "sent" } });
    const refsLetter = mailTo(A.email, /references/).pop()!;
    const statusToken = tokenIn(refsLetter.body.text, `/application-status/${A.id}`);
    expect(statusToken, "the status link rides on the references letter").toBeTruthy();

    // The applicant gives two references by their status link; the host claims each and follows it up.
    await ok("references given", call("POST", `/api/application-status/${A.id}/references?token=${encodeURIComponent(statusToken!)}`, { references: [
      { name: "Test Reference A", email: `test-ref-a-${PORT}@example.test`, how: "Worked together", signal: "+15555550101" },
      { name: "Test Reference B", email: `test-ref-b-${PORT}@example.test`, how: "Neighbour", signal: "+15555550102" },
    ] }));
    for (const r of (await walk(A.id, H)).references.list as any[]) {
      await ok("claim", call("POST", `${app(A.id)}/references/${r.id}/claim`, {}, H));
      await ok("follow up", call("POST", `${app(A.id)}/references/${r.id}/notes`, { notes: "TEST follow-up notes.", followedUp: true }, H));
    }

    // Ready for the final conversation, and no role is named for the final call: the Next act says why, before any press.
    const ready = await walk(A.id, H);
    expect(ready.track).toMatchObject({ now: "references", primary: "add_final" });
    expect(ready.track.next).toContain(ONBOARDING_WORDS.finalNoRole);
    expect(ready.you.mayAddFinal).toBe(false);
    await ok("final call role", call("PUT", "/api/admin/variables/org.final_call_role", { value: S.hostRole }, P.founder.token));
    expect((await walk(A.id, H)).track.next).not.toContain(ONBOARDING_WORDS.finalNoRole);

    // The final conversation is the first on the list, and its letter still goes.
    const final = await ok("final conversation", call("POST", `${app(A.id)}/final-conversation`, {}, H));
    expect(final.json.opened).toBe(true);
    expect(letters().some((s) => /final conversation/i.test(s)), letters().join(" | ")).toBe(true);

    // Booked, a private note written and one removed, then the scorecard, saved from exactly what the read serves.
    const card = (await ok("scorecards", call("GET", `${app(A.id)}/scorecards`, undefined, H))).json.scorecards;
    const iv = card.mayScore.interviewId;
    await ok("booked", call("POST", `${app(A.id)}/interviews/${iv}/booked`, { at: new Date(Date.now() + 2 * DAY).toISOString() }, H));
    const note = await ok("note", call("POST", `${app(A.id)}/interviews/${iv}/notes`, { body: "A TEST conversation note." }, H));
    const spare = await ok("second note", call("POST", `${app(A.id)}/interviews/${iv}/notes`, { body: "A TEST note to remove." }, H));
    await ok("remove own note", call("DELETE", `${app(A.id)}/conversation-notes/${spare.json.id}`, undefined, H));
    expect(note.json.id).toBeTruthy();
    expect(card.criteria.length, "a scorecard is never empty").toBeGreaterThan(0);
    const entries = (card.criteria as Array<{ id: string }>).map((c) => ({ criterionId: c.id, level: "strong", evidence: "TEST evidence." }));
    await ok("score", call("POST", `${app(A.id)}/interviews/${iv}/score`, { entries, gut: { answer: "yes", note: "" } }, H));
    expect((await walk(A.id, H)).track.now).toBe("agreement");
    expect(letters().some((s) => /with the circle/i.test(s))).toBe(true);

    // Yes: the letter goes with the invitation; the account the invitation makes is seated on the role, and is not a member.
    const yes = await ok("adopt", call("POST", `/api/governance/open-proposals/${A.id}/adopt`, {}, H));
    expect(yes.json).toMatchObject({ status: "adopted", letter: { state: "sent" }, invitation: { emailed: true } });
    const invite = mailTo(A.email, /said yes to your proposal/).pop()!;
    const made = await ok("register by invitation", call("POST", "/api/auth/register", { name: "Test Applicant 1", email: A.email, password: PASSWORD, paths: ["steward"], invite: tokenIn(invite.body.text, "/register", "invite") }));
    // Placed on the role from its start day (the first Monday once the next season begins), and not a member: the
    // Love Letter admits, adoption does not.
    const apps = (await ok("role applications", call("GET", "/api/governance/role-applications", undefined, P.founder.token))).json.applications as any[];
    const placed = apps.find((a) => String(a?.candidate?.id) === String(made.json.user.id));
    expect(placed, JSON.stringify(apps).slice(0, 300)).toMatchObject({ status: "adopted" });
    expect((await call("GET", "/api/profile", undefined, String(made.json.token))).json?.stageGranted ?? null).not.toBe("member");
    expect((await walk(A.id)).track).toMatchObject({ now: "start", primary: "welcome" });
  });

  it("a decline sends its kind no; a member's own application is adopted by the onboarding role", async () => {
    const B = S.outside[1];
    const no = await ok("decline", call("POST", `/api/governance/open-proposals/${B.id}/decline`, { note: "" }, P.host.token));
    expect(no.json).toMatchObject({ status: "declined", letter: { state: "sent" } });
    expect(mailTo(B.email).length).toBeGreaterThan(1);
    expect((await call("POST", `/api/governance/role-applications/${S.memberApp}/adopt`, {}, P.admin.token)).json?.error).toBe("not_a_holder");
    const adopted = await ok("member adopt", call("POST", `/api/governance/role-applications/${S.memberApp}/adopt`, {}, P.host.token));
    expect(adopted.json).toMatchObject({ status: "adopted", seated: 1 });
  });

  it("the agent account is refused on every write, whatever its admin title", async () => {
    const C = S.outside[2];
    const writes: Array<[string, string, unknown]> = [
      ["POST", `${app(C.id)}/first-reply`, {}],
      ["POST", `${app(C.id)}/shortlist`, { answer: "yes" }],
      ["POST", `/api/governance/open-proposals/${C.id}/adopt`, {}],
      ["POST", `/api/governance/open-proposals/${C.id}/decline`, {}],
      ["POST", `/api/admin/gate-cards/${C.id}/vote`, { vote: "up", role: S.gateRole }],
      ["POST", `/api/admin/gate-cards/${C.id}/comments`, { body: "x" }],
    ];
    for (const [m, r, body] of writes) expect((await call(m, r, body, P.agent.token)).json?.error, `${m} ${r}`).toBe("agent_account");
    const interest = (await call("GET", "/api/admin/submissions?type=investor-interest", undefined, P.founder.token)).json as any[];
    expect((await call("PUT", `/api/admin/submissions/${interest[0].id}/status`, { status: "declined" }, P.agent.token)).json?.error).toBe("agent_account");
    // Nothing moved.
    expect((await walk(C.id)).track.now).toBe("review");
  });

  it("Scarlet's applications read answers with the board's own numbers, for the person asking, and never for an agent", async () => {
    const { applicationsAs } = await import("./routes/adminHelper");
    const { closePool } = await import("./db/pool");
    const before = { url: process.env.DATABASE_URL, port: process.env.PORT };
    process.env.DATABASE_URL = testDb!.url;
    process.env.PORT = String(PORT);
    const ids = new Map(Object.values(P).map((p) => [p.token, p.id]));
    const whoIs = async (req: any) => {
      const id = ids.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
      return id ? { id } : null;
    };
    const ask = (token: string) => applicationsAs({ headers: { authorization: `Bearer ${token}` } } as any, "", whoIs);
    try {
      const desk = (await call("GET", "/api/admin/open-proposals", undefined, P.founder.token)).json.proposals as any[];
      const founder = await ask(P.founder.token);
      expect(founder, JSON.stringify(founder)).toMatchObject({ ok: true, outside: { total: desk.length } });
      expect(JSON.stringify(founder)).not.toMatch(/"(score|rank|vote|votes|up|down)"/);
      expect(await ask(P.agent.token)).toEqual({ ok: false, error: "An agent account reads no application.", code: "admin.agentAccountReadsNoApplication" });
    } finally {
      await closePool().catch(() => undefined);
      process.env.DATABASE_URL = before.url;
      process.env.PORT = before.port;
    }
    // With no model key the guide says it is off; it never answers in her place.
    expect(await call("POST", "/api/admin/helper/ask", { question: "How many applications wait?" }, P.founder.token)).toMatchObject({ status: 503, json: { error: "helper-off" } });
  });

  it("the investors' keys: accepting an account's interest lets them in; the key is listed and closed", async () => {
    await ok("investor gate on", call("PUT", "/api/admin/variables/investors.gate", { value: true }, P.founder.token));
    const interest = ((await call("GET", "/api/admin/submissions?type=investor-interest", undefined, P.founder.token)).json as any[]).find((s) => String(s.userId) === P.member.id);
    expect(interest, "the member's interest is on the desk").toBeTruthy();
    expect((await call("GET", "/api/investor/access", undefined, P.member.token)).json?.access).toBe(false);
    // New investor interest is counted for the Store and the Watchtower (the lead, 30 Nov 2026), never for an agent.
    expect((await vitals(P.founder.token))["store.investors"]).toMatchObject({ state: "known", fact: { waiting: 1 } });
    expect((await vitals(P.agent.token))["store.investors"].state).toBe("refused");
    const letIn = await ok("accept", call("PUT", `/api/admin/submissions/${interest.id}/status`, { status: "accepted" }, P.founder.token));
    expect(letIn.json.investor).toMatchObject({ letIn: true, holder: "account" });
    expect((await call("GET", "/api/investor/access", undefined, P.member.token)).json?.access).toBe(true);
    const keys = (await ok("keys", call("GET", "/api/admin/investor-access", undefined, P.founder.token))).json.keys as any[];
    expect(keys).toHaveLength(1);
    expect((await vitals(P.founder.token))["store.investors"]).toMatchObject({ state: "known", fact: { holders: 1, waiting: 0 } });
    // The agent account, admin title and all, reads no investor's answer or key and closes none.
    for (const r of ["/api/admin/submissions?type=investor-interest", "/api/admin/submissions?type=resident", "/api/admin/submissions?type=work-with-us", "/api/admin/investor-access"]) {
      expect((await call("GET", r, undefined, P.agent.token)).json?.error, `agent GET ${r}`).toBe("agent_account");
    }
    expect((await call("DELETE", `/api/admin/investor-access/${encodeURIComponent(keys[0].key)}`, undefined, P.agent.token)).json?.error).toBe("agent_account");
    expect((await call("GET", "/api/investor/access", undefined, P.member.token)).json?.access, "the agent's refused close changed nothing").toBe(true);
    await ok("close", call("DELETE", `/api/admin/investor-access/${encodeURIComponent(keys[0].key)}`, undefined, P.founder.token));
    expect((await call("GET", "/api/investor/access", undefined, P.member.token)).json?.access).toBe(false);
  });

  it("retention and erasure take a card's votes and comments with the review", async () => {
    const [, B, , D] = S.outside;
    await ok("vote on D", call("POST", `/api/admin/gate-cards/${D.id}/vote`, { vote: "up", role: S.gateRole }, P.admin.token));
    await ok("comment on D", call("POST", `/api/admin/gate-cards/${D.id}/comments`, { body: "A TEST comment by the admin." }, P.admin.token));
    const rows = async (ref: string) => {
      const [v] = await pool.query<any[]>("SELECT (SELECT COUNT(*) FROM gate_card_votes WHERE application_ref = ?) + (SELECT COUNT(*) FROM gate_card_role_votes WHERE application_ref = ?) AS n", [ref, ref]); // module-review-ok: fixture SQL against the S5 scratch schema
      const [c] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM gate_card_comments WHERE application_ref = ?", [ref]); // module-review-ok: fixture SQL against the S5 scratch schema
      return Number(v[0].n) + Number(c[0].n);
    };
    // The 90-day clearing of a decided application (run by the tidy job) takes B's votes and comments.
    expect(await rows(B.id)).toBeGreaterThan(0);
    const { clearReviewOf } = await import("./repos/applicationReview");
    await clearReviewOf(pool, [B.id], new Date());
    expect(await rows(B.id)).toBe(0);
    // A person who erases their account takes their own votes and comments, and nobody else's.
    const others = await rows(D.id);
    await ok("erase", call("POST", "/api/profile/delete-account", { password: PASSWORD }, P.admin.token));
    expect(await rows(D.id)).toBe(others - 2);
  });

  it("no letter went anywhere but the TEST addresses", () => {
    const to = fake!.emails().flatMap((e) => (Array.isArray(e.body.to) ? e.body.to : [e.body.to])).map((t: any) => String(typeof t === "string" ? t : t?.email ?? ""));
    expect(to.length).toBeGreaterThan(0);
    expect(to.filter((t) => !t.endsWith("@example.test"))).toEqual([]);
  });
});
