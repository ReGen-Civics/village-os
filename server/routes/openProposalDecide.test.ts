/**
 * OPEN ROLE PROPOSALS, THE DECISION (part B), over real HTTP and the S5
 * scratch schema, with the mail door handed in as a fake that records what
 * would go out. Nothing here reaches a provider.
 *
 * What is pinned:
 *
 *   - NOTHING UNCONFIRMED REACHES A PERSON (coordinator, 2026-10-31): a sent
 *     proposal asks nobody and rings nobody; its page answers 404.
 *   - CONFIRMING ASKS THE CIRCLE: every live holder of a role in the proposed
 *     roles' circles, once each, the proposer's own account excluded, with 2
 *     business days; the holders of the power that seats people hear it waits
 *     on them; every notice on a stable key.
 *   - THE PAGE: members only; the proposer by first name and never their
 *     address; an asked holder consents or objects, with a reason, once.
 *   - WHO DECIDES (Rye, 2026-10-31): a live holder of `org.seat`, never on
 *     their own proposal; after a handover nobody decides at the door, and the
 *     page says so.
 *   - ADOPTION: an address with no account gets a one-use invitation named
 *     after the proposal, by essential email, and the decider gets the link
 *     back only when the email did not go (audit, 15 Nov 2026); an address
 *     whose account never proved it counts as no account, and the invited
 *     person takes that account over at sign-up; an address with an account is raised to
 *     the Member stage and given the roles for the target season, which the
 *     season turn seats on its first day; the sign-up an invitation makes is
 *     too, through the door both sign-up routes share.
 *   - A CONFIRM LINK REPLAYED AFTER ADOPTION (coordinator, 2026-10-31): it
 *     leads to the proposal's own page (23 Dec 2026), and nothing moves.
 *   - DECLINING sets decided_at, so the tidy job finds it, and sends a kind no.
 *   - The task board: an asked holder's consent row, a decider's adopt row.
 */
import { spawnSync } from "node:child_process";
import { voiceNoteKind } from "../../shared/voiceNotes";
import { TINY_WEBM_OPUS } from "../lib/voiceRecordingFixtures";
import { checkConsentVersion } from "../../shared/proposalAbout";
import { moonTermFor } from "../../shared/openProposalTerm";
import { activeClock } from "../lib/gratitude-cycles";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { vi, afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pinEarlyInMoon } from "../testkit/earlyInMoon";
import { loadVariables } from "../lib/variables";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { consentClosesAt, CONSENT_WORDS } from "../../shared/roleProposalConsent";
import { DECIDE_WORDS, fullProposalLinkPath, openInviteId, roleStartsOn } from "../../shared/openProposalDecide";
import { civilDateKey } from "../../shared/lunar";
import { wordsIn } from "../../shared/applicantWords";
import { userParty } from "../../shared/alignments";
import { whoMayPutHandToVillage } from "../../shared/powerHands";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { recordAlignment } from "../lib/alignmentSubjects";
import { heldTermsFor } from "../lib/heldTerms";
import { makeInviteDoor } from "../lib/inviteDoor";
import { openProposalsWaitingOn } from "../lib/openProposalDecide";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { runSeasonTurn } from "../lib/seasonTurn";
import { anonymiseOpenProposal, readOpenProposal } from "../repos/openProposals";
import { loadModuleSettings } from "../lib/modules";
import { adoptApplication } from "../lib/seatApplicationCloser";
import { prepareApplication, writeApplicationOn } from "../lib/seatApplicationWrite";
import { inApplicationTransaction } from "../repos/seatApplications";
import { renewalQuestion } from "../../shared/renewalPay";
import { OPEN_WORDS } from "../../shared/openProposals";
import { usersRepo } from "../repos/users";
import { badgeGate, giveBadge } from "../testkit/badgeGate";
import { register, tidyOpenProposals } from "./openProposals";
import { register as registerSignUp } from "./register";
import { foundingSetupFrom, FOUNDING_KEYS } from "../../shared/foundingApplication";
import { TOURS_RESUMED_KEY } from "../../shared/toursPaused";

const configured = testDbConfigured();
if (!configured) console.warn("[openProposalDecide] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
// Before 2038: a term is a TIMESTAMP, and a season ending later cannot be held (shared/seatTerms.ts RECORD_LIMIT).
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01", endsOn: "2037-03-20" };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2037-01-01" };
const FOUNDER = { id: "u-founder", name: "Fern Oak", email: "founder@example.test" };
const ANA = { id: "u-ana", name: "Ana Reed", email: "ana@example.test" };
const BEN = { id: "u-ben", name: "Ben Moss", email: "ben@example.test" };
const MO = { id: "u-mo", name: "Mo Hill", email: "mo@example.test" };
const HAS = { id: "u-has", name: "Rowan Field", email: "rowan-has@example.test" };
const HIGH = { id: "u-high", name: "Hal Pine", email: "hal@example.test" };
/** An account whose exit was resolved and who was never admitted again: a former member. */
const LEFT = { id: "u-left", name: "Lee Gone", email: "left@example.test" };
/** An account whose address sends an application while our email is down: kept, the address not confirmed. */
const KEPT = { id: "u-kept", name: "Kit Wren", email: "kit-kept@example.test" };
/** An account that proposes for two roles at once, each with its own commitment (the lead, 17 Nov 2026). */
const TWO = { id: "u-two", name: "Tam Birch", email: "tam-two@example.test" };
/** An account whose second role's commitment the deciders counter (the lead, 18 Nov 2026). */
const CTR = { id: "u-ctr", name: "Cy Thorn", email: "cy-ctr@example.test" };

/** The image ships ffmpeg (Dockerfile); a machine without one skips the copy case, said out loud. */
const HAS_FFMPEG = spawnSync("ffmpeg", ["-hide_banner", "-version"], { stdio: "ignore" }).status === 0;
if (!HAS_FFMPEG) console.warn("[openProposalDecide] no ffmpeg here: the MP4 copy case is SKIPPED. A skip is not a pass.");

