/**
 * ONE APPLICANT'S LETTER THROUGH THE PERSON'S OWN AGENT, over HTTP (the lead, 24 Dec 2026). The rules and the words are
 * shared/agentLetters.ts; the tool that calls this is server/lib/agentMcpLetters.ts. Registered by
 * server/routes/openProposalDecide.ts, which hands in the page's own no.
 *
 *   GET  /api/governance/applications/:ref/agent-letter?act=&letter=&on=   what this row would do, writing nothing
 *   POST /api/governance/applications/:ref/agent-letter                    does it, on the person's quoted yes
 *
 * WHO MAY: only somebody who could press that act themselves, asked here at both calls by the rules of the door they
 * would press.
 *   reply      the Letters screen's (an admin, or the welcoming role), and for an outside applicant "Write to them" too
 *              (the welcoming role, or the power to fill roles)
 *   mark_only  the first reply's (the welcoming role, or the power to fill roles)
 *   close      the page's own no: `closing`, then `close`, the same functions the page's buttons run
 * Never one's own application, and never an agent ACCOUNT: the applicant doors' guard refuses it, and so does this,
 * failing closed when the flag cannot be read, because a letter cannot be taken back.
 *
 * THE YES. The write passes the guard only with the quoted approval (server/lib/applicantDoorGuard.ts), and only while
 * the row reads as it was shown (`shown`). The audit line with the quoted words is stored first; when it cannot be, nothing
 * is done.
 *
 * ONE LETTER. A reply is filed under its application and its own words, a close under the key the page's own no uses.
 *
 * NO ADDRESS IN ANY ANSWER: a fingerprint stands for it, and a refusal never quotes one.
 */
