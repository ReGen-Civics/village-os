/**
 * ANYONE SEATED IN A ROLE READS THE GATE, driven end to end against the built server (the lead, 14 Dec 2026: "anyone in
 * a role can see the gate and upvote and downvote a card, see their applications and listen to voice notes, etc, and
 * leave comments. But nothing else for now."; server/lib/gateSeatReaders.ts).
 *
 * Self-seeding and secret-free, like applicationsAdmin.e2e: a scratch schema, mail at a capture, dist/index.js, TEST
 * people only (addresses @example.test). The village dial `gate.role_holders_read` is OFF on the platform; this suite
 * turns it on and off itself.
 *
 * WHO: a person seated in a role that is NOT the onboarding role and holds no moderating power (the seat reader); a
 * second seated person with a member application of their own; a plain member with no seat; the founder.
 *
 * WHAT IS HELD, in order (order-dependent: run it whole, never with -t):
 *   1. each read door the board uses refuses the seat reader with the dial OFF;
 *   2. each one answers them with the dial ON: the desk (read only, no email, no desk links), the cards' votes, a vote,
 *      the comments (writing, and removing only their own), the timeline, the decided cards, the desk's photo and
 *      voice, the application's page with its answers, files, photo and voice, a member's application, the garden,
 *      and the Questions and Joining form cards (read, a vote and a comment; no email, no move, no form page);
 *   3. with the dial ON, every act beyond that stays refused: a stage move, a letter, a decision, a form's move, the
 *      Investors tab, the export, the archive, the factual AI note, a vote on their own application,
 *      the same person through the connector, and a member with no seat.
 *
 * No AI selects, ranks, scores or judges an applicant here: the votes are people's, cast by the suite as people.
 */
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { startFakeResend, type FakeResend } from "./testkit/fakeResend";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) console.warn("[gateSeatReaders.e2e] TEST_DATABASE_URL not set - DB-backed tests SKIPPED. A skip is not a pass.");

const DIST = path.resolve(process.cwd(), "dist/index.js");
// Its window is checked by scripts/check-e2e-ports.mjs, not claimed here.
const PORT = 20702 + (process.pid % 40);
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = "gate-seat-readers-e2e-password-0123";
const PROVIDER_KEY = "re_test_gate_seat_readers";
const PASSWORD = "TestPerson123!";
const DAY = 86_400_000;
const civil = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DIAL = "gate.role_holders_read";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let fake: FakeResend | undefined;
let pool: mysql.Pool;
let dataDir = "";
const logs: string[] = [];

type Person = { token: string; id: string; email: string };
const P = {} as Record<"founder" | "seated" | "seatedApplicant" | "member", Person>;
const S = { gateRole: "", gardenRole: "", outside: [] as Array<{ id: string; email: string }>, memberApp: "", photo: "", voice: "", file: "", formId: "" };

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
    /* non-JSON (a photo, a recording) stays visible through text */
  }
  return { status: res.status, json, text };
}
const ok = async (label: string, p: Promise<{ status: number; json: any; text: string }>, want = 200) => {
  const r = await p;
  expect(r.status, `${label}: ${r.text.slice(0, 400)}`).toBe(want);
  return r;
};
const refused = async (label: string, p: Promise<{ status: number; json: any; text: string }>) => {
  const r = await p;
  expect(r.status, `${label} must be refused: ${r.text.slice(0, 300)}`).toBeGreaterThanOrEqual(400);
  return r;
};
const mailTo = (email: string, subject?: RegExp) => fake!.emails().filter((e) => JSON.stringify(e.body.to ?? []).includes(email) && (!subject || subject.test(String(e.body.subject))));
const tokenIn = (text: string, pathPart: string, param = "token") => {
  const m = String(text).match(new RegExp(`https?://\\S+${pathPart}\\S*`));
  return m ? new URL(m[0]).searchParams.get(param) : null;
};
const dial = (on: boolean) => ok(`dial ${on ? "on" : "off"}`, call("PUT", `/api/admin/variables/${DIAL}`, { value: on }, P.founder.token));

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

