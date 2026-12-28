/**
 * TAKING AN APPLICANT TO A DECISION (shortlist, references, follow-up owners,
 * the final conversation and the gathered view), over real HTTP and the S5
 * scratch schema. The mail door is a fake that records what would go out:
 * nothing is sent for real.
 *
 * What is pinned, each with a control that fails for the reason claimed:
 *   - only the power to place people in roles shortlists, once, and references
 *     are asked only of a shortlisted application, once, with one letter in the
 *     applicant's language carrying their status link
 *   - the applicant gives references by that link, once; each goes first to the
 *     village's follow-up ROLE, and the team hears they arrived
 *   - contact details reach the reviewers, the final-call role and each
 *     reference's owner, and nobody else: never the applicant's page, never a
 *     member outside it
 *   - only the owner writes notes; a reference given to a member leaves the role
 *   - the final conversation is one more conversation in the existing model,
 *     held by the final-call role, opening in order; the final-call role reads
 *     every scorecard in the gathered view
 *   - the admin list carries each application's stage
 *   - the references go with the anonymise and erasure paths
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { loadVariables } from "../lib/variables";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { usersRepo } from "../repos/users";
import { clearReviewOf, forgetMemberReview } from "../repos/applicationReview";
import { anonymiseOpenProposal } from "../repos/openProposals";
import { insertApplication } from "../repos/seatApplications";
import { register, tidyOpenProposals } from "./openProposals";
import { signLink } from "../lib/comms/links";
import { saveSections } from "../lib/roleCardSections";
import { EMPTY_SECTIONS } from "../../shared/roleCardSections";
import { scorecardHref } from "../lib/applicationReview";
import { walkthroughHref } from "../lib/applicantOnboarding";
import { ONBOARDING_WORDS } from "../../shared/applicantOnboarding";
import { TRACK_SAYS } from "../../shared/trackSays";
import { askConfirmation, decideConfirmation } from "../repos/agentWriteConfirmations";
import { echoHash } from "../lib/agentTokens";
import { moveOnAskSays, moveOnAskSummary, moveOnEchoOf, type MoveOnPreview } from "../../shared/moveOnAsk";
import { timelineFor } from "../lib/applicantTimeline";

const configured = testDbConfigured();
if (!configured) console.warn("[applicantOnboarding] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01", endsOn: "2037-03-20" };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2037-01-01" };
const person = (id: string, name: string) => ({ id, name, email: `${id}@example.test` });
const FOUNDER = person("u-ob-founder", "Fern Oak");
const IA = person("u-ob-ia", "Iva Alder");
const IB = person("u-ob-ib", "Ivo Birch");
const HR = person("u-ob-hr", "Hana Reed");
const FINAL = person("u-ob-final", "Flor Lima");
const OUTSIDER = person("u-ob-out", "Olly Out");
/** A member holding no role yet: their application is for a first long-term role. */
const NEWBIE = person("u-ob-new", "Nia New");

const REFS = [
  // Each with an email and one of WhatsApp, a US phone or Signal (the lead, 27 Nov 2026).
  { name: "Ana Reference", email: "ana.reference@example.test", whatsapp: "+506 8888 1234", how: "We built a school garden together.", ally: "She runs the valley seed library." },
  { name: "Ben Reference", email: "ben.reference@example.test", usPhone: "(415) 555-0132", how: "He hired me for two harvests.", ally: "" },
];