import type { Express, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { AGENT_LETTER_ACTS, AGENT_LETTER_BLOCK_WORDS, AGENT_LETTER_WORDS, AGENT_LETTERS_VARIABLE, agentLetterAuditText, agentLetterEchoOf, agentLetterNotSentText, letterRefKind, readLetterDay, readLetterRow, type AgentCloseAs, type AgentLetterAct, type AgentLetterBlock, type AgentLetterView } from "../../shared/agentLetters";
import { emailKeyOf } from "../../shared/comms/address";
import { civilDateKey } from "../../shared/lunar";
import { greetingName } from "../../shared/openProposalDecide";
import { APPLICANT_DOOR_PREFIXES, APPLICANT_DOOR_WORDS, applicantDoorGuard, quotedApproval } from "../lib/applicantDoorGuard";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { agentLetterKey, agentLetterNonce, mailboxPrint } from "../lib/agentLetterKeys";
import { echoHash } from "../lib/agentTokens";
import { isApplicant, type ReviewDeps } from "../lib/applicationReview";
import { isSuppressed } from "../lib/comms/suppressions";
import { recordEvent } from "../lib/events";
import { plainLetterHtml } from "../lib/letterHtml";
import { recipientFor } from "../lib/letterRecipient";
import { isOnboardingPerson } from "../lib/onboardingRole";
import { boolVar, numberVar } from "../lib/variables";
import { isAgentAccount } from "../repos/agentAccounts";
import { stampStep, stepsOf } from "../repos/applicationReview";
import { applicantLetterInLastDay, messageStatusByKey } from "../repos/commsMessages";
import { readOpenProposal, type StoredOpenProposal } from "../repos/openProposals";
import { readApplication } from "../repos/seatApplications";
import type { AppDeps } from "../lib/appDeps";

const DOOR = "/api/governance/applications/:ref/agent-letter";
const WINDOW_MS = 10 * 60_000;
/** A whole batch read twice, and a changed one read again. */
const READS_PER_WINDOW = 1000;
/** Two whole batches: a stop for a runaway caller. The connector's own hourly limit counts the calls. */
const WRITES_PER_WINDOW = 200;

const WENT: ReadonlySet<string> = new Set(["queued", "sending", "sent", "delivered"]);
/** A member's application still waiting for its answer. */
const WAITING: ReadonlySet<string> = new Set(["awaiting-holder", "voting", "held-full"]);

export interface AgentLetterDeps extends Pick<AppDeps, "authedUser" | "getPool" | "members" | "overLimit"> {
  now(): Date;
  timezone(): string;
  postEmail(email: OutgoingEmail): Promise<PostResult>;
  /** The signed-in member holding `terms.read`, or null after answering. */
  reader(req: any, res: any): Promise<any | null>;
  isAdmin?: (req: any) => Promise<boolean>;
  mailReady?: () => boolean;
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

  interface Row { act: AgentLetterAct; nonce: string | null; on: string | null }
  type Seen = { ok: true; view: AgentLetterView; p: StoredOpenProposal | null };

  /** What this row would do for this person now: the act's own gate, what stands in the way, and what to know first. */
  async function look(req: Request, viewer: any, ref: string, row: Row): Promise<Seen | Refused> {
    const pool = getPool();
    const userId = String(viewer.id);
    const kind = letterRefKind(ref);
    const p = kind === "open" ? await readOpenProposal(pool, ref) : null;
    const a = kind === "member" ? await readApplication(pool, ref) : null;
    if ((!p || p.status === "unconfirmed") && !a) return refused(404, "not_found", "There is no application by that reference.");
    if (await isApplicant({ getPool, members } as unknown as ReviewDeps, ref, userId)) return refused(403, "own", AGENT_LETTER_WORDS.own);

    // The act's own gate, as its page asks it.
    let closesAs: AgentCloseAs | null = null;
    const decided = p ? p.status !== "confirmed" : !WAITING.has(a!.status);
    if (row.act === "close" && p && !decided) {
      const c = await deps.closing(p, userId);
      if (!c.ok) return { ok: false, status: c.status, body: c.body };
      closesAs = c.as;
    } else {
      const welcomes = await isOnboardingPerson(pool, userId);
      const fills = () => deps.liveHoldersOf("org.seat").then((h) => h.includes(userId));
      const admin = async () => (deps.isAdmin ? deps.isAdmin(req) : false);
      const may = welcomes || (row.act === "reply" ? (await admin()) || (!!p && (await fills())) : await fills());
      if (!may) return refused(403, "not_a_holder", AGENT_LETTER_WORDS.notAllowed);
    }

    const steps = await stepsOf(pool, ref);
    const replied = steps.some((s) => s.kind === "first_reply");
    const to = await recipientFor(pool, members, ref);
    const view: AgentLetterView = { ref, act: row.act, first: greetingName(p ? p.name : (to?.name ?? null)), mailbox: to ? mailboxPrint(to.email) : null, closesAs, blocked: null, flags: [] };
    const blocked = async (): Promise<AgentLetterBlock | null> => {
      if (row.act === "close" && !p) return "no_close_here";
      if (decided || steps.some((s) => s.kind === "decided")) return "decided";
      if (row.act === "mark_only") {
        if (replied) return "already_replied";
        const confirmed = steps.find((s) => s.kind === "confirmed");
        if (!confirmed) return "no_record_here";
        const day = (d: Date) => civilDateKey(d, deps.timezone());
        return !row.on || row.on > day(now()) || row.on < day(p ? p.createdAt : confirmed.at) ? "day" : null;
      }
      if (!to) return "no_address";
      if (await isSuppressed(pool, to.email)) return "suppressed";
      const before = await messageStatusByKey(pool, row.act === "close" ? closeKeyOf(ref, closesAs!) : agentLetterKey(ref, row.nonce!));
      if (before !== null) return WENT.has(before) ? "already_sent" : "tried_before";
      return deps.mailReady && !deps.mailReady() ? "mail_not_ready" : null;
    };
    view.blocked = await blocked();
    if (!view.blocked && row.act !== "mark_only") {
      if (await applicantLetterInLastDay(pool, emailKeyOf(to!.email))) view.flags.push("written_last_day");
      if (row.act === "reply" && replied) view.flags.push("replied_before");
    }
    return { ok: true, view, p };
  }

  app.get(DOOR, async (req, res) => {
    const viewer = await holder(req, res, "agent-letter-read", READS_PER_WINDOW);
    if (!viewer) return;
    const act = (AGENT_LETTER_ACTS as readonly unknown[]).includes(req.query.act) ? (req.query.act as AgentLetterAct) : null;
    const nonce = typeof req.query.letter === "string" && /^[0-9a-f]{32}$/.test(req.query.letter) ? req.query.letter : null;
    if (!act || (act !== "mark_only" && !nonce)) return res.status(400).json({ error: "bad_request", message: AGENT_LETTER_WORDS.act });
    const seen = await look(req, viewer, String(req.params.ref ?? ""), { act, nonce, on: readLetterDay(req.query.on) });
    if (!seen.ok) return res.status(seen.status).json(seen.body);
    res.set("Cache-Control", "private, no-store").json({ view: seen.view });
  });

  app.post(DOOR, async (req, res) => {
    const viewer = await holder(req, res, "agent-letter-send", WRITES_PER_WINDOW);
    if (!viewer) return;
    const userId = String(viewer.id);
    const approval = quotedApproval(req.body);
    if (!approval) return res.status(403).json({ error: "person_only", message: APPLICANT_DOOR_WORDS.personOnly });
    const read = readLetterRow({ ref: req.params.ref, act: req.body?.act, subject: req.body?.subject, body: req.body?.body, on: req.body?.on });
    if (!read.ok) return res.status(400).json({ error: "bad_request", message: read.error });
    const row = read.value;
    const { ref, act, on } = row;
    const shown = typeof req.body?.shown === "string" ? req.body.shown.slice(0, 200) : "";
    if (!shown) return res.status(400).json({ error: "shown", message: AGENT_LETTER_WORDS.shownNeeded });

    const nonce = act === "mark_only" ? null : agentLetterNonce(row.subject!, row.body!);
    if (nonce) await paced();
    const seen = await look(req, viewer, ref, { act, nonce, on });
    if (!seen.ok) return res.status(seen.status).json(seen.body);
    if (seen.view.blocked) return res.status(409).json({ error: seen.view.blocked, message: AGENT_LETTER_BLOCK_WORDS[seen.view.blocked] });
    if (echoHash(agentLetterEchoOf(seen.view, row)) !== shown) return res.status(409).json({ error: "shown_changed", message: AGENT_LETTER_WORDS.shownChanged });

    const pool = getPool();
    const about = { actorUserId: userId, actorKind: "agent" as const, entityType: kindWord(ref), entityRef: ref, audience: "admin" as const };
    // Stored first, and thrown when it cannot be: nothing goes without the quoted words beside it.
    await recordEvent(pool, { kind: "application.letter_by_agent", text: agentLetterAuditText(ref, act, on, approval.approvedBy, approval.approvalNote), ...about }, { throwOnFailure: true });
    const didNotGo = () => recordEvent(pool, { kind: "application.letter_by_agent", text: agentLetterNotSentText(ref), ...about });
    const agent = { approvedBy: approval.approvedBy, approvalNote: approval.approvalNote };

    if (act === "mark_only") {
      const stamped = await stampStep(pool, { ref, kind: "first_reply", at: now(), actorUserId: userId, detail: { outside: true, on, agent } });
      if (!stamped) return res.status(409).json({ error: "already_replied", message: AGENT_LETTER_BLOCK_WORDS.already_replied });
      return res.json({ success: true, outcome: "marked", message: AGENT_LETTER_WORDS.marked });
    }

    const letter = { subject: row.subject!, text: row.body! };
    if (act === "close") {
      const went = await deps.close(seen.p!, userId, seen.view.closesAs!, letter);
      if (went === null) return res.status(409).json({ error: "shown_changed", message: AGENT_LETTER_WORDS.shownChanged });
      if (!went) await didNotGo();
      return res.json({ success: true, outcome: went ? "closed_and_sent" : "closed_not_sent", message: went ? AGENT_LETTER_WORDS.closedAndSent : AGENT_LETTER_WORDS.closedNotSent });
    }

    const to = await recipientFor(pool, members, ref);
    if (!to || mailboxPrint(to.email) !== seen.view.mailbox) return res.status(409).json({ error: "shown_changed", message: AGENT_LETTER_WORDS.shownChanged });
    const name = greetingName(to.name);
    const r = await deps.postEmail({
      idempotencyKey: agentLetterKey(ref, nonce!),
      kind: "essential",
      origin: seen.p ? "open_proposal.personal" : "role.letter",
      to: { email: to.email, ...(name ? { name } : {}), ...(to.userId ? { userId: to.userId } : {}) },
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
      await stampStep(pool, { ref, kind: "wrote", subject: nonce!, at, actorUserId: userId, detail: { agent } });
      if ((await stepsOf(pool, ref)).some((s) => s.kind === "confirmed")) {
        await stampStep(pool, { ref, kind: "first_reply", at, actorUserId: userId, detail: { agent } });
        marked = true;
      }
    } catch (e) {
      console.warn(`[agent-letters] the letter to ${ref} went and its reply was not recorded: ${String((e as Error)?.message ?? e)}`);
    }
    res.json({ success: true, outcome: "sent", message: marked ? AGENT_LETTER_WORDS.sent : AGENT_LETTER_WORDS.sentUnmarked });
  });
}

/** The key the page's own no files its letter under (server/routes/openProposalDecide.ts `declineIt`, `notInviteIt`). */
const closeKeyOf = (ref: string, as: AgentCloseAs): string => `open-proposal:${ref}:${as === "not_invited" ? "not-invited" : "declined"}`;
const kindWord = (ref: string): string => (ref.startsWith("op-") ? "open_proposal" : "application");
