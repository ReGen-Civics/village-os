/**
 * ONE APPLICANT'S LETTER THROUGH THE PERSON'S OWN AGENT, over HTTP (the lead, 24 Dec 2026). The rules and the words are
 * shared/agentLetters.ts; the tool that calls this is server/lib/agentMcpLetters.ts. Registered by
 * server/routes/openProposalDecide.ts, which hands in the page's own no.
 *
 *   GET  /api/governance/applications/:ref/agent-letter?act=&letter=   what this row would do, writing nothing
 *   POST /api/governance/applications/:ref/agent-letter                    does it, on the person's quoted yes
 *
 * WHO MAY: only somebody who could press that act themselves, asked here at both calls by the rules of the door they
 * would press.
 *   reply   the Letters screen's (an admin, or the welcoming role) and "Write to them" (the welcoming role, or the power
 *           to fill roles)
 *   close   the page's own no: `closing`, then `close`, the same functions the page's buttons run
 *
 * A FORM SOMEBODY SENT (sub-; the lead, 26 Dec 2026) takes a reply only, from whoever could write to it on its page:
 * `mayWriteToForm` (shared/formLetter.ts), which asks both that the forms desk opens for them and that they may answer
 * forms. An investor's form is a person's, whoever asks. The letter is filed, sent and recorded as the page's own is.
 *
 * Never one's own application, and never an agent ACCOUNT: the applicant doors' guard refuses it, and so does this,
 * failing closed when the flag cannot be read, because a letter cannot be taken back.
 *
 * THE YES. The write passes the guard only with the quoted approval (server/lib/applicantDoorGuard.ts), and only while
 * the row reads as it was shown (`shown`). The audit line with the quoted words is stored first; when it cannot be, nothing
 * is done.
 *
 * ONE LETTER, by the post office's own record. A reply is filed under its application and its own words, a close under the key the page's own no uses.
 *
 * NO APPLICANT'S ADDRESS IN ANY ANSWER: a fingerprint stands for it, and a refusal never quotes one.
 */