describe.skipIf(!configured)("applicant onboarding, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  let roleA = "";
  let roleB = "";
  let roleHR = "";
  let roleFinal = "";

  const state = {
    viewer: null as string | null,
    powerHolders: [FOUNDER.id] as string[],
    sent: [] as OutgoingEmail[],
    answer: { status: "sent", messageId: "m-1" } as PostResult,
    /** Whether the fake post office has a provider key (QA P4-3: the walkthrough says it before a press). */
    mailKey: true,
    notices: [] as Array<{ userId: string; type: string; title: string; dedupeKey: string; link?: string | null }>,
  };

  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  const calendar = () => ({ seasons: [NOW_SEASON, NEXT], currentSeasonId: "s-now", timezone: "UTC" });

  async function ensureRoleColumns() {
    const have = new Set((await q("SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'org_roles'")).map((r: any) => String(r.c)));
    for (const col of ["conversations", "selection_criteria", "conversation_mode"]) if (!have.has(col)) await q(`ALTER TABLE org_roles ADD COLUMN ${col} text NULL`);
  }

  const variable = async (key: string, value: string) => {
    await q("INSERT INTO game_variables (config_key, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [key, value]);
    await loadVariables(pool);
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    await ensureRoleColumns();
    const users = usersRepo(pool);
    for (const p of [FOUNDER, IA, IB, HR, FINAL, OUTSIDER, NEWBIE]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    // The people circle is not the application's circle, so its holders are not asked to consent: they read as owners and the final call only.
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-ob', 'Core Circle', '[]', 0), ('c-ob-people', 'People Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "ob-role-lead", name: "Lead Steward", seats: 1, circleId: "c-ob", aim: "Hold the money." });
    roleA = await createOrgRole(pool, { id: "ob-role-a", name: "Channel Role", seats: 1, circleId: "c-ob", aim: "a" });
    roleB = await createOrgRole(pool, { id: "ob-role-b", name: "Data Role", seats: 1, circleId: "c-ob-people", aim: "b" });
    roleHR = await createOrgRole(pool, { id: "ob-role-hr", name: "People and Operations", seats: 1, circleId: "c-ob-people", aim: "Hold human relations and operations." });
    roleFinal = await createOrgRole(pool, { id: "ob-role-final", name: "Final Call Role", seats: 1, circleId: "c-ob-people", aim: "Make the final call." });
    const until = new Date("2036-12-01T00:00:00Z");
    for (const [r, u] of [[roleA, IA], [roleB, IB], [roleHR, HR], [roleFinal, FINAL]] as const) await seatHolder(pool, r, { userId: u.id, seasonId: "s-now", termEndsAt: until });
    // One intuition conversation with the Channel Role; the role names no final one of its own.
    await q("UPDATE org_roles SET conversations = ?, selection_criteria = ? WHERE id = ?", [JSON.stringify([{ roleId: roleA, minutes: 30, final: false }]), JSON.stringify(["Keeps the village's pace"]), gate]);
    await variable("org.reference_followup_role", roleHR);
    await variable("org.final_call_role", roleFinal);

    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any, cap: string, refusal?: { status: number; body: unknown }) => {
        const ok = !!state.viewer && (cap === "terms.read" ? true : state.viewer === FOUNDER.id);
        if (ok) return true;
        if (refusal) res.status(refusal.status).json(refusal.body);
        else res.status(state.viewer ? 403 : 401).json({ error: state.viewer ? "forbidden" : "auth_required" });
        return false;
      },
      authedUser: async () => (state.viewer ? await usersRepo(pool).byId(state.viewer) : null),
      commsPostOffice: { getPool: () => pool, hasApiKey: () => state.mailKey, sender: () => "Test Village <hello@village.example.test>" },
      deploymentOrigin: () => ORIGIN,
      projectName: () => "Test Village",
      escapeHtml,
      seasonState: () => ({ current: NOW_SEASON, seasons: [NOW_SEASON, NEXT], timezone: "UTC" }),
      postEmail: async (email: OutgoingEmail) => {
        state.sent.push(email);
        return state.answer;
      },
      governanceLifecycle: () => "public",
      notify: async (n: any) => {
        state.notices.push(n);
        return { fresh: true };
      },
      notifyAdmins: async () => {},
      members: usersRepo(pool),
      firstName: (name: string) => String(name ?? "").trim().split(/\s+/)[0] ?? "",
      liveHoldersOf: async () => state.powerHolders,
      rolesCarrying: () => [],
      loadRoleHolders: () => [],
      seatCalendar: calendar,
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      stageOf: async () => "guest",
      recordStageEvent: async () => {},
      sessionsOn: () => false,
    } as any);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("the test server did not report a port");
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(() => {
    state.viewer = null;
    state.powerHolders = [FOUNDER.id];
    state.sent.length = 0;
    state.notices.length = 0;
  });

  const call = async (method: string, path: string, body?: unknown, as: string | null = null) => {
    state.viewer = as;
    try {
      const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
        method,
        headers: body === undefined ? {} : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json().catch(() => null)) as any };
    } finally {
      state.viewer = null;
    }
  };

  const tokenOf = (mail: OutgoingEmail) => {
    const line = mail.text.split("\n").find((l) => /https:\/\/village\.example\.test\//.test(l)) as string;
    const url = /(https:\/\/\S+)/.exec(line)![1];
    return new URL(url).searchParams.get("token") as string;
  };

  /** Send and confirm an application for the Lead Steward, in the language given. */
  const confirmed = async (email: string, locale: "en" | "es" = "en") => {
    const before = state.sent.length;
    const r = await call("POST", "/api/open-proposals", { name: "Rowan Field", email, locale, roles: [{ roleId: gate, note: "I keep books." }], why: "I want to hold the money well.", aim: "A clear budget." }, null);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const mail = state.sent[before];
    const id = mail.idempotencyKey.split(":")[1];
    const ok = await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    return id;
  };

  const app = (id: string) => `/api/governance/applications/${id}`;
  const walk = (id: string, as: string) => call("GET", `${app(id)}/walkthrough`, undefined, as);
  /** The same read by somebody whose page is in Spanish (client/src/lib/readerLanguage.ts). */
  const walkInSpanish = async (id: string, as: string) => {
    state.viewer = as;
    try {
      const res = await fetch(`${base}${app(id)}/walkthrough`, { headers: { "X-Village-Locale": "es" } }); // module-review-ok: a test calling its own local server, never an outside host
      return (await res.json()) as any;
    } finally {
      state.viewer = null;
    }
  };
  const refRows = (id: string) => q("SELECT id, position, name, contact, owner_role_id, owner_user_id, notes, notes_by FROM application_references WHERE application_ref = ? ORDER BY position", [id]);
  const interviews = (id: string) => q("SELECT id, position, interviewer_role_id, is_final, state FROM application_interviews WHERE application_ref = ? ORDER BY position", [id]);

  /** Shortlist, ask, and give the references by the link in the letter. */
  const withReferences = async (email: string, locale: "en" | "es" = "en") => {
    const id = await confirmed(email, locale);
    expect((await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, FOUNDER.id)).status).toBe(200);
    expect((await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id)).status).toBe(200);
    // References' one letter waits for the first conversation's write-up too (QA round 5): the status link is signed here.
    const letter = state.sent.find((m) => m.idempotencyKey === `open-proposal:${id}:stage:references`);
    const token = signLink("application_status", { ref: id }, 1);
    const given = await call("POST", `/api/application-status/${id}/references?token=${encodeURIComponent(token)}`, { references: REFS }, null);
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    return { id, token, letter };
  };

  describe("the shortlist", () => {
    it("is answered once, by a holder of the power to place people in roles", async () => {
      const id = await confirmed("short@example.test");
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, OUTSIDER.id)).status).toBe(403);
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, HR.id)).status).toBe(403);
      const ok = await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, FOUNDER.id);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      // A second answer, either way, loses: the step admits one.
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "no" }, FOUNDER.id)).status).toBe(409);
    });

    it("says whose move it is in the reader's own language, the same act for the same reader (23 Dec 2026)", async () => {
      const id = await confirmed("spanish@example.test");
      const en = (await walk(id, FOUNDER.id)).body.walkthrough.track;
      const es = (await walkInSpanish(id, FOUNDER.id)).walkthrough.track;
      expect([en.next, es.next]).toEqual([TRACK_SAYS.en.firstReply, TRACK_SAYS.es.firstReply]);
      expect({ ...es, who: "", next: "" }).toEqual({ ...en, who: "", next: "" });
    });

    it("A NO MAY BE REOPENED (the lead, 30 Nov 2026): by a holder, recorded, and the next answer stands", async () => {
      const id = await confirmed("reopen@example.test");
      const reopen = (as: string) => call("POST", `${app(id)}/shortlist/reopen`, {}, as);
      // Nothing to reopen before a no.
      expect((await reopen(FOUNDER.id)).status).toBe(409);
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "no" }, FOUNDER.id)).status).toBe(200);
      expect((await walk(id, FOUNDER.id)).body.walkthrough.you.mayReopenShortlist).toBe(true);
      // Only those who may answer the shortlist.
      expect((await reopen(OUTSIDER.id)).status).toBe(403);
      expect((await reopen(HR.id)).status).toBe(403);
      expect((await reopen(FOUNDER.id)).status).toBe(200);
      const w = (await walk(id, FOUNDER.id)).body.walkthrough;
      // The decline is no longer the next act; the shortlist may be answered again (this fixture had no first reply yet).
      expect(w.track.primary).not.toBe("decide");
      expect(w.you).toMatchObject({ mayShortlist: true, mayReopenShortlist: false });
      // The next answer stands, once.
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, FOUNDER.id)).status).toBe(200);
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "no" }, FOUNDER.id)).status).toBe(409);
      expect((await reopen(FOUNDER.id)).status).toBe(409);
      expect((await walk(id, FOUNDER.id)).body.walkthrough.track.primary).not.toBe("decide");
      expect(await q("SELECT kind, subject, actor_user_id FROM application_steps WHERE application_ref = ? AND kind IN ('shortlist', 'reopened') ORDER BY id", [id])).toEqual([
        { kind: "shortlist", subject: "", actor_user_id: FOUNDER.id },
        { kind: "reopened", subject: "1", actor_user_id: FOUNDER.id },
        { kind: "shortlist", subject: "again-1", actor_user_id: FOUNDER.id },
      ]);
      // Nothing was sent to the applicant by the reopening.
      expect(state.sent.filter((m) => m.idempotencyKey.includes(id) && /reopen/.test(m.idempotencyKey))).toEqual([]);
    });

    it("a no records the answer and declines nobody by itself", async () => {
      const id = await confirmed("notshort@example.test");
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "no" }, FOUNDER.id)).status).toBe(200);
      const [p] = await q("SELECT status FROM open_role_proposals WHERE id = ?", [id]);
      expect(p.status).toBe("confirmed");
      const w = await walk(id, FOUNDER.id);
      // Not shortlisted: it stays in our review, with the decline as the next act (six stages, 27 Nov 2026).
      expect(w.body.walkthrough.track.now).toBe("review");
      expect(w.body.walkthrough.track.primary).toBe("decide");
      expect(state.sent.filter((m) => m.idempotencyKey.includes(id) && m.idempotencyKey.includes("declined"))).toEqual([]);
    });
  });

  describe("the first reply (D1, the Gate's overseer, 28 Nov 2026)", () => {
    it("on the default path the walkthrough offers it to whoever its route lets through, and its stamp opens the shortlist", async () => {
      const id = await confirmed("firstreply@example.test");
      // The placer: the stage's act is the first reply, and it is offered.
      const placer = (await walk(id, FOUNDER.id)).body.walkthrough;
      expect(placer.track).toMatchObject({ now: "review", primary: "first_reply" });
      expect(placer.you.mayFirstReply).toBe(true);
      // CONTROL: an interviewer holding neither the welcoming role nor the power is not offered it, and the route refuses them too.
      const interviewer = (await walk(id, IA.id)).body.walkthrough;
      expect(interviewer.track.primary).toBe("first_reply");
      expect(interviewer.you.mayFirstReply).toBe(false);
      expect((await call("POST", `${app(id)}/first-reply`, {}, IA.id)).status).toBe(403);
      // Name the Channel Role as the role that welcomes people: its holder is offered it now, and the route agrees.
      await variable("org.onboarding_role", roleA);
      try {
        expect((await walk(id, IA.id)).body.walkthrough.you.mayFirstReply).toBe(true);
        const sent = await call("POST", `${app(id)}/first-reply`, {}, IA.id);
        expect(sent.status, JSON.stringify(sent.body)).toBe(200);
        expect(sent.body.stamped).toBe(true);
      } finally {
        await variable("org.onboarding_role", "");
      }
      // Who is told: the applicant, by the first reply letter, once.
      expect(state.sent.filter((m) => m.idempotencyKey === `open-proposal:${id}:update:first_reply`)).toHaveLength(1);
      // The shortlist is the act now, and the first reply is offered no more.
      const after = (await walk(id, FOUNDER.id)).body.walkthrough;
      expect(after.track.primary).toBe("shortlist");
      expect(after.you).toMatchObject({ mayFirstReply: false, mayShortlist: true });
    });
  });

  describe("QA P4-3: each act's answer says what really became of the applicant's letter", () => {
    const NO_MAIL: PostResult = { status: "skipped", messageId: "m-skip", reason: "no_api_key" };

    it("the first reply answers not sent, and why, when no mail is connected; and sent when it is", async () => {
      const quiet = await confirmed("p43-quiet@example.test");
      state.answer = NO_MAIL;
      try {
        const r = await call("POST", `${app(quiet)}/first-reply`, {}, FOUNDER.id);
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        // The existing fields stay as they were; `letter` is added.
        expect(r.body).toMatchObject({ success: true, stamped: true, letter: { state: "not_sent", why: "not_set_up" } });
      } finally {
        state.answer = { status: "sent", messageId: "m-1" };
      }
      const heard = await confirmed("p43-heard@example.test");
      const r = await call("POST", `${app(heard)}/first-reply`, {}, FOUNDER.id);
      expect(r.body).toMatchObject({ success: true, stamped: true, letter: { state: "sent" } });
      // A retry stamps nothing and sends nothing: none.
      expect((await call("POST", `${app(heard)}/first-reply`, {}, FOUNDER.id)).body).toMatchObject({ stamped: false, letter: { state: "none" } });
    });

    it("a shortlist that opens nothing yet answers none, and a refusal carries no letter", async () => {
      const id = await confirmed("p43-short@example.test");
      expect((await call("POST", `${app(id)}/first-reply`, {}, FOUNDER.id)).status).toBe(200);
      const refused = await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, OUTSIDER.id);
      expect(refused.status).toBe(403);
      expect(refused.body.letter).toBeUndefined();
      const before = state.sent.length;
      const ok = await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, FOUNDER.id);
      expect(ok.body).toMatchObject({ success: true, answer: "yes", letter: { state: "none" } });
      // The answer matches the mail door: nothing went to the applicant.
      expect(state.sent.slice(before).filter((m) => m.to.email === "p43-short@example.test")).toEqual([]);
    });

    it("asking for references says the letter went only when it did (applications drive, 30 Nov 2026)", async () => {
      const scoreFirst = async (id: string) => {
        const [first] = await interviews(id);
        const card = await call("GET", `${app(id)}/scorecards`, undefined, IA.id);
        const criteria = card.body.scorecards.criteria as Array<{ id: string }>;
        const scored = await call("POST", `${app(id)}/interviews/${first.id}/score`, { entries: criteria.map((c) => ({ criterionId: c.id, level: "solid", evidence: "Heard it." })), gut: { answer: "yes", note: "" } }, IA.id);
        expect(scored.status, JSON.stringify(scored.body)).toBe(200);
      };
      // Asked before the first conversation is written up: the stage's one letter waits for it, so nothing went.
      const early = await confirmed("p43-refs-early@example.test");
      await call("POST", `${app(early)}/shortlist`, { answer: "yes" }, FOUNDER.id);
      const waiting = await call("POST", `${app(early)}/references/ask`, {}, FOUNDER.id);
      expect(waiting.body).toMatchObject({ success: true, message: ONBOARDING_WORDS.referencesAsked, said: [{ says: "referencesAsked" }], letter: { state: "none" } });

      // Mail not connected: the ask stands, nothing went, and the answer never says it did.
      const quiet = await confirmed("p43-refs-quiet@example.test");
      await call("POST", `${app(quiet)}/shortlist`, { answer: "yes" }, FOUNDER.id);
      await scoreFirst(quiet);
      state.answer = NO_MAIL;
      try {
        const r = await call("POST", `${app(quiet)}/references/ask`, {}, FOUNDER.id);
        expect(r.body).toMatchObject({ success: true, message: ONBOARDING_WORDS.referencesAsked, letter: { state: "not_sent", why: "not_set_up" } });
      } finally {
        state.answer = { status: "sent", messageId: "m-1" };
      }

      // CONTROL: the letter goes, and the answer says so.
      const heard = await confirmed("p43-refs-heard@example.test");
      await call("POST", `${app(heard)}/shortlist`, { answer: "yes" }, FOUNDER.id);
      await scoreFirst(heard);
      const went = await call("POST", `${app(heard)}/references/ask`, {}, FOUNDER.id);
      expect(went.body).toMatchObject({ success: true, message: ONBOARDING_WORDS.referencesAskedNow, said: [{ says: "referencesAskedNow" }], letter: { state: "sent" } });
    });

    it("the walkthrough says before a press whether mail can go: ready with a key and a sender, not connected without", async () => {
      const id = await confirmed("p43-walk@example.test");
      expect((await walk(id, FOUNDER.id)).body.mail).toBe("ready");
      state.mailKey = false;
      try {
        expect((await walk(id, FOUNDER.id)).body.mail).toBe("not_connected");
      } finally {
        state.mailKey = true;
      }
    });
  });

  describe("asking for references", () => {
    it("waits for the shortlist, then sends one letter in the applicant's language with their status link", async () => {
      const id = await confirmed("ask@example.test", "es");
      // CONTROL: before the shortlist it is refused and nothing goes.
      expect((await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id)).status).toBe(409);
      expect(state.sent.some((m) => m.idempotencyKey.endsWith(":update:references"))).toBe(false);
      await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, FOUNDER.id);
      expect((await call("POST", `${app(id)}/references/ask`, {}, OUTSIDER.id)).status).toBe(403);
      expect((await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id)).status).toBe(200);
      // ONE EMAIL AT REFERENCES (QA rounds 4 and 5): asked before the first conversation is written up, the stage's letter
      // waits for it, so it carries the ask AND the conversation after; nothing goes at the ask alone.
      expect(state.sent.filter((m) => m.idempotencyKey.startsWith(`open-proposal:${id}:stage:references`))).toEqual([]);
      expect(state.sent.filter((m) => m.idempotencyKey === `open-proposal:${id}:update:references`)).toEqual([]);
      const [first] = await interviews(id);
      const card = await call("GET", `${app(id)}/scorecards`, undefined, IA.id);
      const criteria = card.body.scorecards.criteria as Array<{ id: string }>;
      expect((await call("POST", `${app(id)}/interviews/${first.id}/score`, { entries: criteria.map((c) => ({ criterionId: c.id, level: "solid", evidence: "Heard it." })), gut: { answer: "yes", note: "" } }, IA.id)).status).toBe(200);
      const letters = state.sent.filter((m) => m.idempotencyKey === `open-proposal:${id}:stage:references`);
      expect(letters).toHaveLength(1);
      expect(state.sent.filter((m) => m.idempotencyKey === `open-proposal:${id}:update:references`)).toEqual([]);
      expect(letters[0].to.email).toBe("ask@example.test");
      expect(letters[0].subject).toContain("referencias");
      expect(letters[0].text).toContain(`${ORIGIN}/application-status/${id}?token=`);
      // Asked twice: refused, and no second letter.
      expect((await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id)).status).toBe(409);
      expect(state.sent.filter((m) => m.idempotencyKey === `open-proposal:${id}:stage:references`)).toHaveLength(1);
    });
  });

  describe("the applicant gives their references", () => {
    it("by the link, once; each goes to the follow-up role and the team hears they arrived", async () => {
      const { id, token } = await withReferences("give@example.test");
      const rows = await refRows(id);
      // Nobody is named an owner (ruling 22, QA round 5): each waits for somebody who may read it to claim it.
      expect(rows.map((r: any) => [r.position, r.name, r.owner_role_id, r.owner_user_id])).toEqual([
        [1, "Ana Reference", "", null],
        [2, "Ben Reference", "", null],
      ]);
      const told = state.notices.filter((n) => n.type === "application_references_in").map((n) => n.userId).sort();
      // "Interviewers + placers" (ruling 22): the placer, the final-call role and the conversation's holder; not the follow-up role.
      expect(told).toEqual([FOUNDER.id, FINAL.id, IA.id].sort());
      // No name or contact rides on a notice.
      expect(JSON.stringify(state.notices)).not.toContain("ana.reference@example.test");
      // THE EDIT (the lead, 27 Nov 2026): while nobody has reached out, a second list replaces the first, and the team
      // is not told twice.
      const noticesBefore = state.notices.length;
      const again = await call("POST", `/api/application-status/${id}/references?token=${encodeURIComponent(token)}`, { references: [REFS[1], REFS[0]] }, null);
      expect(again.status, JSON.stringify(again.body)).toBe(200);
      expect((await refRows(id)).map((r: any) => r.name)).toEqual(["Ben Reference", "Ana Reference"]);
      expect(state.notices.length).toBe(noticesBefore);
      // Once somebody has followed one up, the list is the team's: refused, and nothing changes.
      await q("UPDATE application_references SET followed_up_at = NOW(3) WHERE application_ref = ? AND position = 1", [id]);
      const late = await call("POST", `/api/application-status/${id}/references?token=${encodeURIComponent(token)}`, { references: [REFS[0], REFS[1]] }, null);
      expect(late.status).toBe(409);
      expect((await refRows(id)).map((r: any) => r.name)).toEqual(["Ben Reference", "Ana Reference"]);
      // CONTROL: a wrong token is the same 404 as an unknown ref.
      expect((await call("POST", `/api/application-status/${id}/references?token=nope`, { references: REFS }, null)).status).toBe(404);
    });

    it("refuses a list before references were asked for, and a bad row with its row number", async () => {
      const id = await confirmed("early@example.test");
      await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, FOUNDER.id);
      // A link signed for this application, as the later letters carry: before references are asked for, a list is refused.
      const early = await call("POST", `/api/application-status/${id}/references?token=${encodeURIComponent(signLink("application_status", { ref: id }, 1))}`, { references: REFS }, null);
      expect(early.status).toBe(409);
      expect(early.body.error).toBe("not_asked");
      await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id);
      // The applicant's status link (References' letter waits for the first write-up, QA round 5).
      const linkToken = signLink("application_status", { ref: id }, 1);
      const bad = await call("POST", `/api/application-status/${id}/references?token=${encodeURIComponent(linkToken)}`, { references: [REFS[0], { name: "No Way", email: "no.way@example.test", how: "x" }] }, null);
      expect(bad.status).toBe(400);
      // An email alone is refused: one of WhatsApp, a US phone or Signal too (the lead, 27 Nov 2026).
      expect(bad.body).toMatchObject({ error: "channel", row: 1 });
      const badNumber = await call("POST", `/api/application-status/${id}/references?token=${encodeURIComponent(linkToken)}`, { references: [REFS[0], { name: "No Way", email: "no.way@example.test", usPhone: "12", how: "x" }] }, null);
      expect(badNumber.body).toMatchObject({ error: "contact", row: 1 });
      // The status page asks at least two too (the lead, 19 Nov 2026).
      const one = await call("POST", `/api/application-status/${id}/references?token=${encodeURIComponent(linkToken)}`, { references: [REFS[0]] }, null);
      expect([one.status, one.body.error]).toEqual([400, "too_few"]);
      expect(await refRows(id)).toEqual([]);
    });

    it("the applicant's page shows the step and a count, never the details back", async () => {
      const { id, token } = await withReferences("page@example.test");
      const s = await call("GET", `/api/application-status/${id}?token=${encodeURIComponent(token)}`, undefined, null);
      expect(s.status).toBe(200);
      // Editable while nobody has reached out (the lead, 27 Nov 2026).
      expect(s.body.status.referencesAsked).toEqual({ given: 2, mayAdd: false, mayEdit: true, reached: [false, false] });
      expect(s.body.status.path.map((p: any) => p.label)).toContain("References");
      const text = JSON.stringify(s.body);
      for (const secret of ["Ana Reference", "ana.reference@example.test", "8888", "seed library"]) expect(text).not.toContain(secret);
    });
  });

  describe("who reads the references", () => {
    it("'Interviewers + placers' read the details; the follow-up role's holder with no conversation role and another member get a 404", async () => {
      const { id } = await withReferences("read@example.test");
      // The placer, the final-call role and the first conversation's holder.
      for (const who of [FOUNDER.id, FINAL.id, IA.id]) {
        const w = await walk(id, who);
        expect(w.status, who).toBe(200);
        expect(w.body.walkthrough.references.list.map((r: any) => r.contact)).toEqual(["Email: ana.reference@example.test\nWhatsApp: +506 8888 1234", "Email: ben.reference@example.test\nUS phone: (415) 555-0132"]);
      }
      for (const who of [OUTSIDER.id, HR.id]) {
        const out = await walk(id, who);
        if (out.status === 200) expect(out.body.walkthrough.references.list).toEqual([]);
        else expect(out.status).toBe(404);
        expect(JSON.stringify(out.body)).not.toContain("ana.reference");
      }
    });

    it("NOBODY IS NAMED AN OWNER (ruling 22, QA round 5): the owner door is gone; the member who claims a reference writes its notes, and nobody else", async () => {
      const { id } = await withReferences("owner@example.test");
      const [ana] = await refRows(id);
      expect((await call("POST", `${app(id)}/references/${ana.id}/owner`, { userId: IB.id }, FOUNDER.id)).status).toBe(404);
      // Unclaimed, nobody writes its notes.
      expect((await call("POST", `${app(id)}/references/${ana.id}/notes`, { notes: "Called her.", followedUp: true }, IA.id)).status).toBe(403);
      expect((await call("POST", `${app(id)}/references/${ana.id}/claim`, {}, IA.id)).status).toBe(200);
      // When it was claimed and by whom is kept, once, naming the reference by its id only (the lead, 30 Nov 2026).
      expect((await call("POST", `${app(id)}/references/${ana.id}/claim`, {}, IA.id)).status).toBe(200);
      expect(await q("SELECT subject, actor_user_id, detail_json FROM application_steps WHERE application_ref = ? AND kind = 'ref_claimed'", [id])).toEqual([{ subject: String(ana.id), actor_user_id: IA.id, detail_json: null }]);
      expect((await call("POST", `${app(id)}/references/${ana.id}/notes`, { notes: "Called her.", followedUp: true }, FOUNDER.id)).status).toBe(403);
      const saved = await call("POST", `${app(id)}/references/${ana.id}/notes`, { notes: "Called her. Warm, and keen to swap seeds with the village.", followedUp: true }, IA.id);
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      const after = (await refRows(id))[0];
      expect([after.notes_by, after.notes]).toEqual([IA.id, "Called her. Warm, and keen to swap seeds with the village."]);
    });
  });

  describe("the final conversation and the gathered view", () => {
    it("is one more conversation, held by the final-call role, opened only by the team's move; the final-call role reads every scorecard", async () => {
      const { id } = await withReferences("final@example.test");
      expect((await call("POST", `${app(id)}/final-conversation`, {}, OUTSIDER.id)).status).toBe(403);
      // One conversation open at a time: the Channel Role's is still open, so the move waits (QA round 1).
      const early = await call("POST", `${app(id)}/final-conversation`, {}, FINAL.id);
      expect([early.status, early.body.error]).toEqual([409, "talks_first"]);
      expect((await interviews(id)).map((i: any) => Number(i.is_final))).toEqual([0]);

      // The Channel Role writes up its conversation; nothing opens by itself.
      const ivs = await interviews(id);
      const card = await call("GET", `${app(id)}/scorecards`, undefined, IA.id);
      const criteria = card.body.scorecards.criteria as Array<{ id: string }>;
      const scored = await call("POST", `${app(id)}/interviews/${ivs[0].id}/score`, { entries: criteria.map((c) => ({ criterionId: c.id, level: "solid", evidence: "Heard it." })), gut: { answer: "yes", note: "" } }, IA.id);
      expect(scored.status, JSON.stringify(scored.body)).toBe(200);
      expect((await interviews(id)).map((i: any) => Number(i.is_final))).toEqual([0]);

      // QA ROUND 4, CASE A: references given but not followed up. The page offers no move, and the door refuses the
      // final-call holder too: nothing opens and the proposal stays open to refine.
      const notYet = await call("POST", `${app(id)}/final-conversation`, {}, FINAL.id);
      expect([notYet.status, notYet.body.error]).toEqual([409, "not_references"]);
      expect((await interviews(id)).map((i: any) => Number(i.is_final))).toEqual([0]);
      expect((await walk(id, FINAL.id)).body.walkthrough.you.mayAddFinal).toBe(false);
      // Each owner follows up (fixture: the follow-up itself is tested above).
      await q("UPDATE application_references SET followed_up_at = NOW(3) WHERE application_ref = ?", [id]);
      expect((await walk(id, FINAL.id)).body.walkthrough.you.mayAddFinal).toBe(true);

      // The team moves it to the final conversation: it opens at once and its holder is asked.
      const added = await call("POST", `${app(id)}/final-conversation`, {}, FINAL.id);
      expect(added.status, JSON.stringify(added.body)).toBe(200);
      expect(added.body.opened).toBe(true);
      expect((await interviews(id)).map((i: any) => [i.interviewer_role_id, Number(i.is_final), i.state])).toEqual([
        [roleA, 0, "scored"],
        [roleFinal, 1, "open"],
      ]);
      expect((await call("POST", `${app(id)}/final-conversation`, {}, FINAL.id)).status).toBe(409);
      expect(state.notices.some((n) => n.type === "application_interview_turn" && n.userId === FINAL.id)).toBe(true);
      const ivsAfter = await interviews(id);

      // Gathered: the final-call role reads the scorecard without holding the power to place people in roles, and has not interviewed yet.
      const w = await walk(id, FINAL.id);
      expect(w.body.walkthrough.scorecards.mayRead).toBe(false);
      // CONTROL for the line above: the anchoring rule. The final-call role IS an interviewer now, so it reads after its own card.
      const finalCard = await call("POST", `${app(id)}/interviews/${ivsAfter[1].id}/score`, { entries: criteria.map((c) => ({ criterionId: c.id, level: "strong", evidence: "Clear." })), gut: { answer: "yes", note: "" } }, FINAL.id);
      expect(finalCard.status, JSON.stringify(finalCard.body)).toBe(200);
      const gathered = await walk(id, FINAL.id);
      expect(gathered.body.walkthrough.scorecards.mayRead).toBe(true);
      expect(gathered.body.walkthrough.scorecards.interviews[0].entries[0].evidence).toBe("Heard it.");
      // Ruling 7: the final written up waits for the proposal to be sent to the anchor circle.
      expect(gathered.body.walkthrough.track).toMatchObject({ now: "final_interview", primary: "send_to_circle" });
    });

    it("the final-call role reads the scorecards before any conversation of its own, as the power to place people does", async () => {
      const { id } = await withReferences("gather@example.test");
      const ivs = await interviews(id);
      const card = await call("GET", `${app(id)}/scorecards`, undefined, IA.id);
      const criteria = card.body.scorecards.criteria as Array<{ id: string }>;
      await call("POST", `${app(id)}/interviews/${ivs[0].id}/score`, { entries: criteria.map((c) => ({ criterionId: c.id, level: "solid", evidence: "Heard it." })), gut: { answer: "unsure", note: "Pace." } }, IA.id);
      const w = await walk(id, FINAL.id);
      expect(w.body.walkthrough.scorecards.mayRead).toBe(true);
      expect(w.body.walkthrough.scorecards.interviews[0].gut).toEqual({ answer: "unsure", note: "Pace." });
      // CONTROL: with the setting cleared, the same reader is nobody to this application.
      await variable("org.final_call_role", "");
      expect((await walk(id, FINAL.id)).status).toBe(404);
      await variable("org.final_call_role", roleFinal);
    });
  });

  describe("my next steps and moving on to a later step (14 Dec 2026)", () => {
    const steps = (as: string) => call("GET", "/api/governance/applications/next-steps", undefined, as);
    const reads = (id: string, who: string) => q("SELECT read_at FROM application_reads WHERE ref = ? AND user_id = ?", [id, who]);
    const stepKinds = async (id: string) => (await q("SELECT kind FROM application_steps WHERE application_ref = ?", [id])).map((r: any) => String(r.kind));

    it("names what waits on each reader, the same on the walkthrough and the list, and the list marks nothing read", async () => {
      const id = await confirmed("steps@example.test");
      // The conversation's holder writes it up; the placer shortlists (the default track: the first reply too).
      const iv = (await walk(id, IA.id)).body.walkthrough;
      expect(iv.yourSteps).toEqual(["score"]);
      expect(iv.scoreRole).toBe("Channel Role");
      expect((await walk(id, FOUNDER.id)).body.walkthrough.yourSteps).toEqual(expect.arrayContaining(["shortlist"]));
      const mine = (await steps(IA.id)).body.rows.find((r: any) => r.ref === id);
      expect(mine).toMatchObject({ firstName: "Rowan", stage: "review", acts: ["score"], scoreRole: "Channel Role" });
      // What is due now is its own answer: the first reply comes first here, so nothing waits on the interviewer yet, and the
      // placer's is that reply alone, never the shortlist after it.
      expect(iv.waiting).toEqual(mine.waiting);
      expect(mine.waiting).toEqual([]);
      const placers = (await steps(FOUNDER.id)).body.rows.find((r: any) => r.ref === id);
      expect(placers.waiting).toEqual((await walk(id, FOUNDER.id)).body.walkthrough.waiting);
      expect(placers.waiting).not.toContain("shortlist");
      // Nobody else's list carries it, and an outsider's carries nothing of it.
      expect((await steps(OUTSIDER.id)).body.rows.some((r: any) => r.ref === id)).toBe(false);
      expect((await steps(OUTSIDER.id)).status).toBe(200);
      // The list peeks: HR has never read it, and still has not. CONTROL: the walkthrough itself marks it read.
      await steps(HR.id);
      await steps(FOUNDER.id);
      expect(await reads(id, FOUNDER.id)).toHaveLength(1);
      const fresh = await confirmed("steps-peek@example.test");
      await steps(FOUNDER.id);
      expect(await reads(fresh, FOUNDER.id)).toHaveLength(0);
      await walk(fresh, FOUNDER.id);
      expect(await reads(fresh, FOUNDER.id)).toHaveLength(1);
    });

    it("asks the village no question more often because more proposals wait", async () => {
      /** How often each question reached the database while `work` ran. */
      const askedBy = async (work: () => Promise<unknown>) => {
        const spy = vi.spyOn(pool, "query");
        await work();
        const times = new Map<string, number>();
        for (const c of spy.mock.calls) {
          const a = JSON.stringify([c[0], c[1] ?? null]);
          times.set(a, (times.get(a) ?? 0) + 1);
        }
        spy.mockRestore();
        return times;
      };
      const oftener = (now: Map<string, number>, before: Map<string, number>) => Array.from(now).filter(([a, n]) => n > Math.max(2, before.get(a) ?? 0));
      let rows = 0;
      const list = async () => void (rows = (await steps(FOUNDER.id)).body.rows.length);

      const ids = [await confirmed("steps-once-1@example.test")];
      const few = await askedBy(list);
      const had = rows;
      for (const n of [2, 3, 4]) ids.push(await confirmed(`steps-once-${n}@example.test`));
      const more = await askedBy(list);
      expect(rows).toBe(had + 3);
      expect(oftener(more, few)).toEqual([]);
      // CONTROL: read one by one, as each application's own page is, the village's questions do come again for each of
      // them. Who is signed in is left out here: that door asks it on every request.
      const single = await askedBy(() => walk(ids[0], FOUNDER.id));
      const each = await askedBy(async () => {
        for (const id of ids) await walk(id, FOUNDER.id);
      });
      expect(oftener(each, single).filter(([a]) => !/\busers\b/.test(a)).length).toBeGreaterThan(0);
    });

    it("to References and proposal: the conversation done offline, shortlisted, references asked, and that letter goes once", async () => {
      const id = await confirmed("move-refs@example.test");
      const move = (as: string, to: unknown = "references") => call("POST", `${app(id)}/move-on`, { to }, as);
      // Only those who answer the shortlist, and only to a step the move knows.
      expect((await move(OUTSIDER.id)).status).toBe(403);
      expect((await move(HR.id)).status).toBe(403);
      expect((await move(FOUNDER.id, "agreement")).status).toBe(400);
      expect((await move(FOUNDER.id, "start")).status).toBe(400);
      expect(state.sent.some((m) => m.idempotencyKey.startsWith(`open-proposal:${id}:stage:`))).toBe(false);
      const ok = await move(FOUNDER.id);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body).toMatchObject({ to: "references", from: "review", shortlisted: true, skipped: ["Channel Role"] });
      const [first] = await interviews(id);
      expect(first.state).toBe("skipped");
      expect(await stepKinds(id)).toEqual(expect.arrayContaining(["moved_on", "shortlist", "refs_asked", "interview"]));
      // No scorecard was written for the conversation jumped over.
      expect(await q("SELECT id FROM application_scores WHERE application_ref = ?", [id])).toEqual([]);
      const letters = state.sent.filter((m) => m.idempotencyKey === `open-proposal:${id}:stage:references`);
      expect(letters).toHaveLength(1);
      expect(letters[0].to.email).toBe("move-refs@example.test");
      const w = (await walk(id, FOUNDER.id)).body.walkthrough;
      expect(w.track.now).toBe("references");
      expect(w.shortlist).toBe("yes");
      // Already there: refused, and no second letter.
      expect((await move(FOUNDER.id)).status).toBe(409);
      expect(state.sent.filter((m) => m.idempotencyKey === `open-proposal:${id}:stage:references`)).toHaveLength(1);
    });

    it("to Final conversation: every conversation before done offline, the final opened for the final-call role, and its letter goes", async () => {
      const id = await confirmed("move-final@example.test");
      const ok = await call("POST", `${app(id)}/move-on`, { to: "final_interview" }, FOUNDER.id);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      const list = await interviews(id);
      expect(list.map((i: any) => [i.interviewer_role_id, Number(i.is_final), i.state])).toEqual([
        [roleA, 0, "skipped"],
        [roleFinal, 1, "open"],
      ]);
      expect((await walk(id, FOUNDER.id)).body.walkthrough.track.now).toBe("final_interview");
      expect(state.sent.filter((m) => m.idempotencyKey === `open-proposal:${id}:stage:final_interview`)).toHaveLength(1);
      // References and proposal's letter never went: that step was jumped over.
      expect(state.sent.some((m) => m.idempotencyKey === `open-proposal:${id}:stage:references`)).toBe(false);
      // The final conversation is the final-call role's now. Nobody can book it here, so they owe the applicant times first.
      const finalRole = (await walk(id, FINAL.id)).body.walkthrough;
      expect(finalRole.waiting).toEqual(["write_times"]);
      expect(finalRole.yourSteps).not.toContain("score");
      // CONTROL: with a booking link the applicant books it, and the write-up is what the role does after.
      await q("UPDATE org_roles SET booking_url = ? WHERE id = ?", ["https://cal.example.test/final", roleFinal]);
      try {
        const linked = (await walk(id, FINAL.id)).body.walkthrough;
        expect(linked.waiting).toEqual([]);
        expect(linked.yourSteps).toContain("score");
      } finally {
        await q("UPDATE org_roles SET booking_url = NULL WHERE id = ?", [roleFinal]);
      }
      expect((await call("POST", `${app(id)}/move-on`, { to: "references" }, FOUNDER.id)).status).toBe(409);
    });

    it("a proposal not shortlisted is decided on its page, never moved on", async () => {
      const id = await confirmed("move-no@example.test");
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "no" }, FOUNDER.id)).status).toBe(200);
      const r = await call("POST", `${app(id)}/move-on`, { to: "references" }, FOUNDER.id);
      expect(r.status).toBe(409);
      expect(r.body.error).toBe("not_shortlisted");
      expect((await interviews(id))[0].state).toBe("open");
    });
  });

  describe("a person's own agent asks to move an application on (the lead, 15 Dec 2026)", () => {
    const preview = (id: string, as: string, to = "references") => call("GET", `${app(id)}/move-on?to=${to}`, undefined, as);
    const stepKinds = async (id: string) => (await q("SELECT kind FROM application_steps WHERE application_ref = ?", [id])).map((r: any) => String(r.kind)).sort();
    const stageLetters = (id: string) => state.sent.filter((m) => m.idempotencyKey.startsWith(`open-proposal:${id}:stage:`));
    const askStatus = async (askId: string) => String((await q("SELECT status FROM agent_write_confirmations WHERE id = ?", [askId]))[0].status);
    /** What move_applications_on files, by default, (server/lib/agentMcpMoveOn.ts), for `holder`, from the move as `reader` sees it. */
    const ask = async (id: string, holder: string, to: "references" | "final_interview" = "references", reader: string = holder) => {
      const p = (await preview(id, reader, to)).body.preview as MoveOnPreview;
      const says = moveOnAskSays(p);
      const { row } = await askConfirmation(pool, {
        holderUserId: holder, tokenId: null, tool: "move_applications_on", kind: "move_on", method: "POST", path: `${app(id)}/move-on`,
        echoHash: echoHash(moveOnEchoOf(p)), summary: moveOnAskSummary(p), platformSays: says,
        detail: { move: { ref: id, first: p.first, from: p.from, to, says } }, agentSays: null, ttlMs: 60 * 60_000,
      });
      return row.id;
    };
    const yes = (id: string, askId: string, as: string, to = "references") => call("POST", `${app(id)}/move-on`, { to, confirmation: askId }, as);

    it("the read and the ask write nothing and send nothing, and say in words which letter goes to whom", async () => {
      const id = await confirmed("ask-quiet@example.test");
      const kinds = await stepKinds(id);
      const sent = state.sent.length;
      const r = await preview(id, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.preview).toMatchObject({ ref: id, first: "Rowan", from: "review", to: "references", skipped: ["Channel Role"], shortlisted: true });
      expect(r.body.preview.letter).toBe("Rowan gets the References and proposal letter: it asks for their references.");
      // A first name only: no address reaches the agent.
      expect(JSON.stringify(r.body)).not.toContain("@");
      const fin = (await preview(id, FOUNDER.id, "final_interview")).body.preview;
      expect(fin.letter).toBe("Rowan gets the Final conversation letter, with the booking link for the conversation with the Final Call Role role, and that role is told.");
      await ask(id, FOUNDER.id);
      expect(await stepKinds(id)).toEqual(kinds);
      expect(state.sent.length).toBe(sent);
      expect((await interviews(id))[0].state).toBe("open");
    });

    it("the person's Yes moves it and sends exactly one letter, and spends the ask", async () => {
      const id = await confirmed("ask-yes@example.test");
      const askId = await ask(id, FOUNDER.id);
      const r = await yes(id, askId, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ to: "references", from: "review", shortlisted: true, skipped: ["Channel Role"] });
      expect(stageLetters(id).map((m) => m.idempotencyKey)).toEqual([`open-proposal:${id}:stage:references`]);
      expect(await askStatus(askId)).toBe("spent");
      // The same ask again: gone, and no second letter.
      expect((await yes(id, askId, FOUNDER.id)).status).toBe(404);
      expect(stageLetters(id)).toHaveLength(1);
    });

    it("a No leaves it as it was, and nothing goes", async () => {
      const id = await confirmed("ask-no@example.test");
      const askId = await ask(id, FOUNDER.id);
      expect(await decideConfirmation(pool, askId, FOUNDER.id, "declined")).toBe(true);
      const r = await yes(id, askId, FOUNDER.id);
      expect(r.status).toBe(404);
      expect(r.body.error).toBe("ask_not_found");
      expect((await interviews(id))[0].state).toBe("open");
      expect(stageLetters(id)).toEqual([]);
    });

    it("refuses a member without the power, an unknown reference, and another member's ask", async () => {
      const id = await confirmed("ask-refused@example.test");
      // Without the power to move it: no read of the move, and an ask of their own moves nothing.
      expect((await preview(id, HR.id)).status).toBe(403);
      expect((await preview(id, OUTSIDER.id)).status).toBe(403);
      const theirs = await ask(id, HR.id, "references", FOUNDER.id);
      expect((await yes(id, theirs, HR.id)).status).toBe(403);
      // An unknown reference: nothing to read, and no ask matches it.
      expect((await preview("op-00000000000000000000", FOUNDER.id)).status).toBe(404);
      const mine = await ask(id, FOUNDER.id);
      expect((await yes("op-00000000000000000000", mine, FOUNDER.id)).status).toBe(404);
      // An ask for this application, pressed on another one: refused, and the other is not moved.
      const elsewhere = await confirmed("ask-elsewhere@example.test");
      expect((await yes(elsewhere, mine, FOUNDER.id)).status).toBe(404);
      expect((await interviews(elsewhere))[0].state).toBe("open");
      // Another member's ask, pressed by somebody who could move it themselves: refused, and it still waits.
      state.powerHolders = [FOUNDER.id, IB.id];
      const other = await call("POST", `${app(id)}/move-on`, { to: "references", confirmation: mine }, IB.id);
      expect(other.status).toBe(404);
      expect(other.body.error).toBe("ask_not_found");
      expect(await askStatus(mine)).toBe("waiting");
      expect((await interviews(id))[0].state).toBe("open");
      expect(stageLetters(id)).toEqual([]);
    });

    it("refuses an ask the application has moved past since it was asked, and the plain Yes never spends one", async () => {
      const id = await confirmed("ask-changed@example.test");
      const askId = await ask(id, FOUNDER.id);
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, FOUNDER.id)).status).toBe(200);
      const r = await yes(id, askId, FOUNDER.id);
      expect(r.status).toBe(409);
      expect(r.body.error).toBe("ask_changed");
      expect(await askStatus(askId)).toBe("waiting");
      expect(stageLetters(id).some((m) => m.idempotencyKey.endsWith(":stage:references"))).toBe(false);
    });
  });

  /**
   * ON THE PERSON'S EXPRESS PERMISSION, QUOTED (the lead, 15 Dec 2026, items 116 and 125: "A with B - as as a fallback
   * unless I give express permission to do it, which I have for this round, then it's option B"; the lane's person,
   * 16 Dec 2026: "YEs to them all"). Through the connector, move_applications_on's second call posts the move with
   * approvedBy, approvalNote and what it showed. Each control fails if the rule it names is taken away.
   */
  describe("a person's own agent moves an application on, on their quoted word", () => {
    const APPROVAL = { approvedBy: "Fern", approvalNote: "Yes, move Rowan on to references and send the letter." };
    const viaConnector = async (method: string, p: string, body: unknown, as: string) => {
      state.viewer = as;
      try {
        const res = await fetch(`${base}${p}`, { method, headers: { "x-village-connector": "1", "content-type": "application/json" }, body: JSON.stringify(body) }); // module-review-ok: a test calling its own local server, never an outside host
        return { status: res.status, body: (await res.json().catch(() => null)) as any };
      } finally {
        state.viewer = null;
      }
    };
    const shownOf = async (id: string, as: string, to = "references") => echoHash(moveOnEchoOf((await call("GET", `${app(id)}/move-on?to=${to}`, undefined, as)).body.preview as MoveOnPreview));
    const stageLetters = (id: string) => state.sent.filter((m) => m.idempotencyKey.startsWith(`open-proposal:${id}:stage:`));
    const movedOn = async (id: string) => (await q("SELECT detail_json FROM application_steps WHERE application_ref = ? AND kind = 'moved_on'", [id])).map((r: any) => (typeof r.detail_json === "string" ? JSON.parse(r.detail_json) : r.detail_json));
    const audits = (id: string) => q("SELECT text, actor_user_id, actor_kind, audience FROM health_events WHERE entity_ref = ? AND kind = 'application.moved_by_agent'", [id]);

    it("moves it and sends exactly one letter, and the step, the timeline and the audit keep the quoted words", async () => {
      const id = await confirmed("agent-move@example.test");
      const r = await viaConnector("POST", `${app(id)}/move-on`, { to: "references", ...APPROVAL, shown: await shownOf(id, FOUNDER.id) }, FOUNDER.id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ to: "references", from: "review", shortlisted: true });
      expect(stageLetters(id).map((m) => m.idempotencyKey)).toEqual([`open-proposal:${id}:stage:references`]);
      expect(await movedOn(id)).toEqual([expect.objectContaining({ to: "references", agent: APPROVAL })]);
      const a = await audits(id);
      expect(a).toHaveLength(1);
      expect(a[0]).toMatchObject({ actor_user_id: FOUNDER.id, actor_kind: "agent", audience: "admin" });
      expect(String(a[0].text)).toContain(APPROVAL.approvalNote);
      const t = await timelineFor({ getPool: () => pool, nameOf: async () => "Fern" } as any, id, { withVotes: false });
      expect(t!.entries.find((e) => e.event === "moved_on")).toMatchObject({ stage: "references", agent: { approvedBy: "Fern", note: APPROVAL.approvalNote } });
      // Again with the same words: it is already there, and no second letter goes.
      expect((await viaConnector("POST", `${app(id)}/move-on`, { to: "references", ...APPROVAL, shown: "x" }, FOUNDER.id)).status).not.toBe(200);
      expect(stageLetters(id)).toHaveLength(1);
    });

    it("refuses with no approval, half of one, or an empty one, at the door, and nothing moves", async () => {
      const id = await confirmed("agent-move-none@example.test");
      const shown = await shownOf(id, FOUNDER.id);
      for (const body of [{ to: "references", shown }, { to: "references", shown, approvedBy: "Fern" }, { to: "references", shown, approvedBy: "Fern", approvalNote: " " }]) {
        const r = await viaConnector("POST", `${app(id)}/move-on`, body, FOUNDER.id);
        expect(r.status, JSON.stringify(body)).toBe(403);
        expect(r.body.error).toBe("person_only");
      }
      expect((await interviews(id))[0].state).toBe("open");
      expect(stageLetters(id)).toEqual([]);
      expect(await audits(id)).toEqual([]);
    });

    it("refuses without what was shown, or when it has changed since, and nothing moves", async () => {
      const id = await confirmed("agent-move-shown@example.test");
      const shown = await shownOf(id, FOUNDER.id);
      const none = await viaConnector("POST", `${app(id)}/move-on`, { to: "references", ...APPROVAL }, FOUNDER.id);
      expect(none.status).toBe(400);
      expect(none.body.error).toBe("shown");
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, FOUNDER.id)).status).toBe(200);
      const stale = await viaConnector("POST", `${app(id)}/move-on`, { to: "references", ...APPROVAL, shown }, FOUNDER.id);
      expect(stale.status).toBe(409);
      expect(stale.body.error).toBe("shown_changed");
      expect(stageLetters(id).some((m) => m.idempotencyKey.endsWith(":stage:references"))).toBe(false);
      expect(await movedOn(id)).toEqual([]);
    });

    it("refuses a member without the power and an unknown reference, quote or not", async () => {
      const id = await confirmed("agent-move-refused@example.test");
      const shown = await shownOf(id, FOUNDER.id);
      for (const who of [HR.id, OUTSIDER.id]) expect((await viaConnector("POST", `${app(id)}/move-on`, { to: "references", ...APPROVAL, shown }, who)).status, who).toBe(403);
      expect((await viaConnector("POST", `${app("op-00000000000000000000")}/move-on`, { to: "references", ...APPROVAL, shown }, FOUNDER.id)).status).toBe(404);
      expect((await interviews(id))[0].state).toBe("open");
      expect(stageLetters(id)).toEqual([]);
    });

    it("never presses the person's waiting ask: a connector call carrying it moves only by what it showed, and the ask still waits", async () => {
      const id = await confirmed("agent-move-ask@example.test");
      const p = (await call("GET", `${app(id)}/move-on?to=references`, undefined, FOUNDER.id)).body.preview as MoveOnPreview;
      const { row } = await askConfirmation(pool, {
        holderUserId: FOUNDER.id, tokenId: null, tool: "move_applications_on", kind: "move_on", method: "POST", path: `${app(id)}/move-on`,
        echoHash: echoHash(moveOnEchoOf(p)), summary: moveOnAskSummary(p), platformSays: moveOnAskSays(p),
        detail: { move: { ref: id, first: p.first, from: p.from, to: "references", says: moveOnAskSays(p) } }, agentSays: null, ttlMs: 60 * 60_000,
      });
      const r = await viaConnector("POST", `${app(id)}/move-on`, { to: "references", confirmation: row.id, ...APPROVAL }, FOUNDER.id);
      expect(r.status).toBe(400);
      expect(String((await q("SELECT status FROM agent_write_confirmations WHERE id = ?", [row.id]))[0].status)).toBe("waiting");
      expect(stageLetters(id)).toEqual([]);
    });
  });

  describe("the admin list", () => {
    it("ADOPTED PEOPLE STAY IN START UNTIL THEIR FIRST WEEK IS DONE (the lead, 30 Nov 2026)", async () => {
      const adopt = async (email: string, daysAgo: number, startNow: boolean) => {
        const id = await confirmed(email);
        const at = new Date(Date.now() - daysAgo * 86_400_000);
        await q("UPDATE open_role_proposals SET status = 'adopted', decided_at = ?, target_season_id = 's-now' WHERE id = ?", [at, id]);
        await q("INSERT INTO application_steps (application_ref, kind, subject, stamped_at, detail_json) VALUES (?, 'decided', '', ?, ?)", [id, at, JSON.stringify({ how: "adopted" })]);
        // Started on the day of adoption; without it the start rule gives the next season's first day (2037 here).
        if (startNow) await q("INSERT INTO application_steps (application_ref, kind, subject, stamped_at) VALUES (?, 'start_now', '', ?)", [id, at]);
        return id;
      };
      const fresh = await adopt("start-fresh@example.test", 2, true);
      const done = await adopt("start-done@example.test", 400, true);
      const later = await adopt("start-later@example.test", 400, false);
      const desk = await call("GET", "/api/admin/open-proposals", undefined, FOUNDER.id);
      expect(desk.status).toBe(200);
      const ids = desk.body.proposals.map((p: any) => p.id);
      expect(desk.body.proposals.find((p: any) => p.id === fresh)?.stage).toMatchObject({ key: "start" });
      // The first week is over: it leaves the list.
      expect(ids).not.toContain(done);
      // Adopted long ago, but the start day the letter gave has not come: still in Start.
      expect(desk.body.proposals.find((p: any) => p.id === later)?.stage).toMatchObject({ key: "start" });
    });

    it("THE BOARD'S FILTERS READ FACTS ONLY (the lead, 30 Nov 2026): language, a voice, references in, a booking, each role's circle", async () => {
      const id = await confirmed("filters@example.test");
      const read = async () => (await call("GET", "/api/admin/open-proposals", undefined, FOUNDER.id)).body.proposals.find((p: any) => p.id === id);
      const before = await read();
      expect(before).toMatchObject({ language: "en", hasVoice: false, referencesGiven: false, booked: false });
      expect(typeof before.roles[0].circle).toBe("string");
      await q("INSERT INTO application_steps (application_ref, kind, subject, stamped_at) VALUES (?, 'refs_given', '', NOW(3))", [id]);
      await q("UPDATE application_interviews SET booked_at = NOW(3) WHERE application_ref = ? LIMIT 1", [id]);
      const after = await read();
      expect(after).toMatchObject({ referencesGiven: true, booked: true });
    });

    it("MARKS A ROLE OFFERED AS A FUTURE VENTURE on the desk row, for the board's Ventures tab (the lead, 30 Nov 2026)", async () => {
      const id = await confirmed("venture@example.test");
      const row = async () => (await call("GET", "/api/admin/open-proposals", undefined, FOUNDER.id)).body.proposals.find((p: any) => p.id === id);
      expect((await row()).roles[0].futureVenture).toBeUndefined();
      // module-review-ok: a test fixture, the role turned into a future venture for this case only.
      await q("UPDATE org_roles SET future_venture = 1 WHERE id = ?", [gate]);
      try {
        expect((await row()).roles[0].futureVenture).toBe(true);
      } finally {
        // module-review-ok: the fixture put back.
        await q("UPDATE org_roles SET future_venture = 0 WHERE id = ?", [gate]);
      }
    });

    it("THE WAITS LINE NAMES THE ROLE that places people, never their holders in general (the lead, 30 Nov 2026)", async () => {
      // module-review-ok: a test fixture, one permission group carrying the power to place people.
      await q("INSERT INTO roles (id, name, description, capabilities, sort_order) VALUES (?,?,?,?,?)", ["grp-placing", "Stewards Group", "", JSON.stringify(["org.seat"]), 99]);
      try {
        const id = await confirmed("names-role@example.test");
        const desk = await call("GET", "/api/admin/open-proposals", undefined, FOUNDER.id);
        const row = desk.body.proposals.find((p: any) => p.id === id);
        expect(row.stage.who).toContain("Stewards Group");
        expect(row.stage.who).not.toMatch(/holders of the power/);
      } finally {
        await q("DELETE FROM roles WHERE id = ?", ["grp-placing"]);
      }
    });

    it("carries each application's stage and who acts next, by role", async () => {
      const { id } = await withReferences("desk@example.test");
      const desk = await call("GET", "/api/admin/open-proposals", undefined, FOUNDER.id);
      expect(desk.status).toBe(200);
      const row = desk.body.proposals.find((p: any) => p.id === id);
      expect(row.stage).toMatchObject({ key: "references", label: "References and proposal" });
      expect(row.stage.who).toContain("People and Operations");
    });
  });

  describe("the references go with the application", () => {
    it("anonymising one proposal deletes them at once", async () => {
      const { id } = await withReferences("anon@example.test");
      expect(await refRows(id)).toHaveLength(2);
      await anonymiseOpenProposal(pool, id, new Date());
      expect(await refRows(id)).toEqual([]);
    });

    it("clearing the review deletes them, and an erased member's notes and name leave", async () => {
      const { id } = await withReferences("erase@example.test");
      const [ana] = await refRows(id);
      await call("POST", `${app(id)}/references/${ana.id}/owner`, { userId: IB.id }, FOUNDER.id);
      await call("POST", `${app(id)}/references/${ana.id}/notes`, { notes: "Spoke with her.", followedUp: true }, IB.id);
      await forgetMemberReview(pool, IB.id, new Date());
      const after = (await refRows(id))[0];
      expect([after.owner_user_id, after.notes, after.notes_by]).toEqual([null, null, null]);
      // CONTROL: the other reference was untouched by the erasure.
      expect((await refRows(id))[1].name).toBe("Ben Reference");
      await clearReviewOf(pool, [id], new Date());
      expect(await refRows(id)).toEqual([]);
    });
  });
  describe("a member's first long-term role (the lead, 19 Nov 2026)", () => {
    /** A member's own application (`sa-` ref) for the Channel Role, waiting on a holder. */
    const memberApplication = async (id: string, candidate: string, status: "awaiting-holder" | "adopted" = "awaiting-holder") => {
      await insertApplication(pool, { id, candidateUserId: candidate, proposedBy: candidate, seatIds: [roleA], note: null, deliverables: null, settings: { v: 1 } as any, settingsHash: "h", termEndsAt: new Date("2036-12-01T00:00:00Z"), termSeasonId: "s-now", termFollowsSeason: false, startsAt: null, status });
      return id;
    };
    const mine = (id: string, as: string) => call("GET", `${app(id)}/references/mine`, undefined, as);

    it("a member holding no role is asked for references with no shortlist, gives them on their own page, and the team walks them", async () => {
      const id = await memberApplication("sa-firstrole-0001", NEWBIE.id);
      // Before anyone asks: the walkthrough shows the references step, and the member's own read says nothing is asked.
      const before = await walk(id, FOUNDER.id);
      expect(before.status, JSON.stringify(before.body)).toBe(200);
      expect(before.body.walkthrough.track.stages.map((x: any) => x.key)).toEqual(["received", "references", "agreement", "start"]);
      expect(before.body.walkthrough.track.primary).toBe("ask_references");
      expect(before.body.walkthrough.you).toMatchObject({ mayAskReferences: true, mayShortlist: false, mayAddFinal: false });
      expect((await mine(id, NEWBIE.id)).body.references).toBeNull();
      // Only the power to place people asks; the member may not ask for themselves.
      expect((await call("POST", `${app(id)}/references/ask`, {}, OUTSIDER.id)).status).toBe(403);
      const asked = await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id);
      expect(asked.status, JSON.stringify(asked.body)).toBe(200);
      // The member hears it on their bell, linked to their application's form. No email: they are a member.
      const bell = state.notices.find((n) => n.type === "application_references_asked");
      expect(bell?.userId).toBe(NEWBIE.id);
      expect(bell?.link).toBe(`/role-applications/${id}#your-references`);
      expect(state.sent.filter((m) => m.idempotencyKey.includes(id))).toEqual([]);
      expect((await mine(id, NEWBIE.id)).body.references).toEqual({ asked: true, given: null, mayAdd: true });
      // CONTROL: nobody else reads the member's own count.
      expect((await mine(id, OUTSIDER.id)).body.references).toBeNull();
      // Another member cannot give them for the applicant.
      expect((await call("POST", `${app(id)}/references`, { references: REFS }, OUTSIDER.id)).status).toBe(404);
      // At least two (the lead, 19 Nov 2026): one alone is refused, and nothing is kept.
      const one = await call("POST", `${app(id)}/references`, { references: [REFS[0]] }, NEWBIE.id);
      expect([one.status, one.body.error]).toEqual([400, "too_few"]);
      expect(await refRows(id)).toEqual([]);
      const given = await call("POST", `${app(id)}/references`, { references: REFS }, NEWBIE.id);
      expect(given.status, JSON.stringify(given.body)).toBe(200);
      expect((await mine(id, NEWBIE.id)).body.references).toEqual({ asked: true, given: 2, mayAdd: false });
      // Nobody is named an owner (ruling 22); the placers read the details; the applicant and an outsider get a 404.
      const rows = await refRows(id);
      expect(rows.map((r: any) => r.owner_role_id)).toEqual(["", ""]);
      const w = await walk(id, FOUNDER.id);
      expect(w.body.walkthrough.references.list.map((r: any) => r.contact)).toEqual(["Email: ana.reference@example.test\nWhatsApp: +506 8888 1234", "Email: ben.reference@example.test\nUS phone: (415) 555-0132"]);
      expect(w.body.walkthrough.track.now).toBe("references");
      expect((await walk(id, NEWBIE.id)).status).toBe(404);
      expect((await walk(id, OUTSIDER.id)).status).toBe(404);
      // A shortlist or a final conversation has no place on a member application.
      expect((await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, FOUNDER.id)).status).toBe(404);
      expect((await call("POST", `${app(id)}/final-conversation`, {}, FOUNDER.id)).status).toBe(404);
    });

    it("D2: a member application's notice links land on its page's walkthrough, never on scorecards it does not draw", async () => {
      const id = "sa-firstrole-0002";
      expect(scorecardHref(id)).toBe(`/role-applications/${id}#walkthrough`);
      expect(walkthroughHref(id)).toBe(`/role-applications/${id}#walkthrough`);
      // CONTROL: an open proposal's page draws the scorecards, and its links still land there.
      expect(scorecardHref("op-0123456789abcdef0123")).toBe("/open-proposals/op-0123456789abcdef0123#scorecards");
    });

    it("CONTROL: a member who already holds a role is not asked, and their application has no walkthrough", async () => {
      const id = await memberApplication("sa-heldrole-0001", IA.id);
      expect((await walk(id, FOUNDER.id)).status).toBe(404);
      const asked = await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id);
      expect(asked.status).toBe(409);
      expect(asked.body.error).toBe("first_role_only");
      expect(await q("SELECT kind FROM application_steps WHERE application_ref = ?", [id])).toEqual([]);
    });

    it("a member's references go 90 days after the application is decided, by the tidy run; a newer decision keeps them", async () => {
      const old = await memberApplication("sa-retain-old-0001", NEWBIE.id);
      const fresh = await memberApplication("sa-retain-new-0001", NEWBIE.id);
      for (const id of [old, fresh]) {
        expect((await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id)).status).toBe(200);
        expect((await call("POST", `${app(id)}/references`, { references: REFS }, NEWBIE.id)).status).toBe(200);
      }
      const day = 24 * 60 * 60_000;
      const now = new Date();
      await q("UPDATE seat_applications SET status = 'adopted', decided_at = ? WHERE id = ?", [new Date(now.getTime() - 91 * day), old]);
      await q("UPDATE seat_applications SET status = 'not-adopted', decided_at = ? WHERE id = ?", [new Date(now.getTime() - 10 * day), fresh]);
      const said = await tidyOpenProposals(pool, now);
      expect(await refRows(old)).toEqual([]);
      expect(said).toContain("2 member application references deleted");
      // CONTROL: decided ten days ago, its references stay until their 90 days are up.
      expect(await refRows(fresh)).toHaveLength(2);
    });

    it("a decided member application takes no references, and an erased member's references go", async () => {
      const done = await memberApplication("sa-decided-0001", NEWBIE.id, "adopted");
      expect((await call("POST", `${app(done)}/references/ask`, {}, FOUNDER.id)).status).toBe(409);
      const id = await memberApplication("sa-erase-0001", NEWBIE.id);
      expect((await call("POST", `${app(id)}/references/ask`, {}, FOUNDER.id)).status).toBe(200);
      expect((await call("POST", `${app(id)}/references`, { references: REFS }, NEWBIE.id)).status).toBe(200);
      expect(await refRows(id)).toHaveLength(2);
      await forgetMemberReview(pool, NEWBIE.id, new Date());
      expect(await refRows(id)).toEqual([]);
    });
  });
  describe("the conversation guide (0417)", () => {
    const notesOf = (id: string) => q("SELECT item_key, author_user_id, note FROM application_guide_notes WHERE application_ref = ? ORDER BY id", [id]);
    const note = (id: string, key: string, text: string, as: string | null) => call("POST", `${app(id)}/guide-notes`, { key, note: text }, as);

    it("is made from the role's criteria and qualities, for the reviewers and the final-call role only", async () => {
      await saveSections(pool, gate, { ...EMPTY_SECTIONS, qualities: ["Listens before answering"] }, FOUNDER.id);
      const id = await confirmed("guide@example.test");
      for (const who of [FOUNDER.id, FINAL.id]) {
        const w = await walk(id, who);
        expect(w.status, who).toBe(200);
        expect(w.body.walkthrough.guide.items).toEqual([
          { key: "c:c1", kind: "criterion", text: "Keeps the village's pace" },
          { key: "q:1", kind: "quality", text: "Listens before answering" },
        ]);
      }
      // The follow-up role may read its own references and nothing of the guide; a stranger gets the 404.
      expect((await walk(id, OUTSIDER.id)).status).toBe(404);
      expect((await note(id, "c:c1", "A note", OUTSIDER.id)).status).toBe(403);
      expect((await note(id, "c:c1", "A note", HR.id)).status).toBe(403);
      expect(await notesOf(id)).toEqual([]);
    });

    it("keeps one note per reviewer and line, read by the others, and nothing in it is a score, a rank or a rating", async () => {
      const id = await confirmed("guide2@example.test");
      expect((await note(id, "c:c1", "She answered with an example from the seed library.", FOUNDER.id)).status).toBe(200);
      expect((await note(id, "c:c1", "Clear about the hours.", FINAL.id)).status).toBe(200);
      // Saving again replaces the writer's own note; it does not add a second.
      expect((await note(id, "c:c1", "She gave two examples from the seed library.", FOUNDER.id)).status).toBe(200);
      expect(await notesOf(id)).toHaveLength(2);
      const w = await walk(id, FINAL.id);
      const guide = w.body.walkthrough.guide;
      expect(guide.notes).toEqual([
        { key: "c:c1", by: "Flor", note: "Clear about the hours.", mine: true },
        { key: "c:c1", by: "Fern", note: "She gave two examples from the seed library.", mine: false },
      ].sort((a, b) => (a.by === "Fern" ? -1 : 1) - (b.by === "Fern" ? -1 : 1)));
      // The served shapes carry words only: no level, score, rank or rating anywhere in the guide.
      expect(Object.keys(guide.items[0]).sort()).toEqual(["key", "kind", "text"]);
      expect(Object.keys(guide.notes[0]).sort()).toEqual(["by", "key", "mine", "note"]);
      expect(JSON.stringify(guide)).not.toMatch(/"(score|level|rank|rating|total)/i);
      // CONTROL: the table itself has no column to hold one.
      const cols = (await q("SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'application_guide_notes'")).map((r: any) => String(r.c));
      expect(cols.length).toBeGreaterThan(3);
      expect(cols.filter((c) => /score|level|rank|rating|grade|total/i.test(c))).toEqual([]);
    });

    it("refuses a line that is not on the guide and a note that is too long, and an empty note clears the line", async () => {
      const id = await confirmed("guide3@example.test");
      expect((await note(id, "c:nope", "x", FOUNDER.id)).status).toBe(400);
      expect((await note(id, "c:c1", "x".repeat(1001), FOUNDER.id)).status).toBe(400);
      expect(await notesOf(id)).toEqual([]);
      expect((await note(id, "c:c1", "Something to clear.", FOUNDER.id)).status).toBe(200);
      expect(await notesOf(id)).toHaveLength(1);
      expect((await note(id, "c:c1", "  ", FOUNDER.id)).status).toBe(200);
      expect(await notesOf(id)).toEqual([]);
    });

    it("is deleted with the application's review, and a reviewer's notes go when the reviewer is erased", async () => {
      const id = await confirmed("guide4@example.test");
      await note(id, "c:c1", "From Fern.", FOUNDER.id);
      await note(id, "c:c1", "From Flor.", FINAL.id);
      await forgetMemberReview(pool, FINAL.id, new Date());
      expect((await notesOf(id)).map((n: any) => n.author_user_id)).toEqual([FOUNDER.id]);
      await clearReviewOf(pool, [id], new Date());
      expect(await notesOf(id)).toEqual([]);
    });
  });

  /*
   * THE ROLE THAT WELCOMES PEOPLE MOVES AN APPLICATION THROUGH (Rye, 29 Nov 2026: "full ability to move roles through
   * the process, send replies"). Three people: a person holding the onboarding role (passes), a member without it
   * (OUTSIDER, refused), and an agent account seated in the role (refused). Kept last: the role named here stays out
   * of every test above.
   */
  describe("the role that welcomes people (Rye, 29 Nov 2026)", () => {
    const WELCOMER = person("u-ob-welcomer", "Dee Gatewell");
    const AGENT = person("u-ob-welcome-agent", "Oro Connector");
    let welcome = "";

    beforeAll(async () => {
      for (const p of [WELCOMER, AGENT]) await usersRepo(pool).add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      // A circle of its own: its holders are never asked to consent, so what they may do they do as the role.
      await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-ob-welcome', 'Welcome Circle', '[]', 0)");
      welcome = await createOrgRole(pool, { id: "ob-role-welcome", name: "Welcome Keeper", seats: 4, circleId: "c-ob-welcome", aim: "Welcome the people who apply." });
      const until = new Date("2036-12-01T00:00:00Z");
      expect(await seatHolder(pool, welcome, { userId: WELCOMER.id, seasonId: "s-now", termEndsAt: until })).toMatchObject({ ok: true });
      // An agent account cannot be seated: seated as a person, then marked an agent's, is the case to refuse.
      expect(await seatHolder(pool, welcome, { userId: AGENT.id, seasonId: "s-now", termEndsAt: until })).toMatchObject({ ok: true });
      await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT.id]);
      await variable("org.onboarding_role", welcome);
    });

    afterAll(async () => {
      await variable("org.onboarding_role", "");
    });

    it("reads the walkthrough as a placer: the holder of the role yes, a member without it and an agent seated in it no", async () => {
      const id = await confirmed("welcome-walk@example.test");
      const mine = await walk(id, WELCOMER.id);
      expect(mine.status, JSON.stringify(mine.body)).toBe(200);
      expect(mine.body.walkthrough.you).toMatchObject({ holdsPower: true, mayFirstReply: true, mayShortlist: true });
      expect((await walk(id, OUTSIDER.id)).status).toBe(404);
      // An agent account is refused at the door, whatever role it sits in (Rye: "Actually 2 is no").
      const agent = await walk(id, AGENT.id);
      expect(agent.status).toBe(403);
      expect(agent.body).toMatchObject({ error: "agent_account" });
    });

    it("sends the first reply; never a member without the role, an agent seated in it, or her own account through the connector", async () => {
      const id = await confirmed("welcome-reply@example.test");
      for (const who of [OUTSIDER.id, AGENT.id]) expect((await call("POST", `${app(id)}/first-reply`, {}, who)).status, who).toBe(403);
      state.viewer = WELCOMER.id;
      try {
        const viaConnector = await fetch(`${base}${app(id)}/first-reply`, { method: "POST", headers: { "x-village-connector": "1" } }); // module-review-ok: a test calling its own local server, never an outside host
        expect(viaConnector.status).toBe(403);
      } finally {
        state.viewer = null;
      }
      const sent = await call("POST", `${app(id)}/first-reply`, {}, WELCOMER.id);
      expect(sent.status, JSON.stringify(sent.body)).toBe(200);
      expect(sent.body.stamped).toBe(true);
    });

    it("moves it a stage: the shortlist, the references letter and start-now; refused for a member without the role and an agent seated in it", async () => {
      const id = await confirmed("welcome-move@example.test");
      for (const who of [OUTSIDER.id, AGENT.id]) {
        expect((await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, who)).status, who).toBe(403);
        expect((await call("POST", `${app(id)}/start-now`, {}, who)).status, who).toBe(403);
      }
      const short = await call("POST", `${app(id)}/shortlist`, { answer: "yes" }, WELCOMER.id);
      expect(short.status, JSON.stringify(short.body)).toBe(200);
      for (const who of [OUTSIDER.id, AGENT.id]) expect((await call("POST", `${app(id)}/references/ask`, {}, who)).status, who).toBe(403);
      const asked = await call("POST", `${app(id)}/references/ask`, {}, WELCOMER.id);
      expect(asked.status, JSON.stringify(asked.body)).toBe(200);
      const now = await call("POST", `${app(id)}/start-now`, {}, WELCOMER.id);
      expect(now.status, JSON.stringify(now.body)).toBe(200);
    });
  });
});
