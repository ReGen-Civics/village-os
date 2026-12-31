import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool, RowDataPacket } from "mysql2/promise";
import crypto from "node:crypto";
import { pathJourney } from "../../../shared/comms/defaults/journeys";
import { APPLICANT_STAGES, type ApplicantStage, type LetterAudience } from "../../../shared/comms/letters";
import { insertOpenProposal } from "../../repos/openProposals";
import { letterApplicants } from "../../repos/letterApplicants";
import { upsertSuppression } from "../../repos/commsSuppressions";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../../db/testDb";
import { upsertContact } from "../../repos/commsContacts";
import { applyReportStatus, insertMessage, markSent, requeueFailed } from "../../repos/commsMessages";
import { knownLanguageOf, withAgentMark } from "./agentSent";
import { upsertPermission } from "../../repos/commsPermissions";
import { usersRepo } from "../../repos/users";
import {
  createLetter,
  letterHistory,
  previewLetter,
  resolveAudience,
  runLettersJob,
  saveLetter,
  sendLetter,
  type LettersDeps,
  type PreviewAnswer,
} from "./letters";
import { journeyOutcomes } from "./outcomes";
import { gatheringSizes, pathSizes } from "../../repos/commsLetters";
import { attachAddress } from "../../repos/memberEmails";
import { createPermissionFor, suppressionsPortFor, unsubscribe, type PeopleDeps } from "./permissions";
import { drain, type CommsMode, type PostOfficeDeps } from "./postOffice";
import type { Transport, TransportMessage } from "./transport";

/**
 * Letters against a provisioned schema (the comms build spec 5.12): real
 * contacts and answers, a real snapshot and ledger, and a post office whose
 * provider records what it is handed. The acceptance list's guards are each
 * named by one test here and again in server/comms.letters.e2e.test.ts.
 */

const configured = testDbConfigured();
let db: TestDb;
let pool: Pool;
const LIVE: CommsMode = { lifecycle: "members", paused: false, rehearsalTo: [] };
const KEY = crypto.randomBytes(32);

const sent: TransportMessage[] = [];
const transport: Transport = {
  name: "resend",
  async send(m) {
    sent.push(m);
    return { ok: true, providerId: `prov_${sent.length}` };
  },
};

let people: PeopleDeps;
let office: PostOfficeDeps;

function deps(over: Partial<LettersDeps> = {}): LettersDeps {
  return { getPool: () => pool, postOffice: office, people, lifecycle: () => "members", lettersPerDay: () => 3, key: KEY, ...over };
}

async function rows(sql: string, params: unknown[] = []): Promise<RowDataPacket[]> {
  const [r] = await pool.query<RowDataPacket[]>(sql, params); // module-review-ok: reading back the scratch schema this suite provisioned
  return r;
}

async function exec(sql: string, params: unknown[] = []): Promise<void> {
  await pool.query(sql, params); // module-review-ok: arranging the scratch schema this suite provisioned
}

let seq = 0;
/** A contact, a member when `member` is set, with a yes to letters unless `letters` is false. */
async function person(name: string, opts: { member?: boolean; letters?: boolean } = {}): Promise<{ id: string; email: string; userId: string | null }> {
  seq += 1;
  const email = `letters-${seq}@example.test`;
  let userId: string | null = null;
  if (opts.member) {
    userId = `letters-member-${seq}`;
    await usersRepo(pool).add({ id: userId, name, email, passwordHash: "x", paths: [], prefs: {} } as any);
  }
  const { id } = await upsertContact(pool, { id: `ct_letters_${seq}`, emailKey: email, email, name, userId, source: "test", timezone: null });
  if (opts.letters !== false) {
    await upsertPermission(pool, { contactId: id, kind: "letters", state: "yes", basis: "asked", source: "test", evidence: { words: "Yes, send me village news" } });
  }
  return { id, email, userId };
}

const EVERYONE: LetterAudience = { kind: "everyone" };
const draft = (over: Partial<{ subject: string; bodyMd: string; audience: LetterAudience }> = {}) => ({
  subject: over.subject ?? "The well is finished",
  preheader: null,
  bodyMd: over.bodyMd ?? "The water tested clean. Come and see it on Saturday.",
  layout: "plain" as const,
  audience: over.audience ?? EVERYONE,
});