/** One kept file in a proposal's private folder, by its fingerprint, as the intake writes them. */
function keep(proposalId: string, id: string, kind: string, bytes: Buffer): { id: string; kind: string; size: number; sha256: string } {
  const dir = path.join(dataDir, "private-proposal-files", proposalId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.${kind}`), bytes);
  return { id, kind, size: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
}

/** Every read door the board and the application's page use, for the seat reader. Each returns the answer. */
const doors = () => {
  const op = S.outside[0].id;
  return {
    "the desk's list": () => call("GET", "/api/admin/open-proposals", undefined, P.seated.token),
    "the cards' votes": () => call("GET", "/api/admin/gate-cards", undefined, P.seated.token),
    "a card's comments": () => call("GET", `/api/admin/gate-cards/${op}/comments`, undefined, P.seated.token),
    "a card's timeline": () => call("GET", `/api/admin/gate-cards/${op}/timeline`, undefined, P.seated.token),
    "the decided cards": () => call("GET", "/api/admin/gate-cards/decided", undefined, P.seated.token),
    "the desk's photo": () => call("GET", `/api/admin/open-proposals/${op}/photo`, undefined, P.seated.token),
    "the desk's voice": () => call("GET", `/api/admin/open-proposals/${op}/voice/${S.voice}`, undefined, P.seated.token),
    "the page's file": () => call("GET", `/api/governance/open-proposals/${op}/files/${S.file}`, undefined, P.seated.token),
    "the page's photo": () => call("GET", `/api/governance/open-proposals/${op}/photo`, undefined, P.seated.token),
    "the page's voice": () => call("GET", `/api/governance/open-proposals/${op}/voice/${S.voice}`, undefined, P.seated.token),
  } as const;
};

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before the Gate seat readers test.`);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-gate-seat-readers-"));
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
      AUTH_TOKEN_SECRET: "gate-seat-readers-e2e-token-secret-0123456789", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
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

describe.skipIf(!DB_CONFIGURED)("anyone seated in a role reads the Gate, votes and comments, and nothing else", () => {
  it("seeds a village: a seat reader, a seated applicant, a plain member and TEST applications", async () => {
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
    // The seat readers' role sits in a circle of its own: a holder in the applied-for role's circle is asked to consent,
    // which already makes them a decider who reads the answers, and would hide what the seat rule itself opens.
    await ok("land circle", call("POST", "/api/admin/circles", { id: "land", name: "Land Circle" }, F));
    const role = async (name: string, seats: number, circleId = "anchor") => {
      const r = await ok(`role ${name}`, call("POST", "/api/admin/org/roles", { name, circleId, seats }, F));
      await ok("role words", call("PUT", `/api/admin/org/roles/${r.json.id}`, { name, circleId, seats, aim: `${name} keeps its part of the village well.`, accountabilities: ["One clear outcome", "A second clear outcome"] }, F));
      return String(r.json.id);
    };
    S.gateRole = await role("Gate Keeper", 20);
    // The seat readers' role: NOT the onboarding role, and it carries no moderating power.
    S.gardenRole = await role("Garden Keeper", 5, "land");
    await ok("garden", call("PUT", "/api/admin/variables/platform.admin_garden", { value: true }, F));
    await ok("factual note on, for its controls", call("PUT", "/api/admin/variables/gate.ai_note", { value: true }, F));

    P.seated = await register("Test Seat Reader", "test-seat-reader");
    await admit(P.seated, "Test Seat Reader");
    await ok("seat the reader", call("POST", `/api/admin/org/roles/${S.gardenRole}/holders`, { userId: P.seated.id }, F));
    P.seatedApplicant = await register("Test Seated Applicant", "test-seated-applicant");
    await admit(P.seatedApplicant, "Test Seated Applicant");
    await ok("seat the applicant", call("POST", `/api/admin/org/roles/${S.gardenRole}/holders`, { userId: P.seatedApplicant.id }, F));
    P.member = await register("Test Plain Member", "test-plain-member");
    await admit(P.member, "Test Plain Member");

    // Two people from outside, each from their own connection.
    const form = (await call("GET", "/api/open-proposals/form")).json;
    const goalId = String(form.goals[0].id);
    for (let i = 1; i <= 2; i++) {
      const email = `test-applicant-${i}-${PORT}@example.test`;
      const from = { "X-Forwarded-For": `198.51.100.${10 + i}` };
      const card = { roles: [{ roleId: S.gateRole, moves: [{ text: "One clear outcome", target: "daily" }], firstMoon: [{ quest: "Walk the gate", doneWhen: "walked" }] }], serves: [{ goalId, how: "By keeping pages." }], commitmentPct: 10, agreed: { loveLetter: true, nda: true }, terms: { choice: "accept", note: "" } };
      await ok(`apply ${i}`, call("POST", "/api/open-proposals", { name: `Test Applicant ${i}`, email, roles: [{ roleId: S.gateRole, note: "A TEST application." }], why: "A TEST application.", aim: "A TEST aim.", hp: "", card }, "", from));
      const confirm = mailTo(email, /^Confirm your proposal/).pop();
      expect(confirm, `the confirmation for applicant ${i}`).toBeTruthy();
      await ok(`confirm ${i}`, call("POST", "/api/open-proposals/confirm", { token: tokenIn(confirm!.body.text, "/propose-a-role/confirm") }, "", from));
      S.outside.push({ id: "", email });
    }
    const desk = await ok("desk", call("GET", "/api/admin/open-proposals", undefined, F));
    for (const o of S.outside) o.id = String((desk.json.proposals as any[]).find((p) => p.email === o.email)?.id ?? "");
    expect(S.outside.every((o) => o.id.startsWith("op-"))).toBe(true);

    // The first applicant's photo, a recording and a file, kept in the private folder by their fingerprints.
    const op = S.outside[0].id;
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), crypto.randomBytes(64)]);
    const photo = keep(op, "ph-0123456789abcdef", "webp", webp);
    const voice = keep(op, "pv-0123456789abcdef", "webm", Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), crypto.randomBytes(64)]));
    const file = keep(op, "pf-0123456789abcdef", "pdf", Buffer.from("%PDF-1.4 TEST\n%%EOF\n"));
    S.photo = photo.id;
    S.voice = voice.id;
    S.file = file.id;
    await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      "UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.photo', JSON_EXTRACT(?, '$'), '$.socials', JSON_EXTRACT(?, '$'), '$.voice', JSON_EXTRACT(?, '$'), '$.files', JSON_EXTRACT(?, '$')) WHERE id = ?",
      [JSON.stringify(photo), JSON.stringify(["https://social.example.test/applicant-1"]), JSON.stringify({ consent: true, notes: [{ ...voice, seconds: 5 }], transcript: "", clips: [] }), JSON.stringify([{ ...file, name: "cv.pdf" }]), op],
    );

    // A member's own application, by a seated member, and a form for the forms tabs.
    const sa = await ok("member application", call("POST", "/api/governance/role-applications", { seatIds: [S.gateRole], fitStatement: "A TEST member application.", deliverables: "TEST", seatSettings: { v: 1 } }, P.seatedApplicant.token), 201);
    S.memberApp = String(sa.json.id);
    const resident = await ok("resident form", call("POST", "/api/forms/submit", { type: "resident", data: { name: "Test Resident 1", email: `test-resident-${PORT}@example.test`, why: "TEST" }, hp: "" }, "", { "X-Forwarded-For": "198.51.100.71" }));
    S.formId = String(resident.json.id);
    // A comment of the founder's, which the seat reader may read and never remove.
    await ok("founder comment", call("POST", `/api/admin/gate-cards/${op}/comments`, { body: "TEST: a founder's note." }, F));
  });

  it("the dial ships OFF, and with it off every read door refuses a seat reader", async () => {
    // The platform's default: nothing in this suite has turned it on yet, so every refusal below is the default's.
    for (const [door, read] of Object.entries(doors())) await refused(`OFF: ${door}`, read());
    await refused("OFF: a vote", call("POST", `/api/admin/gate-cards/${S.outside[0].id}/vote`, { vote: "up", role: S.gateRole }, P.seated.token));
    await refused("OFF: a comment", call("POST", `/api/admin/gate-cards/${S.outside[0].id}/comments`, { body: "TEST" }, P.seated.token));
    // The application's page opens to any member; its answers do not.
    const page = await ok("OFF: the page", call("GET", `/api/governance/open-proposals/${S.outside[0].id}`, undefined, P.seated.token));
    expect(page.json.proposal.attached).toBeNull();
    expect(page.json.proposal.faces).toBeNull();
    const member = await ok("OFF: a member's application", call("GET", `/api/governance/role-applications/${S.memberApp}`, undefined, P.seated.token));
    expect(member.json.application.aboutYou).toBeNull();
    const garden = await ok("OFF: the garden", call("GET", "/api/me/garden", undefined, P.seated.token));
    expect(garden.json.places ?? []).not.toContain("gate");
  });

  it("with the dial ON, every read door answers the seat reader, read only", async () => {
    await dial(true);
    for (const [door, read] of Object.entries(doors())) await ok(`ON: ${door}`, read());
    const op = S.outside[0].id;
    // The desk: read only, no applicant's email, none of the desk's own links, the photo and voice as reviewers have them.
    const desk = (await ok("ON: desk", call("GET", "/api/admin/open-proposals", undefined, P.seated.token))).json;
    expect(desk.readsOnly).toBe(true);
    expect(desk.links).toEqual([]);
    expect(desk.aiNote).toBeUndefined();
    const row = (desk.proposals as any[]).find((p) => p.id === op);
    expect(row).toBeTruthy();
    expect(row).not.toHaveProperty("email");
    expect(row.photo).toBe(`/api/admin/open-proposals/${op}/photo`);
    expect(row.socials).toEqual(["https://social.example.test/applicant-1"]);
    expect(row.voice?.notes?.[0]?.id).toBe(S.voice);
    // CONTROL: the founder still reads the email and the links.
    const full = (await ok("founder desk", call("GET", "/api/admin/open-proposals", undefined, P.founder.token))).json;
    expect(full.readsOnly).toBeUndefined();
    expect((full.proposals as any[]).find((p) => p.id === op)?.email).toBe(S.outside[0].email);
    // A vote, for one role; the comments, writing and removing their own and never another's.
    await ok("ON: a vote", call("POST", `/api/admin/gate-cards/${op}/vote`, { vote: "up", role: S.gateRole }, P.seated.token));
    const mine = await ok("ON: a comment", call("POST", `/api/admin/gate-cards/${op}/comments`, { body: "TEST: a seat reader's note." }, P.seated.token));
    const thread = (await ok("ON: the thread", call("GET", `/api/admin/gate-cards/${op}/comments`, undefined, P.seated.token))).json.comments as any[];
    expect(thread.map((c) => c.body)).toEqual(expect.arrayContaining(["TEST: a founder's note.", "TEST: a seat reader's note."]));
    const theirs = thread.find((c) => c.body === "TEST: a founder's note.");
    expect(theirs.mine).toBe(false);
    expect((await call("DELETE", `/api/admin/gate-cards/${op}/comments/${theirs.id}`, undefined, P.seated.token)).status).toBe(404);
    const own = thread.find((c) => c.body === "TEST: a seat reader's note.");
    expect(own?.mine ?? mine.json).toBeTruthy();
    await ok("ON: removing their own", call("DELETE", `/api/admin/gate-cards/${op}/comments/${own.id}`, undefined, P.seated.token));
    // The application's page with its answers, and a member's application with theirs.
    const page = (await ok("ON: the page", call("GET", `/api/governance/open-proposals/${op}`, undefined, P.seated.token))).json.proposal;
    expect(page.attached?.files?.[0]?.id).toBe(S.file);
    expect(page.faces?.photo).toBeTruthy();
    expect(page.you?.readsTeamNotes).toBe(true);
    const member = (await ok("ON: a member's application", call("GET", `/api/governance/role-applications/${S.memberApp}`, undefined, P.seated.token))).json.application;
    expect(member.aboutYou).not.toBeNull();
    // The decided cards: read, and nothing to remove.
    expect((await ok("ON: decided", call("GET", "/api/admin/gate-cards/decided", undefined, P.seated.token))).json.mayRemove).toBe(false);
    // The garden opens the Gate to them.
    expect((await ok("ON: the garden", call("GET", "/api/me/garden", undefined, P.seated.token))).json.places).toContain("gate");
  });

  it("with the dial ON, every act beyond reading, voting and commenting stays refused", async () => {
    const op = S.outside[0].id;
    const T = P.seated.token;
    await refused("a stage move (shortlist)", call("POST", `/api/governance/applications/${op}/shortlist`, { answer: "yes" }, T));
    await refused("a letter", call("POST", `/api/governance/applications/${op}/write`, { subject: "TEST", body: "TEST", nonce: "n-0123456789abcdef" }, T));
    await refused("a decision (accept)", call("POST", `/api/governance/open-proposals/${op}/adopt`, {}, T));
    await refused("a form's move", call("PUT", `/api/admin/submissions/${S.formId}/status`, { status: "reviewed" }, T));
    await refused("the export", call("GET", "/api/admin/applicants-export", undefined, T));
    await refused("the walkthrough and its scorecards", call("GET", `/api/governance/applications/${op}/walkthrough`, undefined, T));
    expect((await call("POST", "/api/admin/gate-cards/archive", { refs: [op], archived: true }, T)).status).toBe(403);
    // The factual note keeps the reviewers' own rule: refused (the moderating power's own answer), the setting on or not.
    await refused("the factual AI note", call("GET", `/api/admin/open-proposals/${op}/ai-note?role=${S.gateRole}`, undefined, T));
    // The Questions and Joining cards: read, voted on and commented on (the lead, 15 Dec 2026, answer 110). Never the
    // Investors tab, no move offered and no form's own page.
    const inbound = (await ok("inbound", call("GET", "/api/admin/gate-cards/inbound", undefined, T))).json;
    expect(Object.keys(inbound.tabs).sort()).toEqual(["joining", "questions"]);
    expect((inbound.tabs.joining as any[]).map((c) => c.id)).toContain(S.formId);
    expect(JSON.stringify(inbound.tabs)).not.toContain(`test-resident-${PORT}@example.test`);
    expect(inbound.mayMove).toBe(false);
    expect(inbound.mayOpen).toBe(false);
    await ok("a vote on a form's card", call("POST", `/api/admin/gate-cards/sub-${S.formId}/vote`, { vote: "up" }, T));
    await ok("a comment on a form's card", call("POST", `/api/admin/gate-cards/sub-${S.formId}/comments`, { body: "TEST: a seat reader on a form." }, T));
    expect(Object.keys((await ok("the board", call("GET", "/api/admin/gate-cards", undefined, T))).json.cards)).toContain(`sub-${S.formId}`);
    // Their own application: no vote and no comment.
    expect(S.memberApp.startsWith("sa-")).toBe(true);
    expect((await call("POST", `/api/admin/gate-cards/${S.memberApp}/vote`, { vote: "up", role: S.gateRole }, P.seatedApplicant.token)).status).toBe(403);
    expect((await call("POST", `/api/admin/gate-cards/${S.memberApp}/comments`, { body: "TEST" }, P.seatedApplicant.token)).status).toBe(403);
    // The same application by the other spelling of its reference: still their own.
    expect((await call("POST", `/api/admin/gate-cards/sa-${S.memberApp}/vote`, { vote: "up", role: S.gateRole }, P.seatedApplicant.token)).status).toBe(403);
    // CONTROL: the seat reader, not its applicant, votes on it.
    await ok("a vote on another member's application", call("POST", `/api/admin/gate-cards/${S.memberApp}/vote`, { vote: "up", role: S.gateRole }, T));
    // The same person through the connector: people only.
    await refused("the desk through the connector", call("GET", "/api/admin/open-proposals", undefined, T, { "x-village-connector": "1" }));
    // A member with no seat: nothing.
    await refused("a member with no seat", call("GET", "/api/admin/open-proposals", undefined, P.member.token));
    await refused("a member with no seat, the cards", call("GET", "/api/admin/gate-cards", undefined, P.member.token));
  });

  it("turned OFF again, the doors close again", async () => {
    await dial(false);
    for (const [door, read] of Object.entries(doors())) await refused(`OFF again: ${door}`, read());
  });

  it("no letter went anywhere but the TEST addresses", () => {
    for (const e of fake!.emails()) expect(JSON.stringify(e.body.to ?? [])).toMatch(/@example\.test/);
  });
});