describe.skipIf(!configured)("open role proposals, the decision, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  let well = "";
  let founderRole = "";
  /** The private folder a proposal's files are kept in (Rye, 10 Nov 2026). */
  let fileDir = "";

  const state = {
    viewer: null as string | null,
    guests: [] as string[],
    powerHolders: [FOUNDER.id] as string[],
    sent: [] as OutgoingEmail[],
    answer: { status: "sent", messageId: "m-1" } as PostResult,
    notices: [] as Array<{ userId: string; type: string; title: string; body?: string | null; link?: string | null; dedupeKey: string }>,
    adminNotices: [] as Array<{ type: string; title: string; key: string }>,
    stageEvents: [] as Array<{ userId: string; from: string; to: string; reason: string }>,
    writtenLog: [] as string[],
  };

  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  const calendar = () => ({ seasons: [NOW_SEASON, NEXT], currentSeasonId: "s-now", timezone: "UTC" });

  beforeAll(async () => {
    // Early in a moon, on any real date: a moon proposal sent in a moon's last week is for the next one (server/testkit/earlyInMoon.ts).
    pinEarlyInMoon();
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    fileDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "proposal-decide-files-"));
    const users = usersRepo(pool);
    for (const p of [FOUNDER, ANA, BEN, MO, HAS, HIGH, KEPT, TWO, CTR]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    await users.update(HIGH.id, (u: any) => {
      u.stageGranted = "co-creator";
    });
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-land', 'Land Circle', '[]', 0), ('c-core', 'Core Circle', '[]', 0)");
    // Room for everybody this file adopts: a role with every place filled refuses an adoption (audit B3),
    // which proposalCounterOffer.test.ts and the role journey e2e hold. These tests are about everything else.
    // Forty places and a 1000% commitment target: a role with plenty of room, so no test here meets the role limit (the lead, 20 Nov 2026).
    gate = await createOrgRole(pool, { id: "opd-role-gate", name: "Gate Keeper", seats: 40, commitmentTarget: 1000, circleId: "c-land", aim: "Open the gate at dawn." });
    well = await createOrgRole(pool, { id: "opd-role-well", name: "Well Keeper", seats: 40, commitmentTarget: 1000, circleId: "c-land", aim: "Keep the well clean." });
    const orchard = await createOrgRole(pool, { id: "opd-role-orchard", name: "Orchard Keeper", seats: 1, circleId: "c-land", aim: "Tend the trees." });
    const compost = await createOrgRole(pool, { id: "opd-role-compost", name: "Compost Keeper", seats: 2, circleId: "c-land", aim: "Turn the heap." });
    founderRole = await createOrgRole(pool, { id: "opd-role-founder", name: "Founder", seats: 1, circleId: "c-core", aim: "Hold the village." });
    const until = new Date("2036-12-01T00:00:00Z");
    await seatHolder(pool, orchard, { userId: ANA.id, seasonId: "s-now", termEndsAt: until });
    await seatHolder(pool, compost, { userId: BEN.id, seasonId: "s-now", termEndsAt: until });
    // The proposer's own account holds a role in the circle too: it is never asked about its own proposal.
    await seatHolder(pool, compost, { userId: HAS.id, seasonId: "s-now", termEndsAt: until });
    await seatHolder(pool, founderRole, { userId: FOUNDER.id, seasonId: "s-now", termEndsAt: until });

    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any, cap: string, refusal?: { status: number; body: unknown }) => {
        const ok = !!state.viewer && (cap === "terms.read" ? !state.guests.includes(state.viewer) : state.viewer === FOUNDER.id);
        if (ok) return true;
        if (refusal) res.status(refusal.status).json(refusal.body);
        else res.status(state.viewer ? 403 : 401).json({ error: state.viewer ? "forbidden" : "auth_required" });
        return false;
      },
      authedUser: async () => (state.viewer ? await usersRepo(pool).byId(state.viewer) : null),
      commsPostOffice: { getPool: () => pool },
      deploymentOrigin: () => ORIGIN,
      projectName: () => "Test Village",
      escapeHtml,
      seasonState: () => ({ current: NOW_SEASON, seasons: [NOW_SEASON, NEXT], timezone: "UTC" }),
      // The ways to get to know the village it lists (Phase A), so a tick for one is kept.
      // Land tours and shared meals running (shared/toursPaused.ts), so both ways are listed.
      founding: () => foundingSetupFrom((key) => (key === FOUNDING_KEYS.knowUs ? "Visit the land\nShare a meal" : key === TOURS_RESUMED_KEY ? "true" : "")),
      postEmail: async (email: OutgoingEmail) => {
        state.sent.push(email);
        return state.answer;
      },
      governanceLifecycle: () => "public",
      notify: async (n: any) => {
        state.notices.push(n);
        return { fresh: true };
      },
      notifyAdmins: async (type: string, title: string, key: string) => {
        state.adminNotices.push({ type, title, key });
      },
      members: usersRepo(pool),
      firstName: (name: string) => String(name ?? "").trim().split(/\s+/)[0] ?? "",
      liveHoldersOf: async () => state.powerHolders,
      rolesCarrying: () => [{ id: founderRole, name: "Founder" }],
      loadRoleHolders: () => [{ roleId: founderRole, userId: FOUNDER.id }],
      seatCalendar: calendar,
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      stageOf: async (u: any) => (u.stageGranted ? String(u.stageGranted) : "guest"),
      recordStageEvent: async (u: any, from: string, to: string, reason: string) => {
        state.stageEvents.push({ userId: String(u.id), from, to, reason });
      },
      sessionsOn: () => false,
      // The one gate as server/index.ts feeds it, for the "Welcome guide / interviewer" badge (server/testkit/badgeGate.ts).
      mayAct: badgeGate(() => pool, () => state.viewer),
      proposalFileDir: fileDir,
      // "Write down the words" on a kept recording: a stand-in service, no limit hit, the log kept (openProposalVoiceWritten.ts).
      storedTranscribe: {
        providers: async () => [{ id: "local", local: { bin: "x", model: "x", threads: 1 } }],
        // Asked for English (an "In English" press), it answers in English, as whisper's translate mode does.
        transcribe: async (input: { english?: boolean }) => (input.english ? { ok: true, text: "I look after the gate every morning.", by: "local" } : { ok: true, text: "Cuido la puerta cada mañana.", by: "local" }),
        limitState: async () => "under",
        log: (line: string) => state.writtenLog.push(line),
      },
    } as any);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("the test server did not report a port");
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    vi.useRealTimers();
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await pool?.end();
    await db?.drop();
    if (fileDir) await fs.promises.rm(fileDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    state.viewer = null;
    state.guests = [];
    state.powerHolders = [FOUNDER.id];
    state.sent.length = 0;
    state.answer = { status: "sent", messageId: "m-1" };
    state.notices.length = 0;
    state.adminNotices.length = 0;
    state.stageEvents.length = 0;
    await q("DELETE FROM capability_holding WHERE capability = 'org.seat'");
  });

  const call = async (method: string, path: string, body?: unknown, as: string | null = state.viewer) => {
    const before = state.viewer;
    state.viewer = as;
    try {
      const mailBefore = state.sent.length;
      const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
        method,
        headers: body === undefined ? {} : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const answer = { status: res.status, body: (await res.json()) as any };
      // The invitation's link now goes only to the address (audit, 15 Nov 2026), so the test reads it from the
      // letter this call sent, kept beside the answer where the decider is never shown it.
      const letter = state.sent.slice(mailBefore).find((m) => m.origin === "open_proposal.adopted");
      const mailed = letter?.text.split("\n").map((l) => l.trim()).find((l) => isLink(l) && l.includes("/register?invite="));
      if (mailed && answer.body && typeof answer.body === "object") Object.defineProperty(answer.body, "mailedLink", { value: mailed, enumerable: false });
      return answer;
    } finally {
      state.viewer = before;
    }
  };

  /*
   * The emailed link is found by comparing ORIGIN, not by prefix.
   * `l.startsWith(ORIGIN)` also matches
   * `https://village.example.test.somewhere-else.com/...`, because the origin
   * can be followed by an arbitrary host. CodeQL refuses that as incomplete
   * URL substring sanitization (alert 468) and it is the same
   * startsWith-is-not-same-origin shape this repository has already been bitten
   * by in product code. Parsing the line and comparing `origin` is exact, and a
   * line that is not a URL is simply not the link.
   */
  const isLink = (line: string) => {
    try {
      return new URL(line.trim()).origin === new URL(ORIGIN).origin;
    } catch {
      return false;
    }
  };
  const tokenOf = (mail: OutgoingEmail) =>
    new URL((mail.text.split("\n").find(isLink) as string).trim()).searchParams.get("token") as string;

  /** Send a proposal as somebody with no account, and answer its id and the confirmation token. */
  const send = async (email: string, roles: string[] = [gate]) => {
    const before = state.sent.length;
    const r = await call("POST", "/api/open-proposals", {
      name: "Rowan Field",
      email,
      roles: roles.map((roleId) => ({ roleId, note: "I open gates for a living." })),
      why: "I live up the road and the gate is always shut.",
      aim: "The gate opens at dawn every day.",
    }, null);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const mail = state.sent[before];
    return { id: mail.idempotencyKey.split(":")[1], token: tokenOf(mail) };
  };

  /** Send and confirm. The notices and mail so far are cleared, so a test reads only what follows. */
  const confirmed = async (email: string, roles: string[] = [gate]) => {
    const p = await send(email, roles);
    const ok = await call("POST", "/api/open-proposals/confirm", { token: p.token }, null);
    expect(ok.status).toBe(200);
    return p;
  };

  const asksOf = (id: string) => q("SELECT user_id, circle_id, answer, reason, UNIX_TIMESTAMP(closes_at) AS closes_s FROM role_proposal_asks WHERE proposal_id = ? ORDER BY user_id", [id]);
  const page = (id: string, as: string | null) => call("GET", `/api/governance/open-proposals/${id}`, undefined, as);
  /** The invitation's link: handed back only when the email did not go, else read from the letter that went. */
  const linkOf = (body: any): string => String(body?.invitation?.link ?? body?.link ?? body?.mailedLink ?? "");
  const inviteToken = (link: string) => new URL(link).searchParams.get("invite") as string;
  /** A JSON column, as the driver hands it back: parsed already on MySQL, text on MariaDB. */
  const idsOf = (v: unknown): unknown => (Array.isArray(v) ? v : JSON.parse(String(v)));

  describe("nothing unconfirmed reaches a person", () => {
    it("a sent proposal asks nobody and rings nobody, and its page is not there", async () => {
      const { id } = await send("quiet@example.test");
      expect(await asksOf(id)).toEqual([]);
      expect(state.notices).toEqual([]);
      expect((await page(id, FOUNDER.id)).status).toBe(404);
      expect((await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id)).status).toBe(404);
    });
  });

  describe("confirming asks the circle", () => {
    it("asks every other live holder in the roles' circles once, for 2 business days, and tells the deciders, each on a stable key", async () => {
      const before = new Date();
      // One role per application (the lead, 11 Nov 2026): the server refuses a second.
      const { id, token } = await confirmed("rowan-has@example.test", [gate]);
      const after = new Date();
      const asks = await asksOf(id);
      // Ana and Ben hold roles in the Land Circle; the proposer's own account (u-has) is not asked.
      expect(asks.map((a: any) => [a.user_id, a.circle_id, a.answer])).toEqual([
        [ANA.id, "c-land", null],
        [BEN.id, "c-land", null],
      ]);
      const closes = Number(asks[0].closes_s) * 1000;
      expect(closes).toBeGreaterThanOrEqual(Math.floor(consentClosesAt(before, "UTC").getTime() / 1000) * 1000);
      expect(closes).toBeLessThanOrEqual(consentClosesAt(after, "UTC").getTime());

      const asked = state.notices.filter((n) => n.type === "open_role_proposal_consent_ask");
      expect(asked.map((n) => n.userId).sort()).toEqual([ANA.id, BEN.id]);
      expect(asked[0]).toMatchObject({ title: CONSENT_WORDS.askTitle(["Gate Keeper"]), link: `/open-proposals/${id}` });
      expect(asked.map((n) => n.dedupeKey).sort()).toEqual([`op:${id}:ask:${ANA.id}`, `op:${id}:ask:${BEN.id}`]);
      const waiting = state.notices.filter((n) => n.type === "open_role_proposal_waiting");
      expect(waiting).toEqual([expect.objectContaining({ userId: FOUNDER.id, link: `/open-proposals/${id}`, dedupeKey: `op:${id}:waiting:${FOUNDER.id}` })]);
      // Nothing names the proposer's address.
      expect(JSON.stringify(state.notices)).not.toContain("rowan-has@example.test");

      // The link was used: a second press is told it is already with us, and asks nobody again.
      const count = state.notices.length;
      const again = await call("POST", "/api/open-proposals/confirm", { token }, null);
      expect([again.status, again.body.already]).toEqual([200, true]);
      expect(state.notices.length).toBe(count);
      expect(await asksOf(id)).toHaveLength(2);
    });

    it("tells the admins once, on a stable key, when nobody holds the power to adopt it, or the village holds it", async () => {
      // A holder in the chair: the admins hear nothing.
      const held = await confirmed("chair@example.test");
      expect(state.adminNotices.filter((n) => n.key.startsWith(`op:${held.id}:`))).toEqual([]);

      state.powerHolders = [];
      const empty = await confirmed("nochair@example.test");
      expect(state.adminNotices).toEqual([expect.objectContaining({ type: "governance", key: `op:${empty.id}:waiting:admins` })]);
      expect(state.adminNotices[0].title).toContain("Gate Keeper");
      expect(state.notices.filter((n) => n.type === "open_role_proposal_waiting" && n.link === `/open-proposals/${empty.id}`)).toEqual([]);

      state.powerHolders = [FOUNDER.id];
      await q("INSERT INTO capability_holding (capability, holder_role_id) VALUES ('org.seat', 'village')");
      const village = await confirmed("villageheld@example.test");
      expect(state.adminNotices.map((n) => n.key)).toContain(`op:${village.id}:waiting:admins`);
      expect(state.notices.filter((n) => n.type === "open_role_proposal_waiting" && n.link === `/open-proposals/${village.id}`)).toEqual([]);
      // The admins' line names the roles, never the address.
      expect(JSON.stringify(state.adminNotices)).not.toContain("@example.test");
    });
  });

  describe("the page", () => {
    it("is for members: a visitor and a guest are refused, and an unknown id is not there", async () => {
      const { id } = await confirmed("page@example.test");
      expect((await page(id, null)).status).toBe(401);
      state.guests = [MO.id];
      expect((await page(id, MO.id)).status).toBe(401);
      state.guests = [];
      expect((await page("op-00000000000000000000", MO.id)).status).toBe(404);
      expect((await page("nope", MO.id)).status).toBe(404);
    });

    it("names the proposer by first name and never their address, with the roles, the words and where the circle stands", async () => {
      const { id } = await confirmed("page2@example.test");
      const r = await page(id, MO.id);
      expect(r.status).toBe(200);
      const p = r.body.proposal;
      expect(p).toMatchObject({ id, status: "confirmed", proposer: "Rowan", why: "I live up the road and the gate is always shut.", aim: "The gate opens at dawn every day." });
      expect(p.roles).toEqual([{ id: gate, name: "Gate Keeper", circle: "Land Circle", note: "I open gates for a living.", accountabilities: [], commitmentPct: null }]);
      expect(p.season).toMatchObject({ id: "s-next", name: "Season of Roots", startsOn: "2037-01-01" });
      // Ana, Ben and u-has hold roles in the Land Circle; u-has is asked here, since this address is not its own.
      expect(p.consent).toMatchObject({ state: "open", asked: 3, consented: 0, objected: 0 });
      expect(p.you).toMatchObject({ mayAdopt: false, mayDecline: false, holdsThePower: false });
      expect(JSON.stringify(r.body)).not.toContain("page2@example.test");
      expect(JSON.stringify(r.body)).not.toContain("Field");
      // The decider reads that it is theirs to decide.
      expect((await page(id, FOUNDER.id)).body.proposal.you).toMatchObject({ mayAdopt: true, mayDecline: true, holdsThePower: true });
    });

    it("an asked holder consents or objects once, an objection needs a reason, and nobody else answers", async () => {
      const { id } = await confirmed("answer@example.test");
      const url = `/api/governance/open-proposals/${id}/consent`;
      expect((await call("POST", url, { answer: "consent" }, MO.id)).status).toBe(404);
      const noReason = await call("POST", url, { answer: "object" }, ANA.id);
      expect(noReason.status).toBe(400);
      expect(noReason.body.error).toBe(CONSENT_WORDS.reasonNeeded);
      const ok = await call("POST", url, { answer: "consent" }, ANA.id);
      expect(ok.status).toBe(200);
      expect(ok.body.consent).toMatchObject({ consented: 1, you: { answer: "consent", mayAnswer: false } });
      expect((await call("POST", url, { answer: "object", reason: "Changed my mind." }, ANA.id)).status).toBe(409);
      const objected = await call("POST", url, { answer: "object", reason: "We have a gate keeper already." }, BEN.id);
      expect(objected.status).toBe(200);
      // THE REASONS, FOR THE CIRCLE AND THE APPLICANT ONLY (the lead, 27 Nov 2026: "no the anchor circle members and
      // the applicant can see this but not anyone else"). A member of the circle asked reads them.
      expect((await page(id, ANA.id)).body.proposal.consent).toMatchObject({ state: "objected", objected: 1, objections: ["We have a gate keeper already."] });
      // A plain member reads the proposal and the count, never the reason.
      const plain = await page(id, MO.id);
      expect(plain.status).toBe(200);
      expect(plain.body.proposal.consent).toMatchObject({ state: "objected", consented: 1, objected: 1, objections: [] });
      expect(JSON.stringify(plain.body)).not.toContain("gate keeper already");
      // A visitor reads nothing.
      const visitor = await page(id, null);
      expect(visitor.status).not.toBe(200);
      expect(JSON.stringify(visitor.body ?? null)).not.toContain("gate keeper already");
    });

    it("the applicant reads the circle's reasons, by their status link and by their own account; nobody is named", async () => {
      const REASON = "Two gate keepers is one too many.";
      // By the status link: somebody with no account here.
      const p = await send("objections-link@example.test", [gate]);
      const ok = await call("POST", "/api/open-proposals/confirm", { token: p.token }, null);
      expect(ok.status).toBe(200);
      expect((await call("POST", `/api/governance/open-proposals/${p.id}/consent`, { answer: "object", reason: REASON }, BEN.id)).status).toBe(200);
      const u = new URL(String(ok.body.statusPath), ORIGIN);
      const mine = await call("GET", `/api/application-status/${p.id}?token=${u.searchParams.get("token")}`, undefined, null);
      expect(mine.status).toBe(200);
      expect(mine.body.status.objections).toEqual([REASON]);
      // Who objected is never said.
      for (const who of [BEN.name, BEN.id, BEN.email]) expect(JSON.stringify(mine.body)).not.toContain(who);
      await q("UPDATE open_role_proposals SET status = 'withdrawn', decided_at = NOW(3) WHERE id = ?", [p.id]);

      // By their own account: Mo applies from the address of Mo's account, and reads them on the proposal's page.
      const own = await confirmed(MO.email, [gate]);
      expect((await call("POST", `/api/governance/open-proposals/${own.id}/consent`, { answer: "object", reason: REASON }, BEN.id)).status).toBe(200);
      expect((await page(own.id, MO.id)).body.proposal.consent.objections).toEqual([REASON]);
      await q("UPDATE open_role_proposals SET status = 'withdrawn', decided_at = NOW(3) WHERE id = ?", [own.id]);
    });
  });

  describe("links and files, for the deciders only (Rye, 10 Nov 2026)", () => {
    const PDF = Buffer.from(["%PDF-1.7", "1 0 obj", "<<>>", "endobj", ""].join(String.fromCharCode(10)));

    /** Send with a link and a PDF, as somebody with no account, and confirm. */
    const withFiles = async (email: string) => {
      const before = state.sent.length;
      const fd = new FormData();
      fd.append("proposal", JSON.stringify({
        name: "Rowan Field",
        email,
        roles: [{ roleId: gate, note: "I open gates for a living." }],
        why: "I live up the road and the gate is always shut.",
        aim: "The gate opens at dawn every day.",
        links: [{ label: "Gates I built", url: "https://gates.example.org/rowan" }],
      }));
      fd.append("files", new Blob([PDF], { type: "application/pdf" }), "Gates portfolio.pdf");
      const res = await fetch(`${base}/api/open-proposals`, { method: "POST", body: fd }); // module-review-ok: a test calling its own local server
      expect(res.status, await res.clone().text()).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      return id;
    };

    const download = async (href: string, as: string | null) => {
      const before = state.viewer;
      state.viewer = as;
      try {
        return await fetch(`${base}${href}`); // module-review-ok: a test calling its own local server
      } finally {
        state.viewer = before;
      }
    };

    it("the holder of the power and the circle's asked holders read them; another member reads neither", async () => {
      const id = await withFiles("files1@example.test");
      const founder = (await page(id, FOUNDER.id)).body.proposal.attached;
      expect(founder.links).toEqual([{ label: "Gates I built", url: "https://gates.example.org/rowan" }]);
      expect(founder.files).toHaveLength(1);
      expect(founder.files[0]).toMatchObject({ kind: "pdf", name: "Gates portfolio.pdf", size: PDF.length });
      // Ana holds a role in the Land Circle and is asked to consent: she decides it too.
      expect((await page(id, ANA.id)).body.proposal.attached.files).toHaveLength(1);
      // Mo is a member who can read the page, and decides nothing.
      const mo = await page(id, MO.id);
      expect(mo.status).toBe(200);
      expect(mo.body.proposal.attached).toBeNull();
      expect(JSON.stringify(mo.body)).not.toContain("gates.example.org");
      expect(JSON.stringify(mo.body)).not.toContain("Gates portfolio");
    });

    it("the file door serves the bytes kept, as a download nobody caches or indexes, to a decider and nobody else", async () => {
      const id = await withFiles("files2@example.test");
      const href = (await page(id, FOUNDER.id)).body.proposal.attached.files[0].href as string;
      const ok = await download(href, FOUNDER.id);
      expect(ok.status).toBe(200);
      expect(Buffer.from(await ok.arrayBuffer()).equals(PDF)).toBe(true);
      expect(ok.headers.get("content-type")).toBe("application/pdf");
      expect(ok.headers.get("content-disposition")).toMatch(/^attachment; /);
      expect(ok.headers.get("cache-control")).toBe("private, no-store");
      expect(ok.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
      expect((await download(href, ANA.id)).status).toBe(200);
      // Not a decider, not signed in, a made-up file: nothing, and nothing said about it.
      expect((await download(href, MO.id)).status).toBe(404);
      expect((await download(href, null)).status).toBe(401);
      expect((await download(href.replace(/pf-[0-9a-f]+$/, "pf-0000000000000000"), FOUNDER.id)).status).toBe(404);
      expect((await download(href.replace(/pf-[0-9a-f]+$/, "..%2F..%2Fsecret"), FOUNDER.id)).status).toBe(404);
    });

    it("THEIR PHOTO AND SOCIAL LINKS (the lead, 8 Dec 2026): a decider reads both and the photo door serves the picture; another member, the connector and a made-up proposal read nothing", async () => {
      const before = state.sent.length;
      const pic = Buffer.alloc(64, 7);
      Buffer.from("RIFF").copy(pic, 0);
      Buffer.from("WEBP").copy(pic, 8);
      const part = new FormData();
      part.append("kind", "photo");
      part.append("part", new Blob([new Uint8Array(pic)]), "me.webp");
      const staged = await fetch(`${base}/api/open-proposals/parts`, { method: "POST", body: part }); // module-review-ok: a test calling its own local server
      expect(staged.status, await staged.clone().text()).toBe(200);
      const res = await fetch(`${base}/api/open-proposals`, { // module-review-ok: a test calling its own local server
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Rowan Field", email: "photo1@example.test", roles: [{ roleId: gate, note: "I open gates for a living." }], why: "I live up the road and the gate is always shut.", aim: "The gate opens at dawn every day.", socials: ["https://www.instagram.com/rowan.test"], parts: { photo: [(await staged.json()).id] } }),
      });
      expect(res.status, await res.clone().text()).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      const faces = (await page(id, FOUNDER.id)).body.proposal.faces;
      expect(faces).toEqual({ photo: `/api/governance/open-proposals/${id}/photo`, socials: ["https://www.instagram.com/rowan.test"] });
      const ok = await download(faces.photo, FOUNDER.id);
      expect(ok.status).toBe(200);
      expect(ok.headers.get("content-type")).toBe("image/webp");
      expect(ok.headers.get("cache-control")).toBe("private, no-store");
      expect(ok.headers.get("content-security-policy")).toContain("sandbox");
      expect(Buffer.from(await ok.arrayBuffer()).equals(pic)).toBe(true);
      // Mo decides nothing: no faces, no photo.
      const mo = await page(id, MO.id);
      expect(mo.body.proposal.faces).toBeNull();
      expect(JSON.stringify(mo.body)).not.toContain("instagram");
      expect((await download(faces.photo, MO.id)).status).toBe(404);
      // Through the connector, whoever's agent it is: as if there were no photo.
      state.viewer = FOUNDER.id;
      try {
        expect((await fetch(`${base}${faces.photo}`, { headers: { "x-village-connector": "1" } })).status).toBe(404); // module-review-ok: a test calling its own local server
      } finally {
        state.viewer = null;
      }
      // A proposal with no photo: as if there were none; and with no socials the page says so with an empty list.
      const plain = await withFiles("photo2@example.test");
      expect((await page(plain, FOUNDER.id)).body.proposal.faces).toEqual({ photo: null, socials: [] });
      expect((await download(`/api/governance/open-proposals/${plain}/photo`, FOUNDER.id)).status).toBe(404);
    });

    it("a holder of the power reads none of their own proposal's links or files", async () => {
      // One application per role per address while it waits (shared/applicationAgain.ts): close this address's earlier ones first.
      await q("UPDATE open_role_proposals SET status = 'withdrawn', decided_at = NOW(3) WHERE email = ? AND status = 'confirmed'", [HAS.email]);
      state.powerHolders = [FOUNDER.id, HAS.id];
      const id = await withFiles(HAS.email);
      const own = await page(id, HAS.id);
      expect(own.body.proposal.attached).toBeNull();
      const href = (await page(id, FOUNDER.id)).body.proposal.attached.files[0].href as string;
      expect((await download(href, HAS.id)).status).toBe(404);
    });

    /** Send with two references and a background-check consent, as somebody with no account, and confirm. */
    const withReferences = async (email: string) => {
      const before = state.sent.length;
      const res = await fetch(`${base}/api/open-proposals`, { // module-review-ok: a test calling its own local server, never an outside host
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Rowan Field",
          email,
          roles: [{ roleId: gate, note: "I open gates for a living." }],
          why: "I live up the road and the gate is always shut.",
          aim: "The gate opens at dawn every day.",
          references: [
            { name: "Ines Vargas", how: "We built the Pavones fence together", contact: "ines.vargas@example.org" },
            { name: "Tomas Rey", how: "My neighbour for ten years", contact: "+506 8888 1234" },
          ],
          about: { based: "Uvita", languages: "Spanish, English", story: "I came to a workday in March." },
          checkConsent: { given: true, version: checkConsentVersion() },
        }),
      }); // module-review-ok: a test calling its own local server
      expect(res.status, await res.clone().text()).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      return id;
    };

    it("ABOUT YOU: the holder of the power and the circle's asked holders read the references and the check; another member and a visitor read nothing", async () => {
      const id = await withReferences("refs1@example.test");
      const founder = (await page(id, FOUNDER.id)).body.proposal.aboutYou;
      expect(founder.references.map((r: any) => r.name)).toEqual(["Ines Vargas", "Tomas Rey"]);
      expect(founder.about).toMatchObject({ based: "Uvita" });
      expect(founder.backgroundCheck).toMatchObject({ needed: false, consent: { version: checkConsentVersion() } });
      expect((await page(id, ANA.id)).body.proposal.aboutYou.references).toHaveLength(2);
      // CONTROL for the gate: Mo reads the page, so a nothing here is the gate and not a missing page.
      const mo = await page(id, MO.id);
      expect(mo.status).toBe(200);
      expect(mo.body.proposal.aboutYou).toBeNull();
      for (const secret of ["Ines Vargas", "ines.vargas", "Tomas Rey", "8888 1234", "Pavones", "Uvita"]) expect(JSON.stringify(mo.body), secret).not.toContain(secret);
      // A visitor with no session reads no page at all.
      expect((await page(id, null)).status).toBe(401);
    });

    it("FOUNDING: deciders read the ways they got to know us and the ramp-up; Human Design or Gene Keys never reaches a decider", async () => {
      const before = state.sent.length;
      const res = await fetch(`${base}/api/open-proposals`, { // module-review-ok: a test calling its own local server, never an outside host
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Rowan Field",
          email: "founding1@example.test",
          roles: [{ roleId: gate, note: "I open gates for a living." }],
          why: "I live up the road and the gate is always shut.",
          aim: "The gate opens at dawn every day.",
          knowUs: ["Share a meal"],
          rampUp: true,
          selfKnowledge: "Projector 5/1, gate of the hidden spring",
        }),
      });
      expect(res.status, await res.clone().text()).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      // CONTROL: it was kept, so its absence below is the gate and not a dropped field.
      expect((await readOpenProposal(pool, id))?.body.selfKnowledge).toBe("Projector 5/1, gate of the hidden spring");
      for (const reader of [FOUNDER.id, ANA.id]) {
        const r = await page(id, reader);
        expect(r.status).toBe(200);
        expect(r.body.proposal.founding).toEqual({ knowUs: ["Share a meal"], rampUp: true });
        expect(JSON.stringify(r.body)).not.toContain("Projector");
        expect(JSON.stringify(r.body)).not.toContain("selfKnowledge");
      }
      // A member who does not decide it reads neither.
      const mo = await page(id, MO.id);
      expect(mo.status).toBe(200);
      expect(mo.body.proposal.founding).toBeNull();
      expect(JSON.stringify(mo.body)).not.toContain("Projector");
      // Nor does any letter or notice the proposal sent.
      expect(JSON.stringify(state.sent)).not.toContain("Projector");
      expect(JSON.stringify(state.notices)).not.toContain("Projector");
    });

    it("SHAPE THE ROLE: deciders read the applicant's suggestions on each piece, word for word; a member who does not decide reads none", async () => {
      const before = state.sent.length;
      const res = await fetch(`${base}/api/open-proposals`, { // module-review-ok: a test calling its own local server, never an outside host
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Rowan Field",
          email: "shape1@example.test",
          roles: [{ roleId: gate, note: "I open gates for a living." }],
          why: "I live up the road and the gate is always shut.",
          aim: "The gate opens at dawn every day.",
          pieceSuggestions: [
            { roleId: gate, piece: "accountabilities", kind: "deliver", text: "A dawn rota, posted every Sunday." },
            { roleId: gate, piece: "purpose", kind: "missing", text: "Who the gate keeps out, and why." },
            { roleId: "not-a-role-i-picked", piece: "purpose", kind: "change", text: "Dropped: a role this application does not pick." },
          ],
          payAsk: { kind: "negotiate", why: "It depends on the first moon." },
        }),
      });
      expect(res.status, await res.clone().text()).toBe(200);
      const id = state.sent[before].idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(state.sent[before]) }, null)).status).toBe(200);
      const decider = await page(id, FOUNDER.id);
      expect(decider.body.proposal.pieceSuggestions).toEqual([
        { roleId: gate, piece: "accountabilities", kind: "deliver", text: "A dawn rota, posted every Sunday." },
        { roleId: gate, piece: "purpose", kind: "missing", text: "Who the gate keeps out, and why." },
      ]);
      // The commitment block (Rye, 14 Nov 2026): the ask and the coverage arithmetic, for deciders only.
      const c = decider.body.proposal.commitment;
      expect(c).toMatchObject({ pct: null, ask: { kind: "negotiate", why: "It depends on the first moon." }, suggestionCount: 2 });
      expect(c.roles).toHaveLength(1);
      expect(c.roles[0]).toMatchObject({ roleId: gate, full: null, atCommitment: null, targetPct: 1000 });
      expect(c.roles[0].withThisPct).toBe(c.roles[0].heldPct);
      const mo = await page(id, MO.id);
      expect(mo.body.proposal.commitment).toBeNull();
      expect(mo.body.proposal.pieceSuggestions).toBeNull();
      expect(JSON.stringify(mo.body)).not.toContain("dawn rota");
      // They show how one person thinks, so they go with the name and the address when it is anonymised.
      expect(await anonymiseOpenProposal(pool, id, new Date())).toBe(true);
      const after = await readOpenProposal(pool, id);
      expect(after?.body.pieceSuggestions).toBeUndefined();
      expect(after?.body.why).toBe("I live up the road and the gate is always shut.");
    });

    it("COMMITMENT: an applicant who already holds the role is counted once, not twice (QA F7)", async () => {
      // Compost Keeper is held by Ben and by Rowan (HAS), each the whole role. Rowan applies for it again.
      const { id } = await confirmed(HAS.email, ["opd-role-compost"]);
      const c = (await page(id, FOUNDER.id)).body.proposal.commitment;
      expect(c.roles[0]).toMatchObject({ roleId: "opd-role-compost", heldPct: 200 });
      // With this application: Ben's 100 and Rowan's new commitment (none chosen here), never Rowan's 100 as well.
      expect(c.roles[0].withThisPct).toBe(100);
    });

    it("SHAPE THE ROLE: a proposal sent without suggestions reads as none (an older form still works)", async () => {
      const { id } = await confirmed("shape2@example.test");
      expect((await page(id, FOUNDER.id)).body.proposal.pieceSuggestions).toEqual([]);
    });

    it("ABOUT YOU: a holder of the power reads none of their own proposal's references", async () => {
      // One application per role per address while it waits (shared/applicationAgain.ts): close this address's earlier ones first.
      await q("UPDATE open_role_proposals SET status = 'withdrawn', decided_at = NOW(3) WHERE email = ? AND status = 'confirmed'", [HAS.email]);
      state.powerHolders = [FOUNDER.id, HAS.id];
      const id = await withReferences(HAS.email);
      expect((await page(id, HAS.id)).body.proposal.aboutYou).toBeNull();
      expect((await page(id, FOUNDER.id)).body.proposal.aboutYou.references).toHaveLength(2);
    });

    it("a file changed on disk since it was sent is not served", async () => {
      const id = await withFiles("files3@example.test");
      const f = (await readOpenProposal(pool, id))!.body.files![0];
      await fs.promises.writeFile(path.join(fileDir, id, `${f.id}.${f.kind}`), Buffer.from("%PDF-1.7 something else"));
      const href = (await page(id, FOUNDER.id)).body.proposal.attached.files[0].href as string;
      expect((await download(href, FOUNDER.id)).status).toBe(404);
    });
  });

  describe("their voice note, for the deciders only (Rye, 14 Nov 2026)", () => {
    // The first bytes of a WebM recording: an EBML header, then padding.
    const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81]), Buffer.alloc(64, 1)]);
    const HEARD = "I have kept the gate on my own road for six years.";

    /** Send with one ticked recording and its words, as somebody with no account, and confirm. */
    const withVoice = async (email: string, bytes: Buffer = WEBM) => {
      const before = state.sent.length;
      const fd = new FormData();
      fd.append("proposal", JSON.stringify({
        name: "Rowan Field",
        email,
        roles: [{ roleId: gate, note: "I open gates for a living." }],
        why: "I live up the road and the gate is always shut.",
        aim: "The gate opens at dawn every day.",
        voice: { consent: true, seconds: [42], transcript: HEARD },
      }));
      fd.append("voice", new Blob([new Uint8Array(bytes)], { type: "audio/webm" }), "voice-1.webm");
      const res = await fetch(`${base}/api/open-proposals`, { method: "POST", body: fd }); // module-review-ok: a test calling its own local server
      expect(res.status, await res.clone().text()).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      return id;
    };

    const listen = async (href: string, as: string | null) => {
      const before = state.viewer;
      state.viewer = as;
      try {
        return await fetch(`${base}${href}`); // module-review-ok: a test calling its own local server
      } finally {
        state.viewer = before;
      }
    };

    it("the holder of the power and the circle's asked holders hear it and read the words; another member gets neither", async () => {
      const id = await withVoice("voice1@example.test");
      const founder = (await page(id, FOUNDER.id)).body.proposal.voice;
      expect(founder.transcript).toBe(HEARD);
      expect(founder.notes).toHaveLength(1);
      expect(founder.notes[0]).toMatchObject({ seconds: 42, size: WEBM.length });
      expect((await page(id, ANA.id)).body.proposal.voice.notes).toHaveLength(1);
      const mo = await page(id, MO.id);
      expect(mo.status).toBe(200);
      expect(mo.body.proposal.voice).toBeNull();
      expect(JSON.stringify(mo.body)).not.toContain("six years");
    });

    it("an agent ACCOUNT never gets the voice, the words heard, or the thoughts on the pieces; a decider's own agent through the connector does (the lead, 30 Nov 2026)", async () => {
      const id = await withVoice("voice-agent@example.test");
      await q("UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.pieceSuggestions', JSON_ARRAY(JSON_OBJECT('roleId', 'r', 'piece', 'purpose', 'kind', 'change', 'text', 'Ring the bell twice'))) WHERE id = ?", [id]);
      const href = (await page(id, FOUNDER.id)).body.proposal.voice.notes[0].href as string;
      const viaConnector = async (path: string) => {
        state.viewer = FOUNDER.id;
        try {
          return await fetch(`${base}${path}`, { headers: { "x-village-connector": "1" } }); // module-review-ok: a test calling its own local server
        } finally {
          state.viewer = null;
        }
      };
      // A decider's own agent through the connector hears and reads what the decider does (the lead, 30 Nov 2026:
      // "Recordings CAN go through the connector and my agent should be able to see the dictations of the recordings").
      const shown = (await (await viaConnector(`/api/governance/open-proposals/${id}`)).json()) as any;
      expect(shown.proposal.voice).not.toBeNull();
      expect(shown.proposal.pieceSuggestions).not.toBeNull();
      expect((await viaConnector(href)).status).toBe(200);
      // An account marked as an agent's is refused at the door, without the header (Rye: "Actually 2 is no").
      await q("UPDATE users SET is_agent = 1 WHERE id = ?", [ANA.id]);
      try {
        const agentPage = await page(id, ANA.id);
        expect(agentPage.status).toBe(403);
        expect(agentPage.body).toMatchObject({ error: "agent_account" });
        expect(JSON.stringify(agentPage.body)).not.toContain("six years");
        const agentListen = await listen(href, ANA.id);
        expect(agentListen.status).toBe(403);
        expect(await agentListen.json()).toMatchObject({ error: "agent_account" });
      } finally {
        await q("UPDATE users SET is_agent = NULL WHERE id = ?", [ANA.id]);
      }
      // CONTROL: the same founder, as a person, hears it and reads the pieces.
      expect((await listen(href, FOUNDER.id)).status).toBe(200);
      expect(JSON.stringify((await page(id, FOUNDER.id)).body.proposal.pieceSuggestions)).toContain("Ring the bell");
    });

    it("the voice door plays the bytes kept, inline as audio, uncached, to a decider and nobody else", async () => {
      const id = await withVoice("voice2@example.test");
      const href = (await page(id, FOUNDER.id)).body.proposal.voice.notes[0].href as string;
      const ok = await listen(href, FOUNDER.id);
      expect(ok.status).toBe(200);
      expect(Buffer.from(await ok.arrayBuffer()).equals(WEBM)).toBe(true);
      expect(ok.headers.get("content-type")).toBe("audio/webm");
      expect(ok.headers.get("content-disposition")).toBe("inline");
      expect(ok.headers.get("cache-control")).toBe("private, no-store");
      expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
      expect((await listen(href, ANA.id)).status).toBe(200);
      expect((await listen(href, MO.id)).status).toBe(404);
      expect((await listen(href, null)).status).toBe(401);
      expect((await listen(href.replace(/pv-[0-9a-f]+$/, "pv-0000000000000000"), FOUNDER.id)).status).toBe(404);
      expect((await listen(href.replace(/pv-[0-9a-f]+$/, "..%2F..%2Fsecret"), FOUNDER.id)).status).toBe(404);
    });

    /*
     * EVERY BROWSER PLAYS IT (the lead, 17 Nov 2026). Chrome's WebM, asked for
     * with `?as=mp4`, comes back as an MP4/AAC copy Safari and iPhones play, to
     * the same deciders and nobody else; the original is unchanged.
     */
    it.skipIf(!HAS_FFMPEG)("the voice door hands a decider on Safari an MP4/AAC copy of Chrome's WebM, and nobody else gets one", async () => {
      const id = await withVoice("voice-safari@example.test", TINY_WEBM_OPUS);
      const href = (await page(id, FOUNDER.id)).body.proposal.voice.notes[0].href as string;
      const copy = await listen(`${href}?as=mp4`, FOUNDER.id);
      expect(copy.status).toBe(200);
      expect(copy.headers.get("content-type")).toBe("audio/mp4");
      expect(copy.headers.get("cache-control")).toBe("private, no-store");
      expect(voiceNoteKind(new Uint8Array(await copy.arrayBuffer()))).toBe("m4a");
      // The original is still the bytes the browser made.
      const original = await listen(href, FOUNDER.id);
      expect(Buffer.from(await original.arrayBuffer()).equals(TINY_WEBM_OPUS)).toBe(true);
      expect((await listen(`${href}?as=mp4`, MO.id)).status).toBe(404);
      expect((await listen(`${href}?as=mp4`, null)).status).toBe(401);
    });

    it("a clip beside an answer reaches the deciders with its answer and words, and plays through the same door", async () => {
      const before = state.sent.length;
      const fd = new FormData();
      fd.append("proposal", JSON.stringify({
        name: "Rowan Field",
        email: "voice4@example.test",
        roles: [{ roleId: gate, note: "I open gates for a living." }],
        why: "I live up the road and the gate is always shut.",
        aim: "The gate opens at dawn every day.",
        voice: { consent: true, seconds: [], transcript: "", clips: [{ field: "why", seconds: 18, words: "The gate is always shut." }] },
      }));
      fd.append("clips", new Blob([WEBM], { type: "audio/webm" }), "why.webm");
      const res = await fetch(`${base}/api/open-proposals`, { method: "POST", body: fd }); // module-review-ok: a test calling its own local server
      expect(res.status, await res.clone().text()).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      const voice = (await page(id, FOUNDER.id)).body.proposal.voice;
      expect(voice.clips).toEqual([expect.objectContaining({ field: "why", label: "Why you, and why now", seconds: 18, words: "The gate is always shut." })]);
      expect((await listen(voice.clips[0].href, FOUNDER.id)).status).toBe(200);
      expect((await listen(voice.clips[0].href, MO.id)).status).toBe(404);
      expect((await page(id, MO.id)).body.proposal.voice).toBeNull();
    });

    /*
     * WRITE DOWN THE WORDS, for the deciders (the lead, 17 Nov 2026: "Transcribe
     * them! They've personally consented with me."). The same people as the
     * Listen door, by the same checks; the words are kept as an AI transcript.
     */
    it("a decider writes a kept recording down; it is kept and shown as an AI transcript; nobody else may, and no agent", async () => {
      const id = await withVoice("voice-written@example.test");
      const before = (await page(id, FOUNDER.id)).body.proposal.voice;
      expect(before.transcribeOn).toBe(true);
      expect(before.written).toEqual({});
      const href = before.notes[0].href as string;
      const post = async (as: string | null, headers: Record<string, string> = {}) => {
        state.viewer = as;
        try {
          return await fetch(`${base}${href}/transcribe`, { method: "POST", headers }); // module-review-ok: a test calling its own local server
        } finally {
          state.viewer = null;
        }
      };
      expect((await post(MO.id)).status).toBe(404);
      expect((await post(null)).status).toBe(401);
      // Her own agent, through the connector, writes nothing about an applicant: refused at the door.
      const viaConnector = await post(FOUNDER.id, { "x-village-connector": "1" });
      expect(viaConnector.status).toBe(403);
      expect(await viaConnector.json()).toMatchObject({ error: "person_only" });
      expect(state.writtenLog).toEqual([]);
      const ok = await post(FOUNDER.id);
      expect(ok.status).toBe(200);
      expect(((await ok.json()) as any).written).toMatchObject({ text: "Cuido la puerta cada mañana.", by: "local" });
      const after = (await page(id, FOUNDER.id)).body.proposal.voice;
      expect(after.written[before.notes[0].id].text).toBe("Cuido la puerta cada mañana.");
      // An asked holder decides it too, and reads it; a member who does not, reads nothing of it.
      expect((await page(id, ANA.id)).body.proposal.voice.written[before.notes[0].id]).toBeTruthy();
      expect(JSON.stringify((await page(id, MO.id)).body)).not.toContain("Cuido");
      expect(state.writtenLog).toHaveLength(1);
      expect(state.writtenLog[0]).toMatch(/^\[voice-written\] decider proposal=op-[0-9a-f]+ recording=pv-[0-9a-f]+ seconds=42 by=local result=written ms=\d+$/);
    });

    /*
     * IN ENGLISH, for the deciders (the lead, 11 Dec 2026: "need to be able to translate the spanish voice notes for me
     * to be able to read them", on this page's answers). Only who may write a recording down may ask for its English.
     */
    it("a decider asks for a written-down recording in English; it is kept beside the Spanish; nobody else may, and no agent", async () => {
      const id = await withVoice("voice-english@example.test");
      const href = (await page(id, FOUNDER.id)).body.proposal.voice.notes[0].href as string;
      const post = async (what: "transcribe" | "english", as: string | null, headers: Record<string, string> = {}) => {
        state.viewer = as;
        try {
          return await fetch(`${base}${href}/${what}`, { method: "POST", headers }); // module-review-ok: a test calling its own local server
        } finally {
          state.viewer = null;
        }
      };
      // Not written down yet: nothing to put into English, and said so.
      const early = await post("english", FOUNDER.id);
      expect(early.status).toBe(409);
      expect(((await early.json()) as any).why).toBe("notWritten");
      expect((await post("transcribe", FOUNDER.id)).status).toBe(200);
      state.writtenLog.length = 0;
      expect((await post("english", MO.id)).status).toBe(404);
      expect((await post("english", null)).status).toBe(401);
      expect((await post("english", FOUNDER.id, { "x-village-connector": "1" })).status).toBe(403);
      expect(state.writtenLog).toEqual([]);
      // CONTROL: the decider who may write it down is answered.
      const ok = await post("english", FOUNDER.id);
      expect(ok.status).toBe(200);
      expect(((await ok.json()) as any).english).toMatchObject({ text: "I look after the gate every morning.", by: "local" });
      const kept = (await page(id, FOUNDER.id)).body.proposal.voice.written[(await readOpenProposal(pool, id))!.body.voice!.notes[0].id];
      expect(kept).toMatchObject({ text: "Cuido la puerta cada mañana.", english: { text: "I look after the gate every morning." } });
      expect(JSON.stringify((await page(id, MO.id)).body)).not.toContain("gate every morning");
      // The language they applied in goes to the deciders alone: it is what offers their typed answers "In English",
      // translated on the reader's own device (TypedEnglish.tsx).
      expect((await page(id, FOUNDER.id)).body.proposal.writtenIn).toMatch(/^(es|en)$/);
      expect((await page(id, MO.id)).body.proposal?.writtenIn ?? null).toBeNull();
      expect(state.writtenLog[0]).toMatch(/^\[voice-english\] decider proposal=op-[0-9a-f]+ recording=pv-[0-9a-f]+ seconds=42 by=local result=english ms=\d+$/);
    });

    it("a recording changed on disk since it was sent is not played", async () => {
      const id = await withVoice("voice3@example.test");
      const n = (await readOpenProposal(pool, id))!.body.voice!.notes[0];
      await fs.promises.writeFile(path.join(fileDir, id, `${n.id}.${n.kind}`), Buffer.concat([WEBM, Buffer.from("x")]));
      const href = (await page(id, FOUNDER.id)).body.proposal.voice.notes[0].href as string;
      expect((await listen(href, FOUNDER.id)).status).toBe(404);
    });
  });

  describe("who decides", () => {
    it("a member without the power is refused, and so is a holder on their own address", async () => {
      const { id } = await confirmed("who@example.test");
      const refused = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, ANA.id);
      expect(refused.status).toBe(403);
      expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, ANA.id)).status).toBe(403);
      expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");

      const own = await confirmed(FOUNDER.email);
      const mine = await call("POST", `/api/governance/open-proposals/${own.id}/adopt`, {}, FOUNDER.id);
      expect(mine.status).toBe(403);
      expect(mine.body.message).toBe(DECIDE_WORDS.ownProposal);
      expect((await page(own.id, FOUNDER.id)).body.proposal.you).toMatchObject({ mayAdopt: false, own: true });

      // The same person behind a +tag or a changed case is still the applicant: never their own approver.
      for (const alias of ["founder+roles@example.test", "Founder+x@Example.TEST"]) {
        const disguised = await confirmed(alias);
        const tried = await call("POST", `/api/governance/open-proposals/${disguised.id}/adopt`, {}, FOUNDER.id);
        expect(tried.status, alias).toBe(403);
        expect(tried.body.message).toBe(DECIDE_WORDS.ownProposal);
        expect((await readOpenProposal(pool, disguised.id))?.status).toBe("confirmed");
      }
    });

    it("a former member's address is refused: nothing is granted, seated or invited, and declining it still works", async () => {
      await usersRepo(pool).add({ id: LEFT.id, name: LEFT.name, email: LEFT.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      await q("INSERT INTO exits (id, user_id, status, opened_by) VALUES (?,?,?,?)", ["opd-exit-left", LEFT.id, "resolved", LEFT.id]);
      const { id } = await confirmed(LEFT.email, [gate]);
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ error: "former_member", message: DECIDE_WORDS.formerMember });
      expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");
      expect((await usersRepo(pool).byId(LEFT.id))?.stageGranted ?? null).toBeNull();
      expect(await q("SELECT id FROM seat_applications WHERE candidate_user_id = ?", [LEFT.id])).toEqual([]);
      expect(await q("SELECT id FROM member_invites WHERE id = ?", [openInviteId(id)])).toEqual([]);
      expect(state.sent.filter((m) => m.origin === "open_proposal.adopted")).toEqual([]);
      // The decider reads why, and may still decline; a member without the power is not told who left.
      expect((await page(id, FOUNDER.id)).body.proposal.you).toMatchObject({ mayAdopt: false, mayDecline: true, formerMember: true });
      expect((await page(id, MO.id)).body.proposal.you.formerMember).toBe(false);
      expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, FOUNDER.id)).status).toBe(200);
    });

    it("after a handover nobody adopts at the door, and the page says so plainly", async () => {
      const { id } = await confirmed("handover@example.test");
      await q("INSERT INTO capability_holding (capability, holder_role_id) VALUES ('org.seat', 'village')");
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status).toBe(403);
      const p = (await page(id, FOUNDER.id)).body.proposal;
      expect(p.you).toMatchObject({ mayAdopt: false, mayDecline: false });
      expect(p.door).toEqual({ because: "village-holds-it", words: DECIDE_WORDS.door["village-holds-it"] });
      expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");

      await q("DELETE FROM capability_holding WHERE capability = 'org.seat'");
      state.powerHolders = [];
      expect((await page(id, FOUNDER.id)).body.proposal.door.because).toBe("nobody-holds-it");
      expect((await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id)).status).toBe(403);
    });
  });

  describe("START A CONVERSATION, then the full proposal (the lead, 20 Nov 2026)", () => {
    it("reads as a conversation, is never adopted as it stands, and a decider makes a working link to the full proposal", async () => {
      const before = state.sent.length;
      const sent = await call("POST", "/api/open-proposals", { kind: "conversation", name: "Rowan Field", email: "talk@example.test", why: "Ten years keeping gates.", roles: [{ roleId: gate, note: "" }] }, null);
      expect(sent.status, JSON.stringify(sent.body)).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      const p = (await page(id, FOUNDER.id)).body.proposal;
      expect(p.kind).toBe("conversation");
      expect(p.you).toMatchObject({ mayAdopt: false, mayDecline: true });
      const tried = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(tried.status).toBe(409);
      expect(tried.body.error).toBe("conversation_first");
      expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");
      // A member who does not decide makes no link.
      // D3: the path the page posts to (WayInNote.tsx), so a page naming a door nothing serves fails here.
      expect((await call("POST", fullProposalLinkPath(id), {}, ANA.id)).status).toBe(403);
      const made = await call("POST", fullProposalLinkPath(id), {}, FOUNDER.id);
      expect(made.status, JSON.stringify(made.body)).toBe(200);
      const url = new URL(made.body.url);
      expect(url.origin).toBe(new URL(ORIGIN).origin);
      expect(url.searchParams.get("role")).toBe(gate);
      const token = decodeURIComponent(url.pathname.split("/").pop() as string);
      // The link opens the form for that person, by the hash Admin's links use.
      const form = await call("GET", `/api/open-proposals/form?link=${encodeURIComponent(token)}`, undefined, null);
      expect(form.status).toBe(200);
      expect(form.body.open).toBe(true);
      // Sent through that link and confirmed, the full answers are on the desk, and the conversation is as it was.
      const from = state.sent.length;
      const whole = await call("POST", "/api/open-proposals", { link: token, name: "Rowan Field", email: "talk@example.test", why: "The gate is always shut.", aim: "The gate opens at dawn.", roles: [{ roleId: gate, note: "" }] }, null);
      expect(whole.status, JSON.stringify(whole.body)).toBe(200);
      const confirmMail = state.sent[from];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(confirmMail) }, null)).status).toBe(200);
      const wholeId = confirmMail.idempotencyKey.split(":")[1];
      expect((await page(wholeId, FOUNDER.id)).body.proposal).toMatchObject({ kind: null, you: { mayAdopt: true } });
      expect((await readOpenProposal(pool, wholeId))?.body.aim).toBe("The gate opens at dawn.");
      expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");
      // CONTROL: a full application makes no such link.
      const full = await confirmed("fullapp@example.test");
      expect((await call("POST", fullProposalLinkPath(full.id), {}, FOUNDER.id)).status).toBe(409);
      expect((await page(full.id, FOUNDER.id)).body.proposal.kind).toBeNull();
    });
  });

  describe("adopting, for an address with no account", () => {
    it("records the decision, makes one invitation named after the proposal, and emails it to the address alone", async () => {
      const { id } = await confirmed("newcomer@example.test");
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ success: true, status: "adopted", account: false, invitation: { emailed: true } });
      expect(r.body.decided).toMatch(/^Accepted on \d{1,2} [A-Z][a-z]+ by the founder$/);
      expect(r.body.message).toBe(DECIDE_WORDS.adoptedEmailed(14));
      // The same by name, for a page to say in its reader's language (shared/said.ts).
      expect(r.body.said).toEqual([{ says: "adoptedEmailed", days: 14 }]);
      // QA P4-3: the answer says the letter went, beside the fields it always had.
      expect(r.body.letter).toEqual({ state: "sent" });
      // The adopter never holds the link the email carried (audit, 15 Nov 2026): it proves the applicant's address.
      expect(r.body.invitation.link).toBeNull();
      expect(JSON.stringify(r.body)).not.toContain("/register?invite=");
      expect(linkOf(r.body).startsWith(`${ORIGIN}/register?invite=`)).toBe(true);

      const stored = await readOpenProposal(pool, id);
      expect(stored).toMatchObject({ status: "adopted" });
      expect(stored?.decidedAt).toBeInstanceOf(Date);
      expect(stored?.decision).toEqual({ words: r.body.decided, authority: `org.seat@${founderRole}` });
      const invites = await q("SELECT id, inviter_user_id, used_at FROM member_invites WHERE id = ?", [openInviteId(id)]);
      expect(invites).toEqual([expect.objectContaining({ inviter_user_id: FOUNDER.id, used_at: null })]);

      const mail = state.sent.find((m) => m.origin === "open_proposal.adopted");
      expect(mail).toMatchObject({ kind: "essential", to: { email: "newcomer@example.test", name: "Rowan" }, subject: "Test Village said yes to your proposal" });
      expect(mail?.text).toContain(linkOf(r.body));
      expect(mail?.text).toContain("Your roles start when Season of Roots begins");
      expect(mail?.idempotencyKey).toMatch(new RegExp(`^open-proposal:${id}:adopted:[0-9a-f]{16}$`));

      // The page says it in its reader's language from the key, the day and the role, never the person.
      const page = await call("GET", `/api/governance/open-proposals/${id}`, undefined, FOUNDER.id);
      expect(page.body.proposal).toMatchObject({ stands: "accepted", statusWords: r.body.decided });
      expect(String(page.body.proposal.decidedBy).toLowerCase()).toBe("founder");

      // Decided: a second adopt and a decline are refused, and answers close.
      expect((await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id)).status).toBe(409);
      expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, FOUNDER.id)).status).toBe(409);
      const late = await call("POST", `/api/governance/open-proposals/${id}/consent`, { answer: "consent" }, ANA.id);
      expect(late.status).toBe(409);
      expect(late.body.error).toBe(CONSENT_WORDS.decided);
    });

    it("with email off it says nothing went, and the link is still right there", async () => {
      const { id } = await confirmed("offline@example.test");
      state.answer = { status: "skipped", messageId: null, reason: "not_configured" };
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status).toBe(200);
      expect(r.body.invitation.emailed).toBe(false);
      expect(r.body.message).toBe(DECIDE_WORDS.adoptedNotEmailed("not_set_up"));
      expect(r.body.said).toEqual([{ says: "adoptedNotEmailed", why: "not_set_up" }]);
      // QA P4-3: the answer says the letter did not go, and why.
      expect(r.body.letter).toEqual({ state: "not_sent", why: "not_set_up" });
      expect(linkOf(r.body)).toContain("/register?invite=");
    });

    it("a confirm link replayed after adoption leads to the proposal's page and moves nothing", async () => {
      const { id, token } = await send("replay@example.test");
      expect((await call("POST", "/api/open-proposals/confirm", { token }, null)).status).toBe(200);
      const adopted = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(adopted.status).toBe(200);
      const before = {
        row: await readOpenProposal(pool, id),
        asks: await asksOf(id),
        notices: state.notices.length,
        mail: state.sent.length,
        invites: await q("SELECT id, token_hash, revoked_at FROM member_invites WHERE id = ?", [openInviteId(id)]),
      };
      const replay = await call("POST", "/api/open-proposals/confirm", { token }, null);
      expect([replay.status, replay.body.already]).toEqual([200, true]);
      expect(String(replay.body.statusPath)).toContain(`/application-status/${id}?`);
      // The invitation goes to their address by email, and never comes back through an old link.
      expect(JSON.stringify(replay.body)).not.toMatch(/invite|register/i);
      expect(await readOpenProposal(pool, id)).toEqual(before.row);
      expect(await asksOf(id)).toEqual(before.asks);
      expect(state.notices.length).toBe(before.notices);
      expect(state.sent.length).toBe(before.mail);
      expect(await q("SELECT id, token_hash, revoked_at FROM member_invites WHERE id = ?", [openInviteId(id)])).toEqual(before.invites);
    });

    it("signing up through the invitation makes a Member with the roles waiting for the season's first day", async () => {
      const { id } = await confirmed("arrives@example.test", [gate]);
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      const token = inviteToken(linkOf(r.body));
      // The door both sign-up routes share, in the order they run it.
      const door = makeInviteDoor({ getPool: () => pool, members: usersRepo(pool) });
      const found = await door.resolve(token);
      expect(found).toMatchObject({ ok: true, id: openInviteId(id) });
      const newcomer = "u-arrives";
      const inviter = await door.claim(openInviteId(id), newcomer);
      expect(inviter).toBe(FOUNDER.id);
      await usersRepo(pool).add({ id: newcomer, name: "Rowan Field", email: "arrives@example.test", passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      await door.welcome(inviter as string, newcomer);

      // Rye's ruling: Voice is only for people who signed the membership agreement. Adoption admits nobody;
      // the signed Love Letter does (server/lib/admission.ts).
      expect((await usersRepo(pool).byId(newcomer))?.stageGranted ?? null).not.toBe("member");
      expect((await usersRepo(pool).byId(newcomer))?.membershipGranted ?? false).toBeFalsy();
      const apps = await q("SELECT id, status, seat_ids, term_season_id, adopted_via, adopted_ref, authority_ref, UNIX_TIMESTAMP(starts_at) AS starts_s FROM seat_applications WHERE candidate_user_id = ?", [newcomer]);
      expect(apps).toHaveLength(1);
      expect(apps[0]).toMatchObject({ status: "adopted", term_season_id: "s-next", adopted_via: "holder", adopted_ref: FOUNDER.id, authority_ref: `org.seat@${founderRole}` });
      expect(idsOf(apps[0].seat_ids)).toEqual([gate]);
      expect(Number(apps[0].starts_s) * 1000).toBe(Date.parse("2037-01-01T00:00:00Z"));
      expect(state.notices.some((n) => n.userId === newcomer && n.link === `/role-applications/${apps[0].id}`)).toBe(true);
      expect(state.adminNotices).toEqual([]);

      // The season turn seats them on the first day, as it seats any adopted application.
      const at = new Date("2037-01-01T12:00:00Z");
      await runSeasonTurn({
        getPool: () => pool,
        notify: async () => undefined,
        notifyAdmins: async () => undefined,
        closer: { settle: async () => ({ applied: [], held: null, proposerTold: null }) } as any,
        lapse: () => ({ currentSeasonId: "s-next", cadence: "season_turn" }),
        calendar: () => ({ ...calendar(), currentSeasonId: "s-next" }),
        now: () => at,
      });
      const seated = await q("SELECT org_role_id, season_id FROM org_role_assignments WHERE user_id = ? AND ended_at IS NULL", [newcomer]);
      expect(seated).toEqual([{ org_role_id: gate, season_id: "s-next" }]);
    });

    it("one sign-up places every adopted proposal for that address, once each, and withdraws the other links", async () => {
      const first = await confirmed("twice@example.test", [gate]);
      const second = await confirmed("twice@example.test", [well]);
      const a = await call("POST", `/api/governance/open-proposals/${first.id}/adopt`, {}, FOUNDER.id);
      const b = await call("POST", `/api/governance/open-proposals/${second.id}/adopt`, {}, FOUNDER.id);
      expect([a.status, b.status]).toEqual([200, 200]);
      const door = makeInviteDoor({ getPool: () => pool, members: usersRepo(pool) });
      const newcomer = "u-twice";
      const inviter = await door.claim(openInviteId(first.id), newcomer);
      await usersRepo(pool).add({ id: newcomer, name: "Rowan Field", email: "twice@example.test", passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      await door.welcome(inviter as string, newcomer);

      const placed = async () => q("SELECT seat_ids, status FROM seat_applications WHERE candidate_user_id = ?", [newcomer]);
      const apps = await placed();
      expect(apps.map((x: any) => (idsOf(x.seat_ids) as string[]).join(",")).sort()).toEqual([gate, well].sort());
      expect(apps.every((x: any) => x.status === "adopted")).toBe(true);
      // The other proposal's link no longer opens anything.
      expect((await door.resolve(inviteToken(linkOf(b.body)))).ok).toBe(false);
      // A second welcome places nothing twice.
      await door.welcome(inviter as string, newcomer);
      expect(await placed()).toHaveLength(2);
    });

    it("the seated newcomer's terms read as waiting on them until they align, then in force", async () => {
      const bell = await createOrgRole(pool, { id: "opd-role-bell", name: "Bell Keeper", seats: 1, circleId: "c-land", aim: "Ring the hours." });
      const { id } = await confirmed("bell@example.test", [bell]);
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status).toBe(200);
      const door = makeInviteDoor({ getPool: () => pool, members: usersRepo(pool) });
      const newcomer = "u-bell";
      const inviter = await door.claim(openInviteId(id), newcomer);
      expect(inviter).toBe(FOUNDER.id);
      await usersRepo(pool).add({ id: newcomer, name: "Bea Bell", email: "bell@example.test", passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      await door.welcome(inviter as string, newcomer);
      const at = new Date("2037-01-01T12:00:00Z");
      await runSeasonTurn({
        getPool: () => pool,
        notify: async () => undefined,
        notifyAdmins: async () => undefined,
        closer: { settle: async () => ({ applied: [], held: null, proposerTold: null }) } as any,
        lapse: () => ({ currentSeasonId: "s-next", cadence: "season_turn" }),
        calendar: () => ({ ...calendar(), currentSeasonId: "s-next" }),
        now: () => at,
      });
      const [app] = await q("SELECT id, text_id, text_hash FROM seat_applications WHERE candidate_user_id = ?", [newcomer]);
      expect(await q("SELECT org_role_id FROM org_role_assignments WHERE user_id = ? AND ended_at IS NULL", [newcomer])).toEqual([{ org_role_id: bell }]);
      const read = async () =>
        (await heldTermsFor(pool, [{ applicationId: String(app.id) }], { timezone: "UTC", nameOf: (u) => (u === newcomer ? "Bea Bell" : "Someone"), today: "2037-01-02" })).get(String(app.id))?.alignment;
      // Seated, and the terms wait on the newcomer: the village aligned when it adopted, they have not.
      const before = await read();
      expect(before?.state).toBe("pending");
      expect(before?.parties).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ partyKey: userParty(newcomer), label: "Bea Bell", aligned: false }),
          expect.objectContaining({ partyKey: "village", aligned: true }),
        ]),
      );
      // They align from the application's page; then the terms are in force.
      await recordAlignment(pool, { textId: String(app.text_id), partyKey: userParty(newcomer), userId: newcomer, contentHash: String(app.text_hash), intent: "I hold Bell Keeper on these terms.", method: "click", authorityRef: null });
      expect((await read())?.state).toBe("in-force");
    });

    it("a new invitation replaces one nobody used, and none is made once it was used", async () => {
      const { id } = await confirmed("again@example.test");
      const first = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      const door = makeInviteDoor({ getPool: () => pool, members: usersRepo(pool) });
      expect(await door.resolve(inviteToken(linkOf(first.body)))).toMatchObject({ ok: true });
      const again = await call("POST", `/api/governance/open-proposals/${id}/invitation`, {}, FOUNDER.id);
      expect(again.status, JSON.stringify(again.body)).toBe(200);
      expect(again.body.emailed).toBe(true);
      // Emailed, so the new link is not handed to the adopter either.
      expect(again.body.link).toBeNull();
      expect(linkOf(again.body)).not.toBe(linkOf(first.body));
      expect((await door.resolve(inviteToken(linkOf(first.body)))).ok).toBe(false);
      expect(await door.resolve(inviteToken(linkOf(again.body)))).toMatchObject({ ok: true, id: openInviteId(id) });
      // The new invitation is kept in the applicant's story, with who made it (the row keeps only the latest maker).
      expect(await q("SELECT subject, actor_user_id FROM application_steps WHERE application_ref = ? AND kind = 'reissued'", [id])).toEqual([{ subject: "1", actor_user_id: FOUNDER.id }]);
      // Somebody without the power cannot.
      expect((await call("POST", `/api/governance/open-proposals/${id}/invitation`, {}, ANA.id)).status).toBe(403);
      // Used: there is nothing to replace.
      await door.claim(openInviteId(id), "u-again");
      const used = await call("POST", `/api/governance/open-proposals/${id}/invitation`, {}, FOUNDER.id);
      expect(used.status).toBe(409);
      expect(used.body.error).toBe(DECIDE_WORDS.noInvitation);
    });
  });

  describe("an account that never proved the address is no account to an application (audit, 15 Nov 2026)", () => {
    const PLANTED = { id: "u-planted", name: "Pat Planter", email: "planted-victim@example.test" };

    it("is not placed, cannot read the status or answer terms, and the invited person takes it over at sign-up and is placed", async () => {
      // Somebody signed up at the applicant's address first: a session at once, the address never proved.
      await usersRepo(pool).add({ id: PLANTED.id, name: PLANTED.name, email: PLANTED.email, passwordHash: "planted-hash", tokenVersion: 3, paths: [] } as any);
      const { id } = await confirmed(PLANTED.email, [gate]);

      // The application does not belong to the planted account: no status, no terms.
      expect((await call("GET", `/api/governance/applications/${id}/status`, undefined, PLANTED.id)).status).toBe(404);
      expect((await call("POST", `/api/governance/applications/${id}/terms`, { replies: {} }, PLANTED.id)).status).toBe(404);

      // Nor through the new-invitation door (#1357): it opens only by the status link that went to the mailbox.
      expect((await call("POST", `/api/application-status/${id}/new-invitation`, {}, PLANTED.id)).status).toBe(404);

      // Adopting goes the invitation's way: nothing is placed on the planted account.
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ account: false, invitation: { emailed: true, link: null } });
      expect(await q("SELECT id FROM seat_applications WHERE candidate_user_id = ?", [PLANTED.id])).toEqual([]);

      // The person who reads the mailbox opens the link and signs up at their own address: they take the row over.
      const token = inviteToken(linkOf(r.body));
      const door = makeInviteDoor({ getPool: () => pool, members: usersRepo(pool) });
      const signUp = express();
      signUp.use(express.json());
      registerSignUp(signUp, {
        overLimit: async () => false,
        clientIp: () => "203.0.113.9",
        members: usersRepo(pool),
        hashPassword: async (pw: string) => `hashed:${pw}`,
        makeHandle: async () => "rowan-field",
        joined: async () => undefined,
        encodeToken: (u: string, _e: string, v?: number) => `t:${u}:${v ?? 0}`,
        publicUser: (m: any) => ({ id: m.id }),
        invites: door,
        sendVerification: async () => undefined,
        endReachAround: (_id: string, change: () => Promise<any>) => change(),
      } as any);
      const srv = http.createServer(signUp);
      await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
      try {
        const port = (srv.address() as { port: number }).port;
        const made = await fetch(`http://127.0.0.1:${port}/api/auth/register`, { // module-review-ok: a test calling its own local server, never an outside host
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: "Rowan Field", email: PLANTED.email, password: "the real person's passphrase", paths: ["steward"], invite: token }),
        });
        const body = (await made.json()) as any;
        expect(made.status, JSON.stringify(body)).toBe(200);
        expect(body).toMatchObject({ success: true, tookOver: true, user: { id: PLANTED.id }, token: `t:${PLANTED.id}:4` });
      } finally {
        await new Promise<void>((resolve) => srv.close(() => resolve()));
      }
      const row: any = await usersRepo(pool).byId(PLANTED.id);
      // The planted password and every session it minted are gone; the address is proved now.
      expect(row.passwordHash).toBe("hashed:the real person's passphrase");
      expect(row.emailVerifiedAt).toEqual(expect.any(String));
      expect(Number(row.tokenVersion)).toBe(4);
      // And the place the village decided on is made for the person who arrived.
      const apps = await q("SELECT status, seat_ids FROM seat_applications WHERE candidate_user_id = ?", [PLANTED.id]);
      expect(apps).toHaveLength(1);
      expect(apps[0].status).toBe("adopted");
      expect(idsOf(apps[0].seat_ids)).toEqual([gate]);
    });

    it("an ACCEPTED member with no proof on record (every member from before 0304) is the applicant: placed, the password untouched", async () => {
      const MEMBER = { id: "u-old-member", name: "Olive Older", email: "old-member@example.test" };
      await usersRepo(pool).add({ id: MEMBER.id, name: MEMBER.name, email: MEMBER.email, passwordHash: "their-own-hash", tokenVersion: 5, paths: [] } as any);
      await usersRepo(pool).update(MEMBER.id, (u: any) => {
        u.membershipGranted = true;
      });
      const { id } = await confirmed(MEMBER.email, [gate]);
      expect((await call("GET", `/api/governance/applications/${id}/status`, undefined, MEMBER.id)).status).toBe(200);
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ account: true, invitation: null });
      expect(await q("SELECT status FROM seat_applications WHERE candidate_user_id = ?", [MEMBER.id])).toEqual([{ status: "adopted" }]);
      expect(await q("SELECT id FROM member_invites WHERE id = ?", [openInviteId(id)])).toEqual([]);
      const row: any = await usersRepo(pool).byId(MEMBER.id);
      expect(row.passwordHash).toBe("their-own-hash");
      expect(Number(row.tokenVersion)).toBe(5);
    });

    it("a seat holder with no proof and no admission on record is an accepted member too", async () => {
      const SEATED = { id: "u-seated-only", name: "Sid Seated", email: "seated-only@example.test" };
      await usersRepo(pool).add({ id: SEATED.id, name: SEATED.name, email: SEATED.email, passwordHash: "their-own-hash", paths: [] } as any);
      await seatHolder(pool, well, { userId: SEATED.id, seasonId: "s-now", termEndsAt: new Date("2036-12-01T00:00:00Z") });
      const { id } = await confirmed(SEATED.email, [gate]);
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ account: true, invitation: null });
      expect(((await usersRepo(pool).byId(SEATED.id)) as any).passwordHash).toBe("their-own-hash");
    });

    it("CONTROL: the same account once it proved the address is the applicant, and is placed with no invitation", async () => {
      const PROVEN = { id: "u-proven", name: "PruVen", email: "proven-applicant@example.test" };
      await usersRepo(pool).add({ id: PROVEN.id, name: PROVEN.name, email: PROVEN.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      const { id } = await confirmed(PROVEN.email, [gate]);
      expect((await call("GET", `/api/governance/applications/${id}/status`, undefined, PROVEN.id)).status).toBe(200);
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ account: true, invitation: null });
      expect(await q("SELECT status FROM seat_applications WHERE candidate_user_id = ?", [PROVEN.id])).toEqual([{ status: "adopted" }]);
    });
  });

  describe("adopting, for an address with an account", () => {
    it("a kept application whose address has an account is never adopted onto it while the address is not confirmed (Rye, 14 Nov 2026)", async () => {
      state.answer = { status: "failed", messageId: null };
      const r = await call("POST", "/api/open-proposals", {
        name: KEPT.name,
        email: KEPT.email,
        roles: [{ roleId: well, note: "I keep wells." }],
        why: "I live up the road and the well needs care.",
        aim: "The well runs clean all season.",
      }, null);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.kept).toBe(true);
      const id = state.sent[state.sent.length - 1].idempotencyKey.split(":")[1];
      state.answer = { status: "sent", messageId: "m-1" };
      // The page says so to whoever reads it, and what it means for the account.
      const shown = await page(id, FOUNDER.id);
      expect(shown.body.proposal.addressUnconfirmed).toEqual({ words: OPEN_WORDS.addressUnconfirmed, account: OPEN_WORDS.addressUnconfirmedAccount });
      expect(shown.body.proposal.you.mayAdopt).toBe(false);
      // With a buddy picked (QA pass 2): a refused adoption saves nothing, the buddy included.
      const adopt = await call("POST", `/api/governance/open-proposals/${id}/adopt`, { buddyUserId: ANA.id }, FOUNDER.id);
      expect(adopt.status).toBe(409);
      expect(adopt.body).toEqual({ error: "address_unconfirmed", message: OPEN_WORDS.addressUnconfirmedAccount });
      expect(await (await import("../repos/openProposals")).buddyOf(pool, id)).toBeNull();
      expect(await q("SELECT id FROM seat_applications WHERE candidate_user_id = ?", [KEPT.id])).toEqual([]);
      expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");
      // Nor is the account made the review's applicant, or told in its bell (security sweep, 14 Nov 2026):
      // anyone can type anyone's address, so an unconfirmed match proves nothing.
      const [step] = await q("SELECT detail_json FROM application_steps WHERE application_ref = ? AND kind = 'confirmed'", [id]);
      const detail = typeof step.detail_json === "string" ? JSON.parse(step.detail_json) : step.detail_json;
      expect(detail.applicantUserId).toBeNull();
      expect(state.notices.filter((n: any) => n.userId === KEPT.id)).toEqual([]);
    });

    it("somebody who holds the role now on paid terms is asked about, on the page and at the door, before anything is written (23 Dec 2026)", async () => {
      await q("INSERT INTO module_settings (module_id, lifecycle) VALUES ('moon-review', 'members')"); // module-review-ok: switching End of Moon on and off in the scratch schema this suite provisioned
      await loadModuleSettings(pool);
      try {
        const spring = await createOrgRole(pool, { id: "opd-role-spring", name: "Spring Keeper", seats: 4, circleId: "c-land" });
        // Rowan holds it now, on an agreement in force that the member door's own writer made.
        const at = new Date();
        const made = await prepareApplication({
          candidateUserId: HAS.id, proposedBy: HAS.id, startsAt: null, startsNoEarlierThan: at, seatNames: ["Spring Keeper"], calendar: calendar(), now: at, supersedes: null,
          input: { seatIds: [spring], note: null, deliverables: null, supersedesId: null, answers: null, settings: { v: 1, pay: { kind: "fixed", currency: "XTS", amountMinor: 4321000, per: "moon" } } as any },
        });
        if (!made.ok) throw new Error(JSON.stringify(made.body));
        await inApplicationTransaction(pool, (conn) => writeApplicationOn(conn, made.app, "awaiting-holder", { candidateAligns: true }));
        const held = await adoptApplication(pool, made.app.row.id, ["awaiting-holder"], { via: "holder", ref: FOUNDER.id, authority: "org.seat@founder" }, { now: at, lapse: { currentSeasonId: "s-now", cadence: "season_turn", now: at } as any, calendar: calendar() });
        expect(held.outcome.kind).toBe("seated");
        await q("UPDATE org_role_assignments SET started_at = started_at - INTERVAL 75 DAY WHERE application_id = ?", [made.app.row.id]);

        const { id } = await confirmed(HAS.email, [spring]);
        // The new agreement begins with the season to come, which is not the first day of a moon.
        const shown = (await page(id, FOUNDER.id)).body.proposal.beforeAdopt.renewal;
        expect(shown).toMatchObject({ name: "Rowan", roles: ["Spring Keeper"], today: false, endsOn: "2037-01-01" });
        const asked = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
        expect([asked.status, asked.body.error, asked.body.message], JSON.stringify(asked.body)).toEqual([409, "renewal_leaves_days_off", `${renewalQuestion(shown)} Reload this page to accept anyway.`]);
        expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");
        expect(await q("SELECT id FROM seat_applications WHERE candidate_user_id = ? AND id <> ?", [HAS.id, made.app.row.id])).toEqual([]);
        const on = await call("POST", `/api/governance/open-proposals/${id}/adopt`, { confirmRenewal: true }, FOUNDER.id);
        expect([on.status, on.body.status], JSON.stringify(on.body)).toEqual([200, "adopted"]);
      } finally {
        await q("DELETE FROM module_settings WHERE module_id = 'moon-review'"); // module-review-ok: switching End of Moon on and off in the scratch schema this suite provisioned
        await loadModuleSettings(pool);
        // The tests below count what Rowan has.
        await q("DELETE FROM org_role_assignments WHERE org_role_id = 'opd-role-spring'");
        await q("DELETE FROM seat_applications WHERE candidate_user_id = ?", [HAS.id]);
      }
    });

    it("an adoption whose place could not be made leaves no decision for the applicant's page to read, and a later one is the decision", async () => {
      const field = await createOrgRole(pool, { id: "opd-role-field", name: "Field Keeper", seats: 4, circleId: "c-land" });
      // An application of theirs for the same role already waits, so the place cannot be made.
      const at = new Date();
      const made = await prepareApplication({
        candidateUserId: HAS.id, proposedBy: HAS.id, startsAt: null, startsNoEarlierThan: at, seatNames: ["Field Keeper"], calendar: calendar(), now: at, supersedes: null,
        input: { seatIds: [field], note: null, deliverables: null, supersedesId: null, answers: null, settings: { v: 1, pay: { kind: "fixed", currency: "XTS", amountMinor: 4321000, per: "moon" } } as any },
      });
      if (!made.ok) throw new Error(JSON.stringify(made.body));
      await inApplicationTransaction(pool, (conn) => writeApplicationOn(conn, made.app, "awaiting-holder", { candidateAligns: true }));
      const decidedSteps = (ref: string) => q("SELECT JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.how')) AS how FROM application_steps WHERE application_ref = ? AND kind = 'decided'", [ref]);
      try {
        const { id } = await confirmed(HAS.email, [field]);
        const tried = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
        expect([tried.status, tried.body.error]).toEqual([409, DECIDE_WORDS.pending]);
        expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");
        expect(await decidedSteps(id)).toEqual([]);
        // CONTROL: once nothing waits, the same press decides, and the step says so.
        await q("DELETE FROM seat_applications WHERE id = ?", [made.app.row.id]);
        const on = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
        expect(on.status, JSON.stringify(on.body)).toBe(200);
        expect(await decidedSteps(id)).toEqual([{ how: "adopted" }]);
      } finally {
        // The tests below count what Rowan has.
        await q("DELETE FROM org_role_assignments WHERE org_role_id = 'opd-role-field'");
        await q("DELETE FROM seat_applications WHERE candidate_user_id = ?", [HAS.id]);
      }
    });

    it("gives it the roles for the target season, with no invitation, and admits nobody before the Love Letter", async () => {
      const { id } = await confirmed(HAS.email, [well]);
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ success: true, status: "adopted", account: true, invitation: null });
      expect(r.body.message).toBe(`${DECIDE_WORDS.adoptedAccount} ${DECIDE_WORDS.accountTold}`);
      expect(r.body.said).toEqual([{ says: "adoptedAccount" }, { says: "accountTold" }]);
      expect(await q("SELECT id FROM member_invites WHERE id = ?", [openInviteId(id)])).toEqual([]);
      expect((await usersRepo(pool).byId(HAS.id))?.stageGranted ?? null).not.toBe("member");
      expect(state.stageEvents).toEqual([]);
      const apps = await q("SELECT status, seat_ids, term_season_id, adopted_ref FROM seat_applications WHERE candidate_user_id = ?", [HAS.id]);
      expect(apps).toEqual([expect.objectContaining({ status: "adopted", term_season_id: "s-next", adopted_ref: FOUNDER.id })]);
      expect(idsOf(apps[0].seat_ids)).toEqual([well]);
      const mail = state.sent.find((m) => m.origin === "open_proposal.adopted");
      expect(mail?.text).toContain(`${ORIGIN}/profile`);
      expect(mail?.text).not.toContain("invite");
      // The letter says what comes before seating and voting.
      expect(mail?.text).toContain(`${ORIGIN}/love-letter`);
    });

    it("adopts one agreement per role when they proposed for several roles, each at its own commitment (the lead, 17 Nov 2026)", async () => {
      const before = state.sent.length;
      const sent = await call("POST", "/api/open-proposals", {
        name: TWO.name,
        email: TWO.email,
        roles: [{ roleId: well, note: "" }, { roleId: gate, note: "", commitmentPct: 40, payAsk: { kind: "negotiate" } }],
        why: "I keep the well and I can open the gate too.",
        aim: "Water and a way in.",
      }, null);
      expect(sent.status, JSON.stringify(sent.body)).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      // The deciders read each role on its own terms.
      const shown = await page(id, FOUNDER.id);
      const review = shown.body.proposal.commitment;
      expect(review.roles.map((r: any) => [r.roleId, r.own?.pct ?? null])).toEqual([[well, null], [gate, 40]]);
      expect(review.roles[1].own.ask).toEqual({ kind: "negotiate" });
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.applications).toHaveLength(2);
      const apps = await q("SELECT id, status, seat_ids, settings_json FROM seat_applications WHERE candidate_user_id = ? ORDER BY created_at, id", [TWO.id]);
      expect(apps.map((a: any) => a.status)).toEqual(["adopted", "adopted"]);
      const byRole = new Map(apps.map((a: any) => [(idsOf(a.seat_ids) as string[]).join(","), typeof a.settings_json === "string" ? JSON.parse(a.settings_json) : a.settings_json]));
      expect(Array.from(byRole.keys()).sort()).toEqual([gate, well].sort());
      // CONTROL: each agreement carries its own role's commitment, never the other's.
      expect(byRole.get(gate)?.clocks).toEqual({ commitmentPct: 40 });
      expect(byRole.get(well)?.clocks).toBeUndefined();
    });

    it("counters one role's commitment on its own: the applicant is asked, adopting warns until they answer, and that role signs the countered figure (the lead, 18 Nov 2026)", async () => {
      const before = state.sent.length;
      const sent = await call("POST", "/api/open-proposals", {
        name: CTR.name,
        email: CTR.email,
        roles: [{ roleId: well, note: "" }, { roleId: gate, note: "", commitmentPct: 40 }],
        why: "Two roles, one person.",
        aim: "Water and a way in.",
      }, null);
      expect(sent.status, JSON.stringify(sent.body)).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      const shown = await page(id, FOUNDER.id);
      const rev = shown.body.proposal.offer.revision;
      expect(shown.body.proposal.offer.roles.map((r: any) => [r.roleId, r.first, r.theirCommitment])).toEqual([[well, true, null], [gate, false, 40]]);
      // The first role's commitment is countered with the rest of the terms, never here.
      expect((await call("POST", `/api/governance/open-proposals/${id}/terms`, { expectedRevision: rev, roles: [{ roleId: well, commitmentPct: 50 }] }, FOUNDER.id)).status).toBe(400);
      const saved = await call("POST", `/api/governance/open-proposals/${id}/terms`, { expectedRevision: rev, roles: [{ roleId: gate, commitmentPct: 60 }] }, FOUNDER.id);
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      expect(saved.body.offer.roles[1]).toMatchObject({ roleId: gate, ourCommitment: 60, commitmentChanged: true, commitmentState: "waiting" });
      expect(saved.body.offer.revision).toBe(rev + 1);
      // A stale save is refused: the version covers the roles' revisions too.
      expect((await call("POST", `/api/governance/open-proposals/${id}/terms`, { expectedRevision: rev, roles: [{ roleId: gate, commitmentPct: 70 }] }, FOUNDER.id)).status).toBe(409);
      const warned = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(warned.status).toBe(409);
      expect(warned.body.settings).toContain("Commitment for Gate Keeper");
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, { confirmOpenTalks: true }, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const apps = await q("SELECT seat_ids, settings_json FROM seat_applications WHERE candidate_user_id = ?", [CTR.id]);
      const gateApp = apps.find((a: any) => (idsOf(a.seat_ids) as string[]).includes(gate));
      const settings = typeof gateApp.settings_json === "string" ? JSON.parse(gateApp.settings_json) : gateApp.settings_json;
      expect(settings.clocks).toEqual({ commitmentPct: 60 });
    });

    it("never lowers a stage granted above Member", async () => {
      const { id } = await confirmed(HIGH.email, [gate]);
      expect((await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id)).status).toBe(200);
      expect((await usersRepo(pool).byId(HIGH.id))?.stageGranted).toBe("co-creator");
    });
  });

  describe("a proposal for this moon (Rye, 9 Nov 2026)", () => {
    it("is adopted into this season, starting now, with its term ending on the moon's last day", async () => {
      state.viewer = FOUNDER.id;
      expect((await call("PUT", "/api/admin/open-proposals/settings", { term: "moon" }, FOUNDER.id)).status).toBe(200);
      try {
        const moon = moonTermFor(new Date(), activeClock(), "UTC");
        const MOONER = { id: "u-mooner", email: "mooner@example.test" };
        await usersRepo(pool).add({ id: MOONER.id, name: "Mo Oner", email: MOONER.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
        const { id } = await confirmed(MOONER.email, [gate]);
        const before = Date.now();
        const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        const apps = await q("SELECT status, term_season_id, UNIX_TIMESTAMP(starts_at) AS starts_s, DATE_FORMAT(term_ends_at, '%Y-%m-%d') AS ends_on FROM seat_applications WHERE candidate_user_id = ? ORDER BY created_at DESC", [MOONER.id]);
        expect(apps[0]).toMatchObject({ status: "adopted", term_season_id: "s-now" });
        // Starts at adoption (never before the moon's first day), not on next season's first day.
        expect(Number(apps[0].starts_s) * 1000).toBeGreaterThanOrEqual(Math.floor(before / 1000) * 1000 - 1000);
        expect(Number(apps[0].starts_s) * 1000).toBeLessThan(Date.now() + 60_000);
        expect(apps[0].ends_on).toBe(moon.endsOn);
        const mail = state.sent.find((m) => m.origin === "open_proposal.adopted");
        expect(mail?.text).toContain("this moon");
        expect(mail?.text).not.toContain("next season");
        // The role runs from the day it was adopted, never from the moon's first day when that is already past (verify B153).
        const today = civilDateKey(new Date(before), "UTC");
        const adoptedOn = today > moon.startsOn ? today : moon.startsOn;
        expect(roleStartsOn(moon.startsOn, today)).toBe(adoptedOn);
        expect(mail?.text).toContain(`Your roles run from ${wordsIn("en").day(adoptedOn)} to the next new moon`);
      } finally {
        await call("PUT", "/api/admin/open-proposals/settings", { term: "season" }, FOUNDER.id);
      }
    });
  });

  describe("the applicant's own card (Rye, 9 Nov 2026)", () => {
    it("is on the page for the decider, and becomes the role application's own words on adoption", async () => {
      const CARDED = { id: "u-carded", email: "carded@example.test" };
      await usersRepo(pool).add({ id: CARDED.id, name: "Cara Ded", email: CARDED.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      const before = state.sent.length;
      const r = await call("POST", "/api/open-proposals", {
        name: "Cara Ded",
        email: CARDED.email,
        roles: [{ roleId: well, note: "" }],
        why: "I know wells.",
        aim: "Clean water all season.",
        card: { roles: [{ roleId: well, moves: [], firstMoon: [{ quest: "Test the water", doneWhen: "the lab says it is clean" }] }], serves: [], commitmentPct: 70, agreed: { loveLetter: true, nda: true }, terms: { answers: { term: { choice: "talk", note: "Could the rate be per moon?" } } } },
      }, null);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const mail = state.sent[before];
      const ok = await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null);
      expect(ok.status).toBe(200);
      const id = mail.idempotencyKey.split(":")[1];
      const seen = await page(id, FOUNDER.id);
      expect(seen.body.proposal.card.roles[0].firstMoon[0]).toEqual({ quest: "Test the water", doneWhen: "the lab says it is clean" });
      expect(Array.isArray(seen.body.proposal.roles[0].accountabilities)).toBe(true);
      const adopted = await call("POST", `/api/governance/open-proposals/${id}/adopt`, { confirmOpenTalks: true }, FOUNDER.id); expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
      const apps = await q("SELECT deliverables, answers FROM seat_applications WHERE candidate_user_id = ?", [CARDED.id]);
      expect(String(apps[0].deliverables)).toContain("Clean water all season.");
      // Verify item 7: the aim rides on the application's answers too, so the adopted card reads it.
      const stored = typeof apps[0].answers === "string" ? JSON.parse(apps[0].answers) : apps[0].answers;
      expect(stored.aim).toBe("Clean water all season.");
      expect(String(apps[0].deliverables)).toContain("Goal: Test the water: done when the lab says it is clean");
      expect(String(apps[0].deliverables)).toContain("Commitment: 70%");
      expect(String(apps[0].deliverables)).toContain("Wants to talk about the terms: Term: Could the rate be per moon?");
    });
  });

  describe("declining", () => {
    it("sets decided_at so the tidy job finds it, sends a kind no, and closes the answers", async () => {
      const { id } = await confirmed("nothanks@example.test");
      const r = await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, FOUNDER.id);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ success: true, status: "declined", emailed: true, message: DECIDE_WORDS.declinedEmailed, said: [{ says: "declinedEmailed" }], letter: { state: "sent" } });
      const stored = await readOpenProposal(pool, id);
      expect(stored?.status).toBe("declined");
      expect(stored?.decidedAt).toBeInstanceOf(Date);
      const mail = state.sent.find((m) => m.origin === "open_proposal.declined");
      expect(mail).toMatchObject({ kind: "essential", idempotencyKey: `open-proposal:${id}:declined`, to: { email: "nothanks@example.test" } });
      expect(mail?.text).toContain("We're not offering you this role this time.");
      expect(await q("SELECT id FROM member_invites WHERE id = ?", [openInviteId(id)])).toEqual([]);
      expect((await call("POST", `/api/governance/open-proposals/${id}/consent`, { answer: "consent" }, ANA.id)).status).toBe(409);
      expect((await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id)).status).toBe(409);

      // 90 days on, the tidy job takes the name and address off.
      await tidyOpenProposals(pool, new Date(Date.now() + 91 * 24 * 60 * 60_000));
      expect(await readOpenProposal(pool, id)).toMatchObject({ status: "declined", name: null, email: null });
    });

    // THE THREE LINES WIN (the lead, 11 Dec 2026, over the 20 Nov ruling, idea 20). Control: let the extra lines replace
    // the three again in declinedLetter, and "Come and meet us" below fails.
    it("the kind no always says the three ways to stay connected, then only the village's next steps they do not name: quests and the seeder path", async () => {
      const { id } = await confirmed("nextsteps@example.test");
      // Nothing goes until a person declines.
      expect(state.sent.filter((m) => m.origin === "open_proposal.declined")).toEqual([]);
      const r = await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, FOUNDER.id);
      expect(r.status).toBe(200);
      const mail = state.sent.find((m) => m.origin === "open_proposal.declined")!;
      expect(mail.text).toContain("We'd truly love to stay connected:");
      expect(mail.text).toContain("- Come and meet us.");
      expect(mail.text).toContain("- Keep an eye on new roles.");
      expect(mail.text).toContain("- Explore our ventures.");
      // The waitlist line and its intro would repeat the roles line: left out.
      expect(mail.text).not.toContain("Other roles are coming soon");
      expect(mail.text).not.toContain("here are three ways in");
      // The extra lines come after the three, in the same list.
      expect(mail.text.indexOf("Become a Founding Seeder")).toBeGreaterThan(mail.text.indexOf("- Explore our ventures."));
      expect(mail.text).toContain(`${ORIGIN}/quests`);
      expect(mail.text).toContain("Become a Founding Seeder");
      expect(mail.text).toContain(`${ORIGIN}/resident`);
      // Each way in is named once: the come-and-play block leaves out the cards the next steps already say.
      expect(mail.html.split(`href="${ORIGIN}/quests"`).length - 1).toBe(1);
    });

    it("the village's own words replace the defaults, and turning the block off sends the letter without it", async () => {
      await q("INSERT INTO game_variables (config_key, value) VALUES ('org.decline_next_steps_quests', 'Try a quest this week:') ON DUPLICATE KEY UPDATE value = VALUES(value)");
      await loadVariables(pool);
      const own = await confirmed("ownwords@example.test");
      await call("POST", `/api/governance/open-proposals/${own.id}/decline`, {}, FOUNDER.id);
      const withOwn = state.sent.find((m) => m.idempotencyKey === `open-proposal:${own.id}:declined`)!;
      expect(withOwn.text).toContain("Try a quest this week:");
      expect(withOwn.text).not.toContain("Quests anyone can take today:");
      await q("INSERT INTO game_variables (config_key, value) VALUES ('org.decline_next_steps_on', 'false') ON DUPLICATE KEY UPDATE value = VALUES(value)");
      await loadVariables(pool);
      const off = await confirmed("blockoff@example.test");
      await call("POST", `/api/governance/open-proposals/${off.id}/decline`, {}, FOUNDER.id);
      const without = state.sent.find((m) => m.idempotencyKey === `open-proposal:${off.id}:declined`)!;
      expect(without.text).not.toContain("Become a Founding Seeder");
      expect(without.text).toContain("- Come and meet us.");
      expect(without.text).toContain("We're not offering you this role this time.");
      await q("DELETE FROM game_variables WHERE config_key IN ('org.decline_next_steps_quests', 'org.decline_next_steps_on')");
      await loadVariables(pool);
    });

    it("with email off it says nothing went", async () => {
      const { id } = await confirmed("quietno@example.test");
      state.answer = { status: "skipped", messageId: null, reason: "not_configured" };
      const r = await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, FOUNDER.id);
      expect(r.body).toMatchObject({ emailed: false, message: DECIDE_WORDS.declinedNotEmailed("not_set_up"), said: [{ says: "declinedNotEmailed", why: "not_set_up" }], letter: { state: "not_sent", why: "not_set_up" } });
    });
  });

  describe("the messages a proposal's person reads", () => {
    it("the invitation says what to do next, has a button, goes once on adoption, and Admin shows when", async () => {
      const { id } = await confirmed("invite-me@example.test");
      state.sent.length = 0;
      const r = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect(r.status).toBe(200);
      const invites = state.sent.filter((m) => m.origin === "open_proposal.adopted");
      expect(invites).toHaveLength(1);
      expect(invites[0].to.email).toBe("invite-me@example.test");
      expect(invites[0].html).toContain(`<a href="${linkOf(r.body)}"`);
      expect(invites[0].html).toContain("Create your profile");
      expect(invites[0].text).toContain("Then check your profile. Your tasks appear there once your role starts, and it is where we run our sessions and track our work together.");
      // A retried adoption is refused and sends nothing more.
      expect((await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id)).status).toBe(409);
      expect(state.sent.filter((m) => m.origin === "open_proposal.adopted")).toHaveLength(1);
      // Admin shows that it went and when.
      const shown = await page(id, FOUNDER.id);
      expect(shown.body.proposal.invitation).toMatchObject({ state: "open", emailed: true });
      expect(Date.now() - new Date(shown.body.proposal.invitation.sentAt).getTime()).toBeLessThan(60_000);
      // Send again: one new email, a new time.
      const again = await call("POST", `/api/governance/open-proposals/${id}/invitation`, {}, FOUNDER.id);
      expect(again.status).toBe(200);
      expect(state.sent.filter((m) => m.origin === "open_proposal.adopted")).toHaveLength(2);
    });

    it("an email that did not go is recorded as not sent", async () => {
      const { id } = await confirmed("no-mail@example.test");
      state.answer = { status: "skipped", messageId: null, reason: "not_configured" };
      await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect((await page(id, FOUNDER.id)).body.proposal.invitation).toMatchObject({ state: "open", emailed: false });
    });

    it("the kind no thanks them, points to a quest, the open roles and next season, and goes once", async () => {
      const { id } = await confirmed("kind-no@example.test");
      state.sent.length = 0;
      expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, FOUNDER.id)).status).toBe(200);
      expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, FOUNDER.id)).status).toBe(409);
      const no = state.sent.filter((m) => m.origin === "open_proposal.declined");
      expect(no).toHaveLength(1);
      expect(no[0].text).toContain("Thank you for proposing");
      expect(no[0].text).toContain(`${ORIGIN}/quests`);
      expect(no[0].text).toContain(`${ORIGIN}/roles`);
      expect(no[0].text).toMatch(/welcome to propose again/);
      // The retention rule still holds: the address is gone 90 days on.
      await tidyOpenProposals(pool, new Date(Date.now() + 91 * 24 * 60 * 60_000));
      expect(await readOpenProposal(pool, id)).toMatchObject({ status: "declined", name: null, email: null });
    });

    it("an address with an account reads the no on its profile, once", async () => {
      const { id } = await confirmed(HIGH.email);
      state.notices.length = 0;
      await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, FOUNDER.id);
      const bell = state.notices.filter((n) => n.type === "applicant_update");
      expect(bell).toHaveLength(1);
      expect(bell[0]).toMatchObject({ userId: HIGH.id, dedupeKey: `op:${id}:update:declined:${HIGH.id}` });
    });

    it("the account an invitation makes finds the earlier updates on its profile", async () => {
      const { id } = await confirmed("arrives2@example.test");
      await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      state.notices.length = 0;
      const door = makeInviteDoor({ getPool: () => pool, members: usersRepo(pool) });
      const inviter = await door.claim(openInviteId(id), "u-arrives2");
      await usersRepo(pool).add({ id: "u-arrives2", name: "Rowan Field", email: "arrives2@example.test", passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      await door.welcome(inviter as string, "u-arrives2");
      const bell = state.notices.filter((n) => n.type === "applicant_update" && n.userId === "u-arrives2");
      expect(bell.map((n) => n.dedupeKey).sort()).toEqual([`op:${id}:update:adopted:u-arrives2`, `op:${id}:update:confirmed:u-arrives2`, `op:${id}:update:consent:u-arrives2`]);
      expect(bell.find((n) => n.dedupeKey.includes(":adopted:"))?.body).toContain("Your tasks appear there once your role starts");
    });
  });

  describe("retention", () => {
    it("the tidy job takes the name and address off an adopted proposal nobody arrived for, 90 days on, and keeps the rest", async () => {
      const adopt = async (email: string, roles: string[]) => {
        const p = await confirmed(email, roles);
        const r = await call("POST", `/api/governance/open-proposals/${p.id}/adopt`, {}, FOUNDER.id);
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        return p.id;
      };
      const never = await adopt("never@example.test", [gate]);
      const came = await adopt("came@example.test", [gate]);
      // Somebody arrived through it: the link was used.
      await makeInviteDoor({ getPool: () => pool, members: usersRepo(pool) }).claim(openInviteId(came), "u-came");
      // An address with an account here: placed at once, no invitation.
      const account = await adopt(MO.email, [well]);
      const recent = await adopt("recent-yes@example.test", [gate]);
      const old = new Date(Date.now() - 91 * 24 * 60 * 60_000);
      await q("UPDATE open_role_proposals SET decided_at = ? WHERE id IN (?, ?, ?)", [old, never, came, account]);

      await tidyOpenProposals(pool, new Date());
      expect(await readOpenProposal(pool, never)).toMatchObject({ status: "adopted", name: null, email: null });
      expect(await readOpenProposal(pool, came)).toMatchObject({ name: "Rowan Field", email: "came@example.test" });
      expect(await readOpenProposal(pool, account)).toMatchObject({ name: "Rowan Field", email: MO.email });
      expect(await readOpenProposal(pool, recent)).toMatchObject({ name: "Rowan Field", email: "recent-yes@example.test" });
      // The decision record stays: it names a role, never a person.
      expect((await readOpenProposal(pool, never))?.decision.words).toMatch(/^Accepted on /);
    });
  });

  describe("the task board", () => {
    it("an asked holder has a consent row until they answer, the decider an adopt row until it is decided", async () => {
      const { id } = await confirmed("board@example.test", [gate]);
      const deps = { pool, firstName: (n: string) => n.split(/\s+/)[0] ?? "", timezone: "UTC", now: new Date() };
      const rule = whoMayPutHandToVillage(false, [FOUNDER.id]);
      const ana = (await openProposalsWaitingOn(deps, rule, ANA.id)).filter((r) => r.id === id);
      expect(ana).toEqual([expect.objectContaining({ id, ask: "consent", roles: ["Gate Keeper"], circles: ["Land Circle"], proposer: "Rowan" })]);
      expect(ana[0].closesOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect((await openProposalsWaitingOn(deps, rule, FOUNDER.id)).filter((r) => r.id === id)).toEqual([expect.objectContaining({ id, ask: "adopt" })]);
      expect((await openProposalsWaitingOn(deps, rule, MO.id)).filter((r) => r.id === id)).toEqual([]);

      await call("POST", `/api/governance/open-proposals/${id}/consent`, { answer: "consent" }, ANA.id);
      expect((await openProposalsWaitingOn(deps, rule, ANA.id)).filter((r) => r.id === id)).toEqual([]);
      await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
      expect((await openProposalsWaitingOn(deps, rule, FOUNDER.id)).filter((r) => r.id === id)).toEqual([]);
    });
  });
  describe("the applicant's language and a decider's note (messages 2)", () => {
    /** Like `send`, with the language the page chose and the browser's header, and the status link read back from the confirmation. */
    const proposeIn = async (email: string, opts: { locale?: string; acceptLanguage?: string } = {}) => {
      const before = state.sent.length;
      const res = await fetch(`${base}/api/open-proposals`, { // module-review-ok: a test calling its own local server, never an outside host
        method: "POST",
        headers: { "content-type": "application/json", ...(opts.acceptLanguage ? { "accept-language": opts.acceptLanguage } : {}) },
        body: JSON.stringify({
          name: "Rowan Field",
          email,
          roles: [{ roleId: gate, note: "I open gates for a living." }],
          why: "I live up the road and the gate is always shut.",
          aim: "The gate opens at dawn every day.",
          ...(opts.locale ? { locale: opts.locale } : {}),
        }),
      });
      expect(res.status).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      const stored = await readOpenProposal(pool, id);
      return { id, mail, token: tokenOf(mail), locale: stored?.body.locale };
    };
    const confirmIt = async (token: string) => {
      const ok = await call("POST", "/api/open-proposals/confirm", { token }, null);
      expect(ok.status).toBe(200);
      return String(ok.body.statusPath);
    };
    const statusOf = async (statusPath: string) => {
      const u = new URL(statusPath, ORIGIN);
      return call("GET", `/api/application-status/${u.pathname.split("/").pop()}?token=${u.searchParams.get("token")}`, undefined, null);
    };

    it("the language chosen on the site is kept and the confirmation comes in it", async () => {
      const p = await proposeIn("es-chosen@example.test", { locale: "es", acceptLanguage: "en" });
      expect(p.locale).toBe("es");
      expect(p.mail.subject).toBe("Confirme su propuesta a Test Village");
      expect(p.mail.text).toContain("Hola Rowan,");
    });

    it("else the email list, else the profile, else the browser, else the village default", async () => {
      // No language from the page, a browser that says Spanish.
      expect((await proposeIn("es-browser@example.test", { acceptLanguage: "fr;q=0.9, es-CR;q=0.8" })).locale).toBe("es");
      // An address book entry in Spanish wins over an English browser.
      await q("INSERT INTO comms_contacts (id, village_id, email_key, email, first_source, locale) VALUES ('ct_lang1', 'local', 'es-list@example.test', 'es-list@example.test', 'guest', 'es')");
      expect((await proposeIn("es-list@example.test", { acceptLanguage: "en" })).locale).toBe("es");
      // A member's saved language wins over an English browser, and the address book is silent.
      await usersRepo(pool).add({ id: "u-es-prof", name: "Pura Vida", email: "es-prof@example.test", passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [], prefs: { locale: "es" } } as any);
      expect((await proposeIn("es-prof@example.test", { acceptLanguage: "en" })).locale).toBe("es");
      // Nothing says Spanish: the village default (English here), never a guess.
      expect((await proposeIn("en-none@example.test", { acceptLanguage: "fr" })).locale).toBe("en");
      // The page's own choice beats the address book.
      expect((await proposeIn("es-list@example.test", { locale: "en" })).locale).toBe("en");
    });

    it("a Spanish applicant gets Spanish emails and notices, and the note, escaped, on the status page and in the email", async () => {
      const p = await proposeIn("ana-es@example.test", { locale: "es" });
      const statusPath = await confirmIt(p.token);
      const statusMail = state.sent.find((m) => m.origin === "open_proposal.status");
      expect(statusMail?.subject).toBe("Dónde está su propuesta");
      const note = "Gracias <b>de verdad</b> & hasta pronto";
      const r = await call("POST", `/api/governance/open-proposals/${p.id}/decline`, { note }, FOUNDER.id);
      expect(r.status).toBe(200);
      const mail = state.sent.find((m) => m.origin === "open_proposal.declined");
      expect(mail?.subject).toBe("Gracias por su propuesta a Test Village");
      expect(mail?.text).toContain("Gracias por proponerse");
      expect(mail?.text).toContain(note);
      expect(mail?.html).toContain(escapeHtml(note));
      expect(mail?.html).not.toContain("<b>de verdad</b>");
      // The status page, reloaded, shows it with the language it was written in.
      const status = await statusOf(statusPath);
      expect(status.status).toBe(200);
      expect(status.body.status).toMatchObject({ note, locale: "es", outcome: "declined" });
      // Not shown to anyone else: a wrong token reads nothing, and a decider's own read of the proposal carries no note.
      expect((await call("GET", `/api/application-status/${p.id}?token=wrong`, undefined, null)).status).toBe(404);
      expect(JSON.stringify((await page(p.id, FOUNDER.id)).body)).not.toContain("hasta pronto");
      // The one email the applicant got is the only one that carries it.
      expect(state.sent.filter((m) => m.text.includes("hasta pronto")).map((m) => m.origin)).toEqual(["open_proposal.declined"]);
    });

    it("a note is optional, and an English applicant's emails stay English", async () => {
      const p = await proposeIn("ana-en@example.test", { locale: "en" });
      const statusPath = await confirmIt(p.token);
      await call("POST", `/api/governance/open-proposals/${p.id}/decline`, {}, FOUNDER.id);
      const mail = state.sent.find((m) => m.origin === "open_proposal.declined");
      expect(mail?.text).toContain("Thank you for proposing");
      expect(mail?.text).not.toContain("A note from us");
      expect((await statusOf(statusPath)).body.status.note).toBeNull();
    });

    it("an adoption carries the note too, and the note goes when the proposal is anonymised", async () => {
      const p = await proposeIn("ana-adopt@example.test", { locale: "es" });
      await confirmIt(p.token);
      const r = await call("POST", `/api/governance/open-proposals/${p.id}/adopt`, { note: "Bienvenida." }, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const mail = state.sent.find((m) => m.origin === "open_proposal.adopted");
      expect(mail?.text).toContain("Bienvenida.");
      expect(mail?.text).toContain("aceptó su propuesta");
      expect((await readOpenProposal(pool, p.id))?.body.note).toBe("Bienvenida.");
      await tidyOpenProposals(pool, new Date(Date.now() + 91 * 24 * 60 * 60_000));
      const after = await readOpenProposal(pool, p.id);
      expect(after?.email).toBeNull();
      expect(after?.body.note).toBeUndefined();
    });

    it("the note never travels past this door: it is capped and plain", async () => {
      const p = await proposeIn("ana-cap@example.test", { locale: "en" });
      await confirmIt(p.token);
      await call("POST", `/api/governance/open-proposals/${p.id}/decline`, { note: "x".repeat(5000) }, FOUNDER.id);
      // 2000 since 11 Dec 2026 (600 cut the lead's Spanish note mid-word).
      expect((await readOpenProposal(pool, p.id))?.body.note?.length).toBe(2000);
    });
  });

  /*
   * THE ROLE THAT WELCOMES PEOPLE (Rye, 29 Nov 2026: "this role would need to be able to see these applicants ...
   * full ability to ... accept or deny applicants"). Three people: a person holding the onboarding role (passes), a
   * member without it (refused), and an agent account seated in the role (refused). Kept last in the file: the
   * seated agent and the named role stay out of every test above.
   */
  describe("the role that welcomes people reads, accepts and declines (Rye, 29 Nov 2026)", () => {
    const WELCOMER = { id: "u-opd-welcomer", name: "Dee Gatewell", email: "dee-welcomer@example.test" };
    const AGENT = { id: "u-opd-welcome-agent", name: "Oro Connector", email: "oro-welcome-agent@example.test" };
    const OUT = MO;
    let welcome = "";
    const variable = async (value: string) => {
      await q("INSERT INTO game_variables (config_key, value) VALUES ('org.onboarding_role', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [value]);
      await loadVariables(pool);
    };

    beforeAll(async () => {
      for (const p of [WELCOMER, AGENT]) await usersRepo(pool).add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      // A circle of its own, so its holders are never the ones asked to consent: what they read, they read as the role.
      await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-welcome', 'Welcome Circle', '[]', 0)");
      welcome = await createOrgRole(pool, { id: "opd-role-welcome", name: "Welcome Keeper", seats: 4, circleId: "c-welcome", aim: "Welcome the people who apply." });
      const until = new Date("2036-12-01T00:00:00Z");
      expect(await seatHolder(pool, welcome, { userId: WELCOMER.id, seasonId: "s-now", termEndsAt: until })).toMatchObject({ ok: true });
      // An agent account cannot be seated: seated as a person, then marked an agent's, is the case to refuse.
      expect(await seatHolder(pool, welcome, { userId: AGENT.id, seasonId: "s-now", termEndsAt: until })).toMatchObject({ ok: true });
      await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT.id]);
      await variable(welcome);
    });

    afterAll(async () => {
      await variable("");
    });

    it("reads every application's substance: the holder of the role yes, a member without it no, an agent seated in it no", async () => {
      const { id } = await confirmed("welcome-read@example.test");
      const mine = (await page(id, WELCOMER.id)).body.proposal;
      // The deciders' parts: the links and files, about you, and who decides.
      expect(mine.attached).not.toBeNull();
      expect(mine.aboutYou).not.toBeNull();
      expect(mine.you).toMatchObject({ holdsThePower: true, mayAdopt: true, mayDecline: true });
      const other = (await page(id, OUT.id)).body.proposal;
      expect(other.attached).toBeNull();
      expect(other.aboutYou).toBeNull();
      expect(other.you).toMatchObject({ holdsThePower: false, mayAdopt: false, mayDecline: false });
      // An agent account seated in the role reads nothing of it: refused at the door (Rye: "Actually 2 is no").
      const agent = await page(id, AGENT.id);
      expect(agent.status).toBe(403);
      expect(agent.body).toMatchObject({ error: "agent_account" });
      expect(agent.body.proposal).toBeUndefined();
    });

    it("accepts and declines: refused for a member without the role and for an agent seated in it; the adoption names the role", async () => {
      const no = await confirmed("welcome-no@example.test");
      for (const who of [OUT.id, AGENT.id]) {
        expect((await call("POST", `/api/governance/open-proposals/${no.id}/decline`, {}, who)).status, who).toBe(403);
        expect((await call("POST", `/api/governance/open-proposals/${no.id}/adopt`, {}, who)).status, who).toBe(403);
      }
      // The agent's refusal is the door's, before any role is asked.
      expect((await call("POST", `/api/governance/open-proposals/${no.id}/adopt`, {}, AGENT.id)).body).toMatchObject({ error: "agent_account" });
      expect((await readOpenProposal(pool, no.id))?.status).toBe("confirmed");
      const declined = await call("POST", `/api/governance/open-proposals/${no.id}/decline`, {}, WELCOMER.id);
      expect(declined.status, JSON.stringify(declined.body)).toBe(200);
      expect((await readOpenProposal(pool, no.id))?.status).toBe("declined");

      const yes = await confirmed("welcome-yes@example.test");
      const adopted = await call("POST", `/api/governance/open-proposals/${yes.id}/adopt`, {}, WELCOMER.id);
      expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
      const stored = await readOpenProposal(pool, yes.id);
      expect(stored?.status).toBe("adopted");
      // The record names the role she decided through, never `org.seat@badge`.
      expect(stored?.decision.authority).toBe(`org.onboarding_role@${welcome}`);
    });

    it("leaves a ballot to the village once it holds the power to place people; before any hand-off, with nobody holding it, she decides", async () => {
      const { id } = await confirmed("welcome-village@example.test");
      await q("INSERT INTO capability_holding (capability, holder_role_id) VALUES ('org.seat', 'village')");
      try {
        const refused = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, WELCOMER.id);
        expect(refused.status).toBe(403);
        expect(refused.body.error).toBe("not_at_the_door");
        expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, WELCOMER.id)).status).toBe(403);
        const p = (await page(id, WELCOMER.id)).body.proposal;
        expect(p.door.because).toBe("village-holds-it");
        expect(p.you).toMatchObject({ mayAdopt: false, mayDecline: false });
        // Reading is not deciding: the substance is still hers to read.
        expect(p.attached).not.toBeNull();
        expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");
        // When nobody holds the power live and the village has not been handed it, the welcoming role decides (Rye,
        // 29 Nov 2026: "Yes! Absolutely my operations role ... get to"): the door is hers, and her decline lands.
        await q("DELETE FROM capability_holding WHERE capability = 'org.seat'");
        state.powerHolders = [];
        const now = (await page(id, WELCOMER.id)).body.proposal;
        expect(now.door.because).toBe("a-role-holds-it");
        expect(now.you).toMatchObject({ mayDecline: true });
        // The agent account seated in the same role is still refused at that door.
        expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, AGENT.id)).status).toBe(403);
        const declined = await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, WELCOMER.id);
        expect(declined.status, JSON.stringify(declined.body)).toBe(200);
      } finally {
        await q("DELETE FROM capability_holding WHERE capability = 'org.seat'");
      }
      expect((await readOpenProposal(pool, id))?.status).toBe("declined");
    });
  });

  /*
   * THE COMMUNITY ROLE DECIDES BESIDE THE WELCOMING ROLE (Rye, 29 Nov 2026: "1. Community building steward", asked who
   * the community lead role is among the people who decide applicants before the village is handed the placing power).
   * The village names it in `org.community_role`. COMMONER holds it; COMMUNITY_AGENT is an agent account seated in it.
   * It decides where the welcoming role decides, and gets none of the welcoming role's other doors.
   */
  describe("the community role decides applicants beside the welcoming role (Rye, 29 Nov 2026)", () => {
    const COMMONER = { id: "u-opd-commoner", name: "Cy Commons", email: "cy-commons@example.test" };
    const COMMUNITY_AGENT = { id: "u-opd-community-agent", name: "Oro Commons", email: "oro-commons@example.test" };
    const OUT = MO;
    let community = "";
    const variable = async (value: string) => {
      await q("INSERT INTO game_variables (config_key, value) VALUES ('org.community_role', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [value]);
      await loadVariables(pool);
    };

    beforeAll(async () => {
      for (const p of [COMMONER, COMMUNITY_AGENT]) await usersRepo(pool).add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      // A circle of its own, so its holders are never the ones asked to consent: what they do, they do as the role.
      await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-community', 'Community Circle', '[]', 0)");
      community = await createOrgRole(pool, { id: "opd-role-community", name: "Community Building Steward", seats: 4, circleId: "c-community", aim: "Build the community." });
      const until = new Date("2036-12-01T00:00:00Z");
      expect(await seatHolder(pool, community, { userId: COMMONER.id, seasonId: "s-now", termEndsAt: until })).toMatchObject({ ok: true });
      // An agent account cannot be seated: seated as a person, then marked an agent's, is the case to refuse.
      expect(await seatHolder(pool, community, { userId: COMMUNITY_AGENT.id, seasonId: "s-now", termEndsAt: until })).toMatchObject({ ok: true });
      await q("UPDATE users SET is_agent = 1 WHERE id = ?", [COMMUNITY_AGENT.id]);
      await variable(community);
    });

    afterAll(async () => {
      await variable("");
    });

    it("while a role holds the placing power: reads the substance, adopts and declines, and the record names the role; a member without it and an agent seated in it are refused", async () => {
      const read = await confirmed("community-read@example.test");
      const mine = (await page(read.id, COMMONER.id)).body.proposal;
      expect(mine.attached).not.toBeNull();
      expect(mine.aboutYou).not.toBeNull();
      expect(mine.you).toMatchObject({ holdsThePower: true, mayAdopt: true, mayDecline: true });
      // An agent account is refused at the applicant door before the page is read (server/lib/applicantDoorGuard.ts).
      expect((await page(read.id, COMMUNITY_AGENT.id)).status).toBe(403);
      for (const who of [OUT.id, COMMUNITY_AGENT.id]) {
        if (who === OUT.id) {
          const other = (await page(read.id, who)).body.proposal;
          expect(other.attached, who).toBeNull();
          expect(other.you, who).toMatchObject({ holdsThePower: false, mayAdopt: false, mayDecline: false });
        }
        expect((await call("POST", `/api/governance/open-proposals/${read.id}/decline`, {}, who)).status, who).toBe(403);
        expect((await call("POST", `/api/governance/open-proposals/${read.id}/adopt`, {}, who)).status, who).toBe(403);
      }
      const declined = await call("POST", `/api/governance/open-proposals/${read.id}/decline`, {}, COMMONER.id);
      expect(declined.status, JSON.stringify(declined.body)).toBe(200);
      expect((await readOpenProposal(pool, read.id))?.status).toBe("declined");

      const yes = await confirmed("community-yes@example.test");
      const adopted = await call("POST", `/api/governance/open-proposals/${yes.id}/adopt`, {}, COMMONER.id);
      expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
      const stored = await readOpenProposal(pool, yes.id);
      expect(stored?.status).toBe("adopted");
      expect(stored?.decision.authority).toBe(`org.community_role@${community}`);
    });

    it("decides with nobody holding the power before any hand-off; once the village holds it, its ballot decides and the substance is not the role's", async () => {
      const { id } = await confirmed("community-nobody@example.test");
      state.powerHolders = [];
      const now = (await page(id, COMMONER.id)).body.proposal;
      expect(now.door.because).toBe("a-role-holds-it");
      expect(now.you).toMatchObject({ mayDecline: true });
      expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, COMMUNITY_AGENT.id)).status).toBe(403);
      expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, COMMONER.id)).status).toBe(200);

      const ballot = await confirmed("community-village@example.test");
      state.powerHolders = [FOUNDER.id];
      await q("INSERT INTO capability_holding (capability, holder_role_id) VALUES ('org.seat', 'village')");
      try {
        const refused = await call("POST", `/api/governance/open-proposals/${ballot.id}/adopt`, {}, COMMONER.id);
        expect(refused.status).toBe(403);
        expect(refused.body.error).toBe("not_at_the_door");
        expect((await call("POST", `/api/governance/open-proposals/${ballot.id}/decline`, {}, COMMONER.id)).status).toBe(403);
        const p = (await page(ballot.id, COMMONER.id)).body.proposal;
        expect(p.door.because).toBe("village-holds-it");
        // The community role reads where it decides; the welcoming role keeps the read under a ballot alone.
        expect(p.attached).toBeNull();
      } finally {
        await q("DELETE FROM capability_holding WHERE capability = 'org.seat'");
      }
      expect((await readOpenProposal(pool, ballot.id))?.status).toBe("confirmed");
    });

    it("gets none of the welcoming role's other doors: the desk, its settings and links, and the first reply", async () => {
      const { id } = await confirmed("community-desk@example.test");
      expect((await call("GET", "/api/admin/open-proposals", undefined, COMMONER.id)).status).toBe(403);
      expect((await call("PUT", "/api/admin/open-proposals/settings", { publicLink: false }, COMMONER.id)).status).toBe(403);
      expect((await call("POST", "/api/admin/open-proposals/links", { label: "x" }, COMMONER.id)).status).toBe(403);
      const reply = await call("POST", `/api/governance/applications/${id}/first-reply`, {}, COMMONER.id);
      expect(reply.status).toBe(403);
      expect(reply.body.error).toBe("not_a_holder");
      // The walkthrough offers her the stage moves, and never the first reply; the holder of the power is offered it.
      const walk = await call("GET", `/api/governance/applications/${id}/walkthrough`, undefined, COMMONER.id);
      expect(walk.status, JSON.stringify(walk.body)).toBe(200);
      expect(walk.body.walkthrough.you).toMatchObject({ holdsPower: true, mayFirstReply: false });
      const founder = await call("GET", `/api/governance/applications/${id}/walkthrough`, undefined, FOUNDER.id);
      expect(founder.body.walkthrough.you.mayFirstReply).toBe(founder.body.walkthrough.track.primary === "first_reply");
    });
  });

  /*
   * THE WELCOME GUIDE / INTERVIEWER BADGE READS EVERYTHING IN THE ONBOARDING PROCESS (Rye, 29 Nov 2026: "Yes let's have
   * a badge for "welcome guide / interviewer" that we can give to any member who would then be able to see everything in
   * the onboarding process"). GUIDE holds the badge and no role; BADGED_AGENT is an agent account given the same badge;
   * MO holds neither. The gate is the real one, fed the way server/index.ts feeds it (server/testkit/badgeGate.ts).
   */
  describe("the welcome guide badge reads everything in the onboarding process (Rye, 29 Nov 2026)", () => {
    const GUIDE = { id: "u-opd-guide", name: "Gale Guide", email: "gale-guide@example.test" };
    const BADGED_AGENT = { id: "u-opd-badged-agent", name: "Oro Badge", email: "oro-badge@example.test" };
    const PDF = Buffer.from(["%PDF-1.7", "1 0 obj", "<<>>", "endobj", ""].join(String.fromCharCode(10)));
    const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81]), Buffer.alloc(64, 1)]);
    const HEARD = "I have kept the gate on my own road for six years.";

    /** Send with a link, a PDF and a ticked recording, as somebody with no account, and confirm. */
    const withEverything = async (email: string) => {
      const before = state.sent.length;
      const fd = new FormData();
      fd.append("proposal", JSON.stringify({
        name: "Rowan Field",
        email,
        roles: [{ roleId: gate, note: "I open gates for a living." }],
        why: "I live up the road and the gate is always shut.",
        aim: "The gate opens at dawn every day.",
        links: [{ label: "Gates I built", url: "https://gates.example.org/rowan" }],
        voice: { consent: true, seconds: [42], transcript: HEARD },
      }));
      fd.append("files", new Blob([PDF], { type: "application/pdf" }), "Gates portfolio.pdf");
      fd.append("voice", new Blob([new Uint8Array(WEBM)], { type: "audio/webm" }), "voice-1.webm");
      const res = await fetch(`${base}/api/open-proposals`, { method: "POST", body: fd }); // module-review-ok: a test calling its own local server
      expect(res.status, await res.clone().text()).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      return id;
    };
    const fetchAs = async (href: string, as: string | null, headers: Record<string, string> = {}) => {
      const before = state.viewer;
      state.viewer = as;
      try {
        return await fetch(`${base}${href}`, { headers }); // module-review-ok: a test calling its own local server
      } finally {
        state.viewer = before;
      }
    };

    beforeAll(async () => {
      for (const p of [GUIDE, BADGED_AGENT]) await usersRepo(pool).add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      await q("UPDATE users SET is_agent = 1 WHERE id = ?", [BADGED_AGENT.id]);
      await giveBadge(pool, "b-opd-guide", ["applicants.read"], [GUIDE.id, BADGED_AGENT.id], FOUNDER.id);
    });

    it("reads an application's substance, downloads its file and plays its voice; an agent account with the badge and a member without it read none of it", async () => {
      const id = await withEverything("guide-page@example.test");
      const mine = (await page(id, GUIDE.id)).body.proposal;
      expect(mine.attached.links).toEqual([{ label: "Gates I built", url: "https://gates.example.org/rowan" }]);
      expect(mine.attached.files).toHaveLength(1);
      expect(mine.aboutYou).not.toBeNull();
      expect(mine.voice.notes).toHaveLength(1);
      expect(mine.voice.transcript).toBe(HEARD);
      // Asking for a transcript is a decider's act, never the guide's read.
      expect(mine.voice.transcribeOn).toBe(false);
      expect(mine.you).toMatchObject({ holdsThePower: false, mayAdopt: false, mayDecline: false, mayEditTerms: false });
      const fileHref = mine.attached.files[0].href as string;
      const voiceHref = mine.voice.notes[0].href as string;
      const file = await fetchAs(fileHref, GUIDE.id);
      expect(file.status).toBe(200);
      expect(Buffer.from(await file.arrayBuffer()).equals(PDF)).toBe(true);
      const voice = await fetchAs(voiceHref, GUIDE.id);
      expect(voice.status).toBe(200);
      expect(Buffer.from(await voice.arrayBuffer()).equals(WEBM)).toBe(true);
      // An agent account with the badge is refused at the applicant door before anything is read.
      const agentPage = await page(id, BADGED_AGENT.id);
      expect(agentPage.status).toBe(403);
      expect(JSON.stringify(agentPage.body)).not.toContain("six years");
      for (const who of [MO.id, BADGED_AGENT.id]) {
        if (who === MO.id) {
          const other = (await page(id, who)).body.proposal;
          expect(other.attached, who).toBeNull();
          expect(other.aboutYou, who).toBeNull();
          expect(other.voice, who).toBeNull();
          expect(JSON.stringify(other), who).not.toContain("six years");
        }
        expect([403, 404], who).toContain((await fetchAs(fileHref, who)).status);
        expect([403, 404], who).toContain((await fetchAs(voiceHref, who)).status);
      }
      // Her own agent through the connector reads the substance and the file, as she may (the lead, 30 Nov 2026: "yes"
      // to "every person's own agent reads what that person may read"); never the voice, here or at its own door.
      const res = await fetchAs(`/api/governance/open-proposals/${id}`, GUIDE.id, { "x-village-connector": "1" });
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.proposal.attached.files).toHaveLength(1);
      // ... and the voice and its words too (the lead, 30 Nov 2026: "Recordings CAN go through the connector").
      expect(body.proposal.voice).not.toBeNull();
      expect((await fetchAs(fileHref, GUIDE.id, { "x-village-connector": "1" })).status).toBe(200);
      expect((await fetchAs(voiceHref, GUIDE.id, { "x-village-connector": "1" })).status).toBe(200);
    });

    it("reads the applications desk and plays its recordings; an agent account with the badge and a member without it are refused", async () => {
      const id = await withEverything("guide-desk@example.test");
      const desk = await call("GET", "/api/admin/open-proposals", undefined, GUIDE.id);
      expect(desk.status, JSON.stringify(desk.body)).toBe(200);
      const row = desk.body.proposals.find((p: any) => p.id === id);
      expect(row.voice.notes).toHaveLength(1);
      // Writing a recording down stays an admin's.
      expect(desk.body.transcribeOn).toBe(false);
      const play = await fetchAs(row.voice.notes[0].href, GUIDE.id);
      expect(play.status).toBe(200);
      expect(Buffer.from(await play.arrayBuffer()).equals(WEBM)).toBe(true);
      for (const who of [MO.id, BADGED_AGENT.id]) {
        expect((await call("GET", "/api/admin/open-proposals", undefined, who)).status, who).toBe(403);
        expect((await fetchAs(row.voice.notes[0].href, who)).status, who).toBe(403);
      }
    });

    it("decides and changes nothing: adopt, decline, terms, transcription, the desk's settings and links, the first reply and the shortlist are refused", async () => {
      const id = await withEverything("guide-acts@example.test");
      const voiceHref = (await page(id, GUIDE.id)).body.proposal.voice.notes[0].href as string;
      expect((await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, GUIDE.id)).status).toBe(403);
      expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, GUIDE.id)).status).toBe(403);
      expect((await call("POST", `/api/governance/open-proposals/${id}/terms`, { expectedRevision: 0 }, GUIDE.id)).status).toBe(403);
      expect((await call("POST", `${voiceHref}/transcribe`, {}, GUIDE.id)).status).toBe(404);
      expect((await call("POST", `${voiceHref}/english`, {}, GUIDE.id)).status).toBe(404);
      expect((await call("PUT", "/api/admin/open-proposals/settings", { publicLink: false }, GUIDE.id)).status).toBe(403);
      expect((await call("POST", "/api/admin/open-proposals/links", { label: "x" }, GUIDE.id)).status).toBe(403);
      expect((await call("POST", `/api/governance/applications/${id}/first-reply`, {}, GUIDE.id)).status).toBe(403);
      expect((await call("POST", `/api/governance/applications/${id}/shortlist`, { answer: "yes" }, GUIDE.id)).status).toBe(403);
      expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");
      expect(state.writtenLog.filter((l) => l.includes(id))).toEqual([]);
    });
  });
});