async function previewed(audience: LetterAudience = EVERYONE, d: LettersDeps = deps()): Promise<{ id: string; p: PreviewAnswer }> {
  const letter = await createLetter(d, draft({ audience }), "admin");
  const p = await previewLetter(d, letter.id, { name: "Ada Admin" });
  if (!p.ok) throw new Error(`preview: ${JSON.stringify(p)}`);
  return { id: letter.id, p };
}

const key = () => `send:${crypto.randomUUID()}`;

/** Every letter so far went more than a day ago: the daily limit and the gap start fresh. */
const forgetWindow = () => exec("UPDATE comms_letters SET sent_at = sent_at - INTERVAL 2 DAY WHERE sent_at IS NOT NULL");

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 4 });
  people = { getPool: () => pool, members: usersRepo(pool) as any, suppressions: suppressionsPortFor(() => pool) };
  office = {
    getPool: () => pool,
    transport,
    sender: () => "Test Village <hello@village.example.test>",
    hasApiKey: () => true,
    origin: () => "https://village.example.test",
    mode: async () => LIVE,
    permissionFor: createPermissionFor(people),
    dial: (k) => (k === "comms.send_rate_per_second" ? 50 : k === "comms.daily_cap" ? 100 : 120),
  };
});

afterAll(async () => {
  await pool?.end();
  await db?.drop();
});