import type { Express, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { AGENT_LETTER_ACTS, AGENT_LETTER_BLOCK_WORDS, AGENT_LETTER_WORDS, AGENT_LETTERS_VARIABLE, agentLetterAuditText, agentLetterEchoOf, agentLetterNotSentText, readLetterRow, type AgentCloseAs, type AgentLetterAct, type AgentLetterBlock, type AgentLetterView } from "../../shared/agentLetters";
import { createHmac, randomBytes } from "node:crypto";
import { applicantLetterKey } from "../../shared/applicantLetter";
import { kindOfRef } from "../../shared/applicationReview";
import { emailKeyOf } from "../../shared/comms/address";
import { isApplicantLanguage } from "../../shared/applicantWords";
import { greetingName } from "../../shared/openProposalDecide";
import { identityKey } from "../../shared/openProposals";
import { APPLICANT_DOOR_PREFIXES, APPLICANT_DOOR_WORDS, applicantDoorGuard, quotedApproval } from "../lib/applicantDoorGuard";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { agentLetterNonce } from "../lib/agentLetterNonce";
import { echoHash } from "../lib/agentTokens";
import { adminsOnly, formIdOf, inboundTabOf } from "../../shared/gateInbound";
import { formLetterKey, isFormRef, mayWriteToForm } from "../../shared/formLetter";
import { addressOnForm, formWriterOf, nameOnForm, recordFormLetter } from "../lib/formLetter";
import { readInbound, type InboundRow } from "../repos/gateInbound";
import { isApplicant, type ReviewDeps } from "../lib/applicationReview";
import { isSuppressed } from "../lib/comms/suppressions";
import { recordEvent } from "../lib/events";
import { plainLetterHtml } from "../lib/letterHtml";
import { isOnboardingPerson } from "../lib/onboardingRole";
import { boolVar, numberVar } from "../lib/variables";
import { isAgentAccount } from "../repos/agentAccounts";
import { stampStep, stepsOf } from "../repos/applicationReview";
import { applicantLetterInLastDay, messageStatusByKey } from "../repos/commsMessages";
import { readOpenProposal, type StoredOpenProposal } from "../repos/openProposals";
import type { AppDeps } from "../lib/appDeps";

const DOOR = "/api/governance/applications/:ref/agent-letter";
const WINDOW_MS = 10 * 60_000;
/** A whole batch read twice, and a changed one read again. */
const READS_PER_WINDOW = 1000;
/** Two whole batches: a stop for a runaway caller. The connector's own hourly limit counts the calls. */
const WRITES_PER_WINDOW = 200;

const WENT: ReadonlySet<string> = new Set(["queued", "sending", "sent", "delivered"]);

/** Made anew by each server process and kept nowhere, so a fingerprint can never be worked back to an address. */
const PROCESS_KEY = randomBytes(32);
/** One person's mailbox as a fingerprint: another case, a +tag or Gmail's dots are the same person. */
const mailboxPrint = (email: string): string => createHmac("sha256", PROCESS_KEY).update(identityKey(email)).digest("hex").slice(0, 24);

export interface AgentLetterDeps extends Pick<AppDeps, "authedUser" | "getPool" | "members" | "overLimit"> {
  now(): Date;
  postEmail(email: OutgoingEmail): Promise<PostResult>;
  /** The signed-in member holding `terms.read`, or null after answering. */
  reader(req: any, res: any): Promise<any | null>;
  isAdmin?: (req: any) => Promise<boolean>;
  /** Whether this person holds `intake.moderate`, asked of the one gate (server/lib/formLetter.ts). */
  answersForms(req: any, user: any): Promise<boolean>;
  mailReady?: () => boolean;
  mailSender?: () => string;
  liveHoldersOf(capability: string): Promise<string[]>;
  /** Which no this person could press on the page now, or the page's own refusal. */
  closing(p: StoredOpenProposal, actorId: string): Promise<{ ok: true; as: AgentCloseAs } | { ok: false; status: number; body: Record<string, unknown> }>;
  /** Press it, with this letter in place of the standard one. Whether the letter went; null when nothing was closed. */
  close(p: StoredOpenProposal, actorId: string, as: AgentCloseAs, own: { subject: string; text: string }): Promise<boolean | null>;
}

type Refused = { ok: false; status: number; body: Record<string, unknown> };
const refused = (status: number, error: string, message: string): Refused => ({ ok: false, status, body: { error, message } });

export function registerAgentApplicantLetters(app: Express, deps: AgentLetterDeps): void {
  app.use([...APPLICANT_DOOR_PREFIXES.agentLetters], applicantDoorGuard(deps));
  const { getPool, members, overLimit, now } = deps;

  /** No faster than the village lets its post office send, however quickly the rows arrive. */
  let nextAt = 0;
  async function paced(): Promise<void> {
    const gap = 1000 / Math.max(1, Math.min(50, numberVar("comms.send_rate_per_second") || 1));
    const at = Math.max(Date.now(), nextAt);
    nextAt = at + gap;
    if (at > Date.now()) await new Promise((r) => setTimeout(r, at - Date.now()));
  }

  /** The caller, when this door is open to them at all: a person's own agent, in a village that has it on. */
  async function holder(req: Request, res: Response, bucket: string, max: number): Promise<any | null> {
    const viewer = await deps.reader(req, res);
    if (!viewer) return null;
    const no = (status: number, error: string, message: string) => (res.status(status).json({ error, message }), null);
    if (!cameThroughAnAgent(req)) return no(403, "agent_door", AGENT_LETTER_WORDS.connectorOnly);
    if (!boolVar(AGENT_LETTERS_VARIABLE)) return no(403, "letters_off", AGENT_LETTER_WORDS.off);
    // Unreadable is a fault, never a pass: this throws, and the route answers 500 with nothing done.
    if (await isAgentAccount(getPool(), String(viewer.id))) return no(403, "agent_account", APPLICANT_DOOR_WORDS.agentAccount);
    if (await overLimit(`${bucket}:${String(viewer.id)}`, max, WINDOW_MS)) return no(429, "too_many", AGENT_LETTER_WORDS.tooMany);
    return viewer;
  }

  type Seen = { ok: true; view: AgentLetterView; p: StoredOpenProposal };
  type SeenForm = { ok: true; view: AgentLetterView; form: InboundRow; email: string | null };

  /** What stands between a letter and the post, whoever it is to. The post office's own record is asked first. */
  async function held(email: string | null, key: string, decided = false): Promise<AgentLetterBlock | null> {
    const pool = getPool();
    if (!email) return "no_address";
    const before = await messageStatusByKey(pool, key);
    if (before !== null) return WENT.has(before) ? "already_sent" : "tried_before";
    if (decided) return "decided";
    if (await isSuppressed(pool, email)) return "suppressed";
    return deps.mailReady && !deps.mailReady() ? "mail_not_ready" : null;
  }

  /** What a reply to this form would do for this person now. Whoever may not open the forms learns nothing of which exist. */
  async function lookForm(req: Request, viewer: any, ref: string, nonce: string): Promise<SeenForm | Refused> {
    const pool = getPool();
    const no = () => refused(403, "not_a_holder", AGENT_LETTER_WORDS.formNotAllowed);
    const who = await formWriterOf({ getPool, isAdmin: async (r) => (deps.isAdmin ? deps.isAdmin(r) : false), answersForms: deps.answersForms }, req, viewer);
    if (!who.opens || !who.answers) return no();
    const form = await readInbound(pool, formIdOf(ref)!);
    if (!form) return refused(404, "not_found", AGENT_LETTER_WORDS.formMissing);
    if (form.userId === who.userId) return refused(403, "own", AGENT_LETTER_WORDS.formOwn);
    const tab = inboundTabOf(form.type);
    if (tab && adminsOnly(tab)) return refused(403, "person_only", AGENT_LETTER_WORDS.investorForm);
    if (!mayWriteToForm(who, form)) return no();
    const email = addressOnForm(form);
    const locale = form.data.locale;
    const view: AgentLetterView = { ref, act: "reply", first: greetingName(nameOnForm(form)), mailbox: email ? mailboxPrint(email) : null, closesAs: null, sender: deps.mailSender?.() || null, language: isApplicantLanguage(locale) ? locale : null, blocked: await held(email, formLetterKey(form.id, nonce)), flags: [] };
    if (!view.blocked) {
      if (await applicantLetterInLastDay(pool, emailKeyOf(email!))) view.flags.push("written_last_day");
      if ((await stepsOf(pool, ref)).some((s) => s.kind === "wrote")) view.flags.push("form_replied_before");
      if (form.status === "accepted" || form.status === "declined") view.flags.push("form_answered");
    }
    return { ok: true, view, form, email };
  }

  /** What this row would do for this person now: the act's own gate, what stands in the way, and what to know first. */
  async function look(req: Request, viewer: any, ref: string, row: { act: AgentLetterAct; nonce: string }): Promise<Seen | Refused> {
    const pool = getPool();
    const userId = String(viewer.id);
    const p = kindOfRef(ref) === "open" ? await readOpenProposal(pool, ref) : null;
    if (!p || p.status === "unconfirmed") return refused(404, "not_found", "There is no application by that reference.");
    if (await isApplicant({ getPool, members } as unknown as ReviewDeps, ref, userId)) return refused(403, "own", AGENT_LETTER_WORDS.own);

    const steps = await stepsOf(pool, ref);
    // The act's own gate, as its page asks it.
    let closesAs: AgentCloseAs | null = null;
    if (row.act === "close") {
      const c = await deps.closing(p, userId);
      if (!c.ok) return { ok: false, status: c.status, body: c.body };
      // Once closed, the answer it was closed with, so a batch that stopped part way reads as it was shown.
      closesAs = steps.some((s) => s.kind === "review" && s.detail?.answer === "not_invited") ? "not_invited" : c.as;
    } else {
      const may = (await isOnboardingPerson(pool, userId)) || (deps.isAdmin ? await deps.isAdmin(req) : false) || (await deps.liveHoldersOf("org.seat")).includes(userId);
      if (!may) return refused(403, "not_a_holder", AGENT_LETTER_WORDS.notAllowed);
    }

    // A row this same yes already closed says so, and never that it is decided.
    const blocked = await held(p.email, row.act === "close" ? closeKeyOf(ref, closesAs!) : applicantLetterKey(ref, row.nonce), p.status !== "confirmed" || steps.some((s) => s.kind === "decided"));
    const view: AgentLetterView = { ref, act: row.act, first: greetingName(p.name), mailbox: p.email ? mailboxPrint(p.email) : null, closesAs, sender: deps.mailSender?.() || null, language: isApplicantLanguage(p.body.locale) ? p.body.locale : null, blocked, flags: [] };
    if (!view.blocked) {
      if (await applicantLetterInLastDay(pool, emailKeyOf(p.email!))) view.flags.push("written_last_day");
      if (row.act === "reply" && steps.some((s) => s.kind === "first_reply")) view.flags.push("replied_before");
    }
    return { ok: true, view, p };
  }

  app.get(DOOR, async (req, res) => {
    const viewer = await holder(req, res, "agent-letter-read", READS_PER_WINDOW);
    if (!viewer) return;
    const act = (AGENT_LETTER_ACTS as readonly unknown[]).includes(req.query.act) ? (req.query.act as AgentLetterAct) : null;
    const nonce = typeof req.query.letter === "string" && /^[0-9a-f]{32}$/.test(req.query.letter) ? req.query.letter : null;
    if (!act || !nonce) return res.status(400).json({ error: "bad_request", message: AGENT_LETTER_WORDS.act });
    const ref = String(req.params.ref ?? "");
    // A form takes a reply only: the tool says so before it asks, and this door holds it for any other caller.
    if (isFormRef(ref) && act !== "reply") return res.status(400).json({ error: "bad_request", message: AGENT_LETTER_WORDS.formReplyOnly });
    const seen = isFormRef(ref) ? await lookForm(req, viewer, ref, nonce) : await look(req, viewer, ref, { act, nonce });
    if (!seen.ok) return res.status(seen.status).json(seen.body);
    res.set("Cache-Control", "private, no-store").json({ view: seen.view });
  });

  app.post(DOOR, async (req, res) => {
    const viewer = await holder(req, res, "agent-letter-send", WRITES_PER_WINDOW);
    if (!viewer) return;
    const userId = String(viewer.id);
    const approval = quotedApproval(req.body);
    if (!approval) return res.status(403).json({ error: "person_only", message: APPLICANT_DOOR_WORDS.personOnly });
    const read = readLetterRow({ ref: req.params.ref, act: req.body?.act, subject: req.body?.subject, body: req.body?.body });
    if (!read.ok) return res.status(400).json({ error: "bad_request", message: read.error });
    const row = read.value;
    const { ref, act } = row;
    const shown = typeof req.body?.shown === "string" ? req.body.shown.slice(0, 200) : "";
    if (!shown) return res.status(400).json({ error: "shown", message: AGENT_LETTER_WORDS.shownNeeded });

    const nonce = agentLetterNonce(row.subject, row.body);
    await paced();
    const seen = isFormRef(ref) ? await lookForm(req, viewer, ref, nonce) : await look(req, viewer, ref, { act, nonce });
    if (!seen.ok) return res.status(seen.status).json(seen.body);
    if (seen.view.blocked) return res.status(409).json({ error: seen.view.blocked, message: AGENT_LETTER_BLOCK_WORDS[seen.view.blocked] });
    if (echoHash(agentLetterEchoOf(seen.view, row)) !== shown) return res.status(409).json({ error: "shown_changed", message: AGENT_LETTER_WORDS.shownChanged });

    const pool = getPool();
    const about = { actorUserId: userId, actorKind: "agent" as const, entityType: isFormRef(ref) ? "submission" : "open_proposal", entityRef: ref };
    // Stored first, and thrown when it cannot be: nothing goes without the quoted words beside it.
    await recordEvent(pool, { kind: "application.letter_by_agent", text: agentLetterAuditText(ref, act, approval.approvedBy, approval.approvalNote), ...about, audience: "admin" }, { throwOnFailure: true });
    const didNotGo = () => recordEvent(pool, { kind: "application.letter_by_agent", text: agentLetterNotSentText(ref), ...about, audience: "admin" });
    const agent = { approvedBy: approval.approvedBy, approvalNote: approval.approvalNote };

    const letter = { subject: row.subject, text: row.body };

    if ("form" in seen) {
      const to = greetingName(nameOnForm(seen.form));
      const sent = await deps.postEmail({ idempotencyKey: formLetterKey(seen.form.id, nonce), kind: "essential", origin: "form.personal", to: { email: seen.email!, ...(to ? { name: to } : {}) }, subject: letter.subject, html: plainLetterHtml(letter.text), text: letter.text });
      if (sent.status === "duplicate") return res.status(409).json({ error: "already_sent", message: AGENT_LETTER_BLOCK_WORDS.already_sent });
      if (!WENT.has(sent.status)) {
        await didNotGo();
        return res.json({ success: false, outcome: "failed", message: AGENT_LETTER_WORDS.notSent });
      }
      // The letter has gone: a record that cannot be written now never says that it did not.
      const recorded = await recordFormLetter(pool, seen.form.id, nonce, userId).then(() => true, (e) => (console.warn(`[agent-letters] the letter to ${ref} went and was not recorded: ${String((e as Error)?.message ?? e)}`), false));
      return res.json({ success: true, outcome: "sent", message: recorded ? AGENT_LETTER_WORDS.formSent : AGENT_LETTER_WORDS.formSentUnrecorded });
    }

    const { p } = seen;
    if (act === "close") {
      const went = await deps.close(p, userId, seen.view.closesAs!, letter);
      if (went === null) return res.status(409).json({ error: "shown_changed", message: AGENT_LETTER_WORDS.shownChanged });
      if (!went) await didNotGo();
      return res.json({ success: true, outcome: went ? "closed_and_sent" : "closed_not_sent", message: went ? AGENT_LETTER_WORDS.closedAndSent : AGENT_LETTER_WORDS.closedNotSent });
    }

    const name = greetingName(p.name);
    const r = await deps.postEmail({
      idempotencyKey: applicantLetterKey(ref, nonce),
      kind: "essential",
      origin: "open_proposal.personal",
      to: { email: p.email!, ...(name ? { name } : {}) },
      subject: letter.subject,
      html: plainLetterHtml(letter.text),
      text: letter.text,
    });
    // Another call sent this same letter between the look and here: one went, and that call records it.
    if (r.status === "duplicate") return res.status(409).json({ error: "already_sent", message: AGENT_LETTER_BLOCK_WORDS.already_sent });
    if (!WENT.has(r.status)) {
      await didNotGo();
      return res.json({ success: false, outcome: "failed", message: AGENT_LETTER_WORDS.notSent });
    }
    // The letter has gone. A record that cannot be written now never turns that into an answer that it did not.
    let marked = false;
    try {
      const at = now();
      await stampStep(pool, { ref, kind: "wrote", subject: nonce, at, actorUserId: userId, detail: { agent } });
      await stampStep(pool, { ref, kind: "first_reply", at, actorUserId: userId, detail: { agent } });
      marked = true;
    } catch (e) {
      console.warn(`[agent-letters] the letter to ${ref} went and its reply was not recorded: ${String((e as Error)?.message ?? e)}`);
    }
    res.json({ success: true, outcome: "sent", message: marked ? AGENT_LETTER_WORDS.sent : AGENT_LETTER_WORDS.sentUnrecorded });
  });
}

/** The key the page's own no files its letter under (server/routes/openProposalDecide.ts `declineIt`, `notInviteIt`). */
const closeKeyOf = (ref: string, as: AgentCloseAs): string => `open-proposal:${ref}:${as === "not_invited" ? "not-invited" : "declined"}`;