describe.skipIf(!configured)("letters, against a provisioned schema", () => {
  let ada: Awaited<ReturnType<typeof person>>;
  let ben: Awaited<ReturnType<typeof person>>;
  let cleo: Awaited<ReturnType<typeof person>>;
  let dev: Awaited<ReturnType<typeof person>>;

  beforeAll(async () => {
    if (!configured) return;
    ada = await person("Ada Member", { member: true });
    ben = await person("Ben Member", { member: true });
    cleo = await person("Cleo Guest");
    dev = await person("Dev Member", { member: true, letters: false });
  });

  beforeEach(async () => {
    if (configured) await forgetWindow();
  });

  it("resolves each audience to the people who said yes, and says how many it left out", async () => {
    const everyone = await resolveAudience(deps(), { kind: "everyone" });
    expect(everyone.recipients.map((c) => c.email).sort()).toEqual([ada.email, ben.email, cleo.email].sort());

    const members = await resolveAudience(deps(), { kind: "members" });
    expect(members.recipients.map((c) => c.email).sort()).toEqual([ada.email, ben.email].sort());

    await exec(
      "INSERT INTO path_enrollments (id, person_key, user_id, contact_id, path_id, source, state) VALUES " +
        "('pe1', ?, ?, NULL, 'resident', 'test', 'active'), ('pe2', ?, NULL, ?, 'resident', 'test', 'active'), ('pe3', ?, ?, NULL, 'resident', 'test', 'active')",
      [ada.userId, ada.userId, `guest:${cleo.id}`, cleo.id, dev.userId, dev.userId],
    );
    const path = await resolveAudience(deps(), { kind: "path", pathId: "resident" });
    expect(path.recipients.map((c) => c.email).sort()).toEqual([ada.email, cleo.email].sort());
    expect(path).toMatchObject({ inGroup: 3, leftOut: 1 });
    // The chooser's size is the whole group, the yes and no alike: the check is what counts who it reaches.
    expect((await pathSizes(pool)).get("resident")).toBe(3);

    // Nobody marked as having come: everyone who said yes.
    await exec("INSERT INTO event_rsvps (id, event_id, user_id, status, idempotency_key) VALUES ('r1', 'ev-l', ?, 'going', 'k1'), ('r2', 'ev-l', ?, 'going', 'k2')", [
      ben.userId,
      `guest:${cleo.id}`,
    ]);
    const going = await resolveAudience(deps(), { kind: "gathering", eventId: "ev-l" });
    expect(going.recipients.map((c) => c.email).sort()).toEqual([ben.email, cleo.email].sort());
    expect(going.note).toMatch(/Nobody was marked/);
    expect(Object.fromEntries(await gatheringSizes(pool, ["ev-l", "ev-none"]))).toEqual({ "ev-l": { size: 2, came: false }, "ev-none": { size: 0, came: false } });
    // Marked: only the people who came.
    await exec("INSERT INTO event_attendance (event_id, person_key, status, marked_by) VALUES ('ev-l', ?, 'came', 'host'), ('ev-l', ?, 'missed', 'host')", [
      ben.userId,
      `guest:${cleo.id}`,
    ]);
    const came = await resolveAudience(deps(), { kind: "gathering", eventId: "ev-l" });
    expect(came.recipients.map((c) => c.email)).toEqual([ben.email]);
    expect(came.note).toBeNull();
    expect((await gatheringSizes(pool, ["ev-l"])).get("ev-l")).toEqual({ size: 1, came: true });
    expect((await gatheringSizes(pool, [])).size).toBe(0);
  });

  it("a member who came is written to once, at the main address when it said yes and at another of theirs when only that did", async () => {
    const came = async (eventId: string, extra: { letters: boolean }) => {
      const who = await person("Fern Member", { member: true });
      await exec("UPDATE users SET email_verified_at = NOW() WHERE id = ?", [who.userId]);
      await exec("UPDATE comms_contacts SET user_id = NULL WHERE id = ?", [who.id]);
      const second = await person("Fern Work", { letters: extra.letters });
      await exec("INSERT INTO event_attendance (event_id, person_key, status, marked_by) VALUES (?, ?, 'came', 'host')", [eventId, who.userId]);
      await attachAddress(pool, { userId: who.userId as string, email: second.email, verifiedAt: new Date() });
      return { who, second };
    };
    const reached = async (eventId: string) => {
      const r = await resolveAudience(deps(), { kind: "gathering", eventId });
      return { to: r.recipients.map((c) => c.email), leftOut: r.leftOut };
    };
    for (const letters of [false, true]) {
      const { who } = await came(`ev-one-${letters}`, { letters });
      expect(await reached(`ev-one-${letters}`), `the second said yes: ${letters}`).toEqual({ to: [who.email], leftOut: 0 });
      await exec("UPDATE comms_contacts SET user_id = ? WHERE id = ?", [who.userId, who.id]);
      expect(await reached(`ev-one-${letters}`)).toEqual({ to: [who.email], leftOut: 0 });
    }
    const { who, second } = await came("ev-other", { letters: true });
    await exec("DELETE FROM comms_permissions WHERE contact_id = ?", [who.id]);
    expect(await reached("ev-other")).toEqual({ to: [second.email], leftOut: 0 });
    // Came as a guest at the second address too: still one person, and one letter.
    const both = await came("ev-both", { letters: true });
    await exec("INSERT INTO event_attendance (event_id, person_key, status, marked_by) VALUES (?, ?, 'came', 'host')", ["ev-both", `guest:${both.second.id}`]);
    expect((await reached("ev-both")).to).toHaveLength(1);
    // Nobody in the cases below is one of these.
    await exec("DELETE FROM comms_permissions WHERE contact_id IN (SELECT id FROM comms_contacts WHERE name LIKE 'Fern%')");
  });

  it("refuses a stale confirmation", async () => {
    const t0 = Date.now();
    const { id, p } = await previewed(EVERYONE, deps({ now: () => t0 }));
    const late = await sendLetter(deps({ now: () => t0 + 16 * 60_000 }), id, { confirmToken: p.confirmToken, sendKey: key() });
    expect(late).toMatchObject({ ok: false, status: 409 });
    expect((late as any).error).toMatch(/ran out/);
    expect((await rows("SELECT state FROM comms_letters WHERE id = ?", [id]))[0].state).toBe("draft");
    // A forged one is refused too.
    const forged = await sendLetter(deps(), id, { confirmToken: `${p.confirmToken}x`, sendKey: key() });
    expect(forged).toMatchObject({ ok: false, status: 400 });
  });

  it("refuses a confirmation when the letter changed after the preview", async () => {
    const { id, p } = await previewed();
    // Changed behind the screen's back: the stored hash and count still match the preview.
    await exec("UPDATE comms_letters SET body_md = CONCAT(body_md, ' And bring a cup.') WHERE id = ?", [id]);
    const changed = await sendLetter(deps(), id, { confirmToken: p.confirmToken, sendKey: key() });
    expect(changed).toMatchObject({ ok: false, status: 409 });
    expect((changed as any).error).toMatch(/changed since the preview/);

    // Changed through the screen: the save itself throws the preview away.
    const again = await previewLetter(deps(), id, { name: "Ada Admin" });
    if (!again.ok) throw new Error("preview");
    expect((await saveLetter(deps(), id, draft({ subject: "The well, finished" }))).ok).toBe(true);
    const saved = await sendLetter(deps(), id, { confirmToken: again.confirmToken, sendKey: key() });
    expect(saved).toMatchObject({ ok: false, status: 409 });
    expect((await rows("SELECT COUNT(*) AS n FROM comms_messages WHERE letter_id = ?", [id]))[0].n).toBe(0);
  });

  it("sends the same letter confirmed twice once", async () => {
    const { id, p } = await previewed();
    const k = key();
    const first = await sendLetter(deps(), id, { confirmToken: p.confirmToken, sendKey: k });
    expect(first).toMatchObject({ ok: true, state: "sent", duplicate: false, counts: { posted: 3, skipped: 0, pending: 0 } });
    const second = await sendLetter(deps(), id, { confirmToken: p.confirmToken, sendKey: k });
    expect(second).toMatchObject({ ok: true, duplicate: true, state: "sent" });
    const third = await sendLetter(deps(), id, { confirmToken: p.confirmToken, sendKey: key() });
    expect(third).toMatchObject({ ok: true, duplicate: true });
    expect((await rows("SELECT COUNT(*) AS n FROM comms_messages WHERE letter_id = ? AND kind = 'letters'", [id]))[0].n).toBe(3);
  });

  it("skips a recipient who said no between the preview and the send", async () => {
    const { id, p } = await previewed();
    expect(p.count).toBe(3);
    const out = await unsubscribe(people, { contactId: cleo.id, kind: "letters", basis: "asked", source: "test" });
    expect(out.ok).toBe(true);
    const done = await sendLetter(deps(), id, { confirmToken: p.confirmToken, sendKey: key() });
    expect(done).toMatchObject({ ok: true, counts: { posted: 2, skipped: 1, pending: 0 } });
    const snap = await rows("SELECT contact_id, status, skip_reason FROM comms_letter_recipients WHERE letter_id = ? AND contact_id = ?", [id, cleo.id]);
    expect(snap[0]).toMatchObject({ status: "skipped", skip_reason: "no_permission" });
    // Put Cleo's yes back for the cases below.
    await upsertPermission(pool, { contactId: cleo.id, kind: "letters", state: "yes", basis: "asked", source: "test", evidence: null });
  });

  it("matches History to what the provider was handed and what it reported", async () => {
    sent.length = 0;
    const { id, p } = await previewed();
    await sendLetter(deps(), id, { confirmToken: p.confirmToken, sendKey: key() });
    await drain(office);
    const ids = (await rows("SELECT id FROM comms_messages WHERE letter_id = ? ORDER BY id", [id])).map((r) => String(r.id));
    const handed = sent.filter((m) => ids.includes(m.id));
    expect(handed).toHaveLength(3);
    await applyReportStatus(pool, ids[0], { status: "delivered", from: ["sent"], stamp: "delivered_at", lastError: null, providerMessageId: null });
    await applyReportStatus(pool, ids[1], { status: "bounced", from: ["sent"], stamp: "bounced_at", lastError: null, providerMessageId: null });
    const view = (await letterHistory(deps())).find((l) => l.id === id)!;
    expect(view.numbers).toMatchObject({ posted: 3, sent: handed.length, delivered: 1, bounced: 1, complained: 0, skipped: 0, waiting: 0 });
    expect(view.audienceLabel).toBe("Everyone who said yes to letters");
  });

  it("refuses a second letter inside ten minutes of the last", async () => {
    const a = await previewed();
    expect((await sendLetter(deps(), a.id, { confirmToken: a.p.confirmToken, sendKey: key() })).ok).toBe(true);
    const b = await previewed();
    const soon = await sendLetter(deps(), b.id, { confirmToken: b.p.confirmToken, sendKey: key() });
    expect(soon).toMatchObject({ ok: false, status: 409 });
    expect((soon as any).error).toMatch(/10 minutes apart/);
  });

  it("refuses the fourth letter in a day", async () => {
    for (let i = 0; i < 3; i += 1) {
      const l = await previewed();
      const r = await sendLetter(deps(), l.id, { confirmToken: l.p.confirmToken, sendKey: key() });
      expect(r.ok, JSON.stringify(r)).toBe(true);
      // Past the ten-minute gap, still inside the day.
      await exec("UPDATE comms_letters SET sent_at = sent_at - INTERVAL 11 MINUTE WHERE sent_at > CURRENT_TIMESTAMP - INTERVAL 1 DAY");
    }
    const fourth = await previewed();
    const refused = await sendLetter(deps(), fourth.id, { confirmToken: fourth.p.confirmToken, sendKey: key() });
    expect(refused).toMatchObject({ ok: false, status: 409 });
    expect((refused as any).error).toMatch(/at most 3 letters a day/);
    expect((await rows("SELECT state FROM comms_letters WHERE id = ?", [fourth.id]))[0].state).toBe("draft");
  });

  it("sends a scheduled letter when it is due, and not before", async () => {
    const { id, p } = await previewed();
    const at = new Date(Date.now() + 5 * 60_000).toISOString();
    const scheduled = await sendLetter(deps(), id, { confirmToken: p.confirmToken, sendKey: key(), scheduledFor: at });
    expect(scheduled).toMatchObject({ ok: true, state: "scheduled" });
    expect(await runLettersJob(deps())).toMatchObject({ sent: 0 });
    await exec("UPDATE comms_letters SET scheduled_for = CURRENT_TIMESTAMP - INTERVAL 1 MINUTE WHERE id = ?", [id]);
    expect(await runLettersJob(deps({ lifecycle: () => "off" }))).toMatchObject({ sent: 0 });
    expect(await runLettersJob(deps())).toMatchObject({ sent: 1 });
    const letter = (await rows("SELECT state, posted_count FROM comms_letters WHERE id = ?", [id]))[0];
    expect(letter).toMatchObject({ state: "sent", posted_count: 3 });
  });

  /*
   * THE SMALL PRINT ON MAIL AN AGENT SENDS (server/lib/comms/agentSent.ts; the coordinator, 30 Nov 2026). A letter an
   * agent schedules keeps its holder on the letter, and the job, outside any request, posts it with the line. A
   * person's never carries it. A retry re-queues the stored email as it was written, so it neither gains nor loses it.
   */
  it("a letter an agent scheduled carries the small print when the job sends it; a person's never does", async () => {
    const LINE = "An agent sent this email automatically, on behalf of Ana.";
    const at = new Date(Date.now() + 5 * 60_000).toISOString();
    const agentLetter = await previewed();
    expect(await withAgentMark("Ana", () => sendLetter(deps(), agentLetter.id, { confirmToken: agentLetter.p.confirmToken, sendKey: key(), scheduledFor: at }))).toMatchObject({ ok: true, state: "scheduled" });
    expect((await rows("SELECT agent_holder FROM comms_letters WHERE id = ?", [agentLetter.id]))[0].agent_holder).toBe("Ana");
    await exec("UPDATE comms_letters SET scheduled_for = CURRENT_TIMESTAMP - INTERVAL 1 MINUTE WHERE id = ?", [agentLetter.id]);
    expect(await runLettersJob(deps())).toMatchObject({ sent: 1 });
    const agents = await rows("SELECT id, body_html, body_text FROM comms_messages WHERE letter_id = ?", [agentLetter.id]);
    expect(agents).toHaveLength(3);
    for (const m of agents) {
      expect(String(m.body_html)).toContain(LINE);
      expect(String(m.body_text)).toContain(LINE);
    }

    await forgetWindow();
    const personLetter = await previewed();
    expect(await sendLetter(deps(), personLetter.id, { confirmToken: personLetter.p.confirmToken, sendKey: key(), scheduledFor: at })).toMatchObject({ ok: true, state: "scheduled" });
    expect((await rows("SELECT agent_holder FROM comms_letters WHERE id = ?", [personLetter.id]))[0].agent_holder).toBeNull();
    await exec("UPDATE comms_letters SET scheduled_for = CURRENT_TIMESTAMP - INTERVAL 1 MINUTE WHERE id = ?", [personLetter.id]);
    expect(await runLettersJob(deps())).toMatchObject({ sent: 1 });
    const persons = await rows("SELECT id, body_html FROM comms_messages WHERE letter_id = ?", [personLetter.id]);
    for (const m of persons) expect(String(m.body_html)).not.toContain("An agent sent this email");

    // A retry, even one an agent presses: the stored words go again exactly as written, the line once or not at all.
    for (const [m, has] of [[agents[0], true], [persons[0], false]] as const) {
      await exec("UPDATE comms_messages SET status = 'failed' WHERE id = ?", [m.id]);
      expect(await withAgentMark("Ana", () => requeueFailed(pool, String(m.id)))).toBe(true);
      const after = String((await rows("SELECT body_html FROM comms_messages WHERE id = ?", [m.id]))[0].body_html);
      expect(after).toBe(String(m.body_html));
      expect(after.split("An agent sent this email").length - 1).toBe(has ? 1 : 0);
    }
  });

  it("knows a recipient's language only from their own saved choice or the address book", async () => {
    await exec("UPDATE users SET prefs = ? WHERE id = ?", [JSON.stringify({ locale: "es-CR" }), ada.userId]);
    await exec("UPDATE comms_contacts SET locale = 'en' WHERE id = ?", [cleo.id]);
    expect(await knownLanguageOf(pool, { email: ada.email, userId: ada.userId })).toBe("es");
    expect(await knownLanguageOf(pool, { email: cleo.email })).toBe("en");
    // Nothing saved and nothing in the address book: not known, so the line goes in English with the Spanish beneath.
    expect(await knownLanguageOf(pool, { email: ben.email, userId: ben.userId })).toBeNull();
    await exec("UPDATE users SET prefs = '{}' WHERE id = ?", [ada.userId]);
  });

  it("resumes a send that stopped part way, once its claim is stale", async () => {
    const { id } = await previewed();
    // The claim happened and the process died with every recipient still pending.
    await exec("UPDATE comms_letters SET state = 'sending', sent_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
    expect(await runLettersJob(deps())).toMatchObject({ resumed: 0 });
    await exec("UPDATE comms_letters SET updated_at = CURRENT_TIMESTAMP - INTERVAL 11 MINUTE WHERE id = ?", [id]);
    expect(await runLettersJob(deps())).toMatchObject({ resumed: 1 });
    const snap = await rows("SELECT status FROM comms_letter_recipients WHERE letter_id = ?", [id]);
    expect(snap.map((r) => r.status)).toEqual(["posted", "posted", "posted"]);
    expect((await rows("SELECT state FROM comms_letters WHERE id = ?", [id]))[0].state).toBe("sent");
    expect((await rows("SELECT COUNT(*) AS n FROM comms_messages WHERE letter_id = ?", [id]))[0].n).toBe(3);
  });

  it("counts a journey step's outcomes: sent, delivered, said no after, came, reached the goal", async () => {
    const def = pathJourney("resident");
    const step = def.steps[0].key;
    const msg = async (n: number, contact: { id: string; email: string; userId: string | null }, enrollmentId: string) => {
      const mid = `msg_out_${n}`;
      await insertMessage(pool, {
        id: mid, idempotencyKey: `out-${n}`, contactId: contact.id, userId: contact.userId, toEmail: contact.email, emailKey: contact.email,
        kind: "paths", origin: "journey", subject: "Welcome", templateKey: null, templateVersion: null, journeyKey: def.key, stepKey: step,
        enrollmentId, letterId: null, bodyHtml: null, bodyText: null, attachments: null, replyTo: null, status: "queued", skipReason: null, sendAfter: null, expiresAt: null,
      });
      await markSent(pool, mid, { provider: "resend", providerMessageId: `p-out-${n}` });
      await exec("UPDATE comms_messages SET sent_at = CURRENT_TIMESTAMP - INTERVAL 2 DAY WHERE id = ?", [mid]);
      return mid;
    };
    await exec(
      "INSERT INTO comms_enrollments (id, journey_key, journey_version, contact_id, subject_ref, state, stop_reason, updated_at) VALUES " +
        "('en-out-1', ?, 1, ?, 'path:resident', 'stopped', 'resident_reserved', CURRENT_TIMESTAMP - INTERVAL 1 DAY), ('en-out-2', ?, 1, ?, 'path:resident', 'active', NULL, NULL)",
      [def.key, ada.id, def.key, ben.id],
    );
    const m1 = await msg(1, ada, "en-out-1");
    await msg(2, ben, "en-out-2");
    await applyReportStatus(pool, m1, { status: "delivered", from: ["sent"], stamp: "delivered_at", lastError: null, providerMessageId: null });
    await exec("INSERT INTO event_attendance (event_id, person_key, status, marked_by, marked_at) VALUES ('ev-out', ?, 'came', 'host', CURRENT_TIMESTAMP - INTERVAL 1 DAY)", [ada.userId]);
    await upsertPermission(pool, { contactId: ben.id, kind: "paths", state: "no", basis: "asked", source: "test", evidence: null });

    const out = await journeyOutcomes({ getPool: () => pool }, def);
    const first = out.steps.find((s) => s.stepKey === step)!;
    // Ada came to ev-out a day ago; Ben was marked at ev-l in the first case, today: both inside the 7 days.
    expect(first).toMatchObject({ sent: 2, delivered: 1, bounced: 0, unsubscribed: 1, came: 2, reachedGoal: 1 });
    // A mark from before the email does not count.
    await exec("UPDATE event_attendance SET marked_at = CURRENT_TIMESTAMP - INTERVAL 3 DAY WHERE event_id = 'ev-out'");
    expect((await journeyOutcomes({ getPool: () => pool }, def)).steps.find((s) => s.stepKey === step)).toMatchObject({ came: 1 });
    expect(out.goals).toContain("resident_reserved");
    expect(out.windowDays).toBe(7);
    // Its first-step rule is the paths lane's; with no answer it is "not measured", never a zero.
    expect(out.nextStepRule).toBe("resident_first_step_done");
  });
});

/**
 * A LETTER TO PEOPLE WHO PROPOSED FOR A ROLE (the lead, 1 Dec 2026). Only a yes to letters reaches anybody; the
 * preview counts who is left out, and how many of those stopped everything but essential mail; a withdrawn, an
 * unconfirmed, an anonymised and an agent's proposal are never in the group at all.
 */
describe.skipIf(!configured)("a letter to people who proposed for a role", () => {
  const ROLE_A = "applicant-letters-role-a";
  const ROLE_B = "applicant-letters-role-b";
  let n = 0;

  /** A proposal for these roles, at this status, from this address; a yes to letters on the address when `letters`. */
  async function proposal(email: string, opts: { roles?: string[]; status?: string; letters?: boolean; shortlist?: "yes" | "no"; anonymised?: boolean; agent?: boolean; name?: string } = {}): Promise<string> {
    n += 1;
    const id = `op-${String(n).padStart(20, "a")}`;
    const body: any = { roles: (opts.roles ?? [ROLE_A]).map((roleId) => ({ roleId, note: "" })), why: "To tend the water.", aim: "Keep the springs clear.", ...(opts.agent ? { agent: { agentUserId: "u-agent", keeperUserId: "u-keeper" } } : {}) };
    await insertOpenProposal(pool, { id, name: opts.name ?? `Applicant ${n}`, email, emailKey: email, targetSeasonId: null, body, confirmHash: `h-${id}`, linkId: null, now: new Date(Date.now() + n * 1000) });
    await exec("UPDATE open_role_proposals SET status = ? WHERE id = ?", [opts.status ?? "confirmed", id]);
    if (opts.anonymised) await exec("UPDATE open_role_proposals SET anonymised_at = NOW() WHERE id = ?", [id]);
    if (opts.shortlist) await exec("INSERT INTO application_steps (application_ref, kind, subject, detail_json) VALUES (?, 'shortlist', '', ?)", [id, JSON.stringify({ answer: opts.shortlist })]);
    if (opts.letters) {
      const { id: contactId } = await upsertContact(pool, { id: `ct_applicant_${n}`, emailKey: email, email, name: null, userId: null, source: "test", timezone: null });
      await upsertPermission(pool, { contactId, kind: "letters", state: "yes", basis: "asked", source: "role_proposal", evidence: { words: "Yes, send me news" } });
    }
    return id;
  }

  const all = (stages: ApplicantStage[] = []): LetterAudience => ({ kind: "applicants", pick: "all", roleIds: [], refs: [], stages: stages.length ? stages : [...APPLICANT_STAGES] });
  let refs: Record<string, string> = {};

  beforeAll(async () => {
    if (!configured) return;
    refs = {
      yes: await proposal("app-yes@example.test", { letters: true, name: "Iris Yes" }),
      noConsent: await proposal("app-none@example.test", { name: "Noor None" }),
      stopped: await proposal("app-stopped@example.test", { letters: true, name: "Sam Stopped" }),
      shortlisted: await proposal("app-short@example.test", { letters: true, shortlist: "yes", roles: [ROLE_B], name: "Tao Short" }),
      accepted: await proposal("app-adopted@example.test", { letters: true, status: "adopted", roles: [ROLE_B], name: "Uma Accepted" }),
      declined: await proposal("app-declined@example.test", { letters: true, status: "declined", name: "Vic Declined" }),
      withdrawn: await proposal("app-withdrawn@example.test", { letters: true, status: "withdrawn", name: "Wes Withdrawn" }),
      unconfirmed: await proposal("app-unconfirmed@example.test", { letters: true, status: "unconfirmed", name: "Xia Unconfirmed" }),
      erased: await proposal("app-erased@example.test", { letters: true, status: "declined", anonymised: true, name: "Yan Erased" }),
      agent: await proposal("app-agent@example.test", { letters: true, agent: true, name: "Zed Agent" }),
    };
    await upsertSuppression(pool, { emailKey: "app-stopped@example.test", reason: "unsubscribed_all", detail: null, createdBy: null });
  });

  it("lists only confirmed, accepted and declined proposals, never a withdrawn, unconfirmed, erased or agent's one, in the order they arrived", async () => {
    const listed = await letterApplicants(pool);
    const mine = listed.filter((p) => Object.values(refs).includes(p.ref)).map((p) => p.ref);
    expect(mine).toEqual([refs.yes, refs.noConsent, refs.stopped, refs.shortlisted, refs.accepted, refs.declined]);
    const stage = (ref: string) => listed.find((p) => p.ref === ref)?.stage;
    expect([stage(refs.yes), stage(refs.shortlisted), stage(refs.accepted), stage(refs.declined)]).toEqual(["received", "shortlisted", "accepted", "declined"]);
  });

  it("reaches only those who said yes to letters, and says how many were left out and how many stopped everything", async () => {
    const r = await resolveAudience(deps(), all());
    const reached = r.recipients.map((c) => c.emailKey).filter((k) => k.startsWith("app-")).sort();
    expect(reached).toEqual(["app-adopted@example.test", "app-declined@example.test", "app-short@example.test", "app-yes@example.test"]);
    // No consent means not reached; an unsubscribed address is left out and counted as such.
    expect(reached).not.toContain("app-none@example.test");
    expect(reached).not.toContain("app-stopped@example.test");
    expect(r.inGroup).toBeGreaterThanOrEqual(6);
    expect(r.leftOut).toBe(r.inGroup - r.recipients.length);
    expect(r.stopped).toBeGreaterThanOrEqual(1);
    // Never the withdrawn, unconfirmed, erased or agent's proposal, though each address said yes.
    for (const k of ["app-withdrawn@example.test", "app-unconfirmed@example.test", "app-erased@example.test", "app-agent@example.test"]) expect(reached).not.toContain(k);
  });

  it("takes the chosen roles, the chosen people and the chosen stages", async () => {
    const byRole = await resolveAudience(deps(), { kind: "applicants", pick: "roles", roleIds: [ROLE_B], refs: [], stages: [...APPLICANT_STAGES] });
    expect(byRole.recipients.map((c) => c.emailKey).sort()).toEqual(["app-adopted@example.test", "app-short@example.test"]);
    const byName = await resolveAudience(deps(), { kind: "applicants", pick: "people", roleIds: [], refs: [refs.yes, refs.noConsent, refs.withdrawn], stages: [...APPLICANT_STAGES] });
    // The withdrawn one is never in the group, even chosen by name; the one without consent is in the group, not reached.
    expect(byName.inGroup).toBe(2);
    expect(byName.recipients.map((c) => c.emailKey)).toEqual(["app-yes@example.test"]);
    const shortlisted = await resolveAudience(deps(), all(["shortlisted"]));
    expect(shortlisted.recipients.map((c) => c.emailKey)).toEqual(["app-short@example.test"]);
  });

  it("previews with the count and the left out, as every letter does", async () => {
    const { p } = await previewed({ kind: "applicants", pick: "people", roleIds: [], refs: [refs.yes, refs.noConsent, refs.stopped], stages: [...APPLICANT_STAGES] });
    expect(p).toMatchObject({ count: 1, inGroup: 3, leftOut: 2, stopped: 1, names: ["app-yes@example.test"] });
    expect(p.confirmToken).toBeTruthy();
  });
});
