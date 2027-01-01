/**
 * THE GATE'S CARDS: PEOPLE'S VOTES AND COMMENTS (Rye, 29 Nov 2026; the contract is shared/gateCards.ts).
 *
 *   GET    /api/admin/gate-cards                         every card's order (and totals, for the onboarding team)
 *   POST   /api/admin/gate-cards/:ref/vote                { vote: "up" | "down" | "none", role: the role id, or "" for a card that names none }
 *   GET    /api/admin/gate-cards/:ref/comments            the card's comments, a long one as its opening (shared/wholeCall.ts)
 *   GET    /api/admin/gate-cards/:ref/comments/:id        every word of one comment, on the press that opens it
 *   POST   /api/admin/gate-cards/:ref/comments            { body }
 *   DELETE /api/admin/gate-cards/:ref/comments/:id        the writer removes their own
 *   GET    /api/admin/gate-cards/inbound                  the forms on the Questions, Joining and Investors tabs
 *   GET    /api/admin/gate-cards/decided                  the decided proposals: stamp, who decided, the letter, archived
 *   POST   /api/admin/gate-cards/archive                  { refs, archived }: put decided cards away from the board, or back
 *
 * A FORM'S CARD (the lead, 30 Nov 2026; shared/gateInbound.ts) is `sub-<id>` and has the same tools: votes, comments
 * and the story. Questions and Joining are read by the board's own readers; Investors by admins and founders only, so
 * an investor's card, its votes and its comments are nobody else's. A form is never voted on by the person who sent it.
 *
 * WHO: the board's own reader rule, the desk's (`GET /api/admin/open-proposals`): a person holding the onboarding role
 * now, or anyone `intake.moderate` lets read the desk. "Anyone who can see those cards can give an up or down vote".
 * The applicant doors' guard runs first on this prefix (server/lib/applicantDoorGuard.ts): an agent ACCOUNT gets no
 * card, no vote, no comment and no count, and a write through the connector is refused, because voting and writing
 * about an applicant is a person's act. Nobody votes on, or comments on, their own application.
 *
 * WHAT A VOTE DOES: it sorts. Nothing here calls a stage, a letter, a conversation or a notice.
 */
import type { Express, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import { APPLICANT_DOOR_PREFIXES, applicantDoorGuard, notTheTeam } from "../lib/applicantDoorGuard";
import { applicationDeciders, welcomesPeople } from "../lib/onboardingRole";
import { kindOfRef } from "../../shared/applicationReview";
import { cleanComment, parseVote, parseVoteRole, ranksOf, roleVoteKey, roleVotesOf, seesVoteTotals, sumOfVotes, tallyOf, voteChoice, voteValue, wholeVotes, type CardVotes, type GateCardsRead, type GateComment, type RoleVotes } from "../../shared/gateCards";
import * as repo from "../repos/gateCards";
import { readOpenProposal } from "../repos/openProposals";
import { readApplication } from "../repos/seatApplications";
import { timelineFor } from "../lib/applicantTimeline";
import { CALENDAR_FLAGS, type CalendarFlag } from "../../shared/calendarBooking";
import { stageFactsOf } from "../repos/applicationReview";
import { stageAt } from "../../shared/applicationStageTiming";
import { adminsOnly, formIdOf, formRefOf, inboundTabOf, INBOUND_TABS, INBOUND_TYPES, nextInboundStep, onBoard, type InboundCard, type InboundTab, type InvestorReached } from "../../shared/gateInbound";
import { INVESTOR_INTEREST_FORM, namesAHolder } from "../../shared/investorInterest";
import { seraTaskIdFrom } from "../../shared/submissionHandling";
import { listInbound, readInbound, type InboundRow } from "../repos/gateInbound";
import { submissionStatusNotice } from "../lib/submissionNotices";
import { voiceViewerOf } from "../lib/voiceForViewer";
import { formReplies } from "../lib/formLetter";
import * as board from "../repos/gateBoard";
import { archiveRefsOf, letterStateOf, type DecidedCard, type DecidedRead, type LatestStep } from "../../shared/gateBoard";
import { decideRule } from "../lib/openProposalDecide";
import { adoptRefusal } from "../../shared/seatApplications";
import { COMMENT_MAX, commentOver } from "../../shared/gateCards";
import { charactersOver, servedText } from "../../shared/wholeCall";
import type { LetterLost, UnseenApplication } from "../../shared/confirmationLetter";
import { OPEN_CONFIRM_HOURS } from "../../shared/openProposals";
import { lostLetters, waitingOnAddress } from "../repos/confirmationLetters";
import { applicationRoleNames } from "../lib/roleWords";

export interface GateCardsDeps {
  getPool(): Pool;
  authedUser(req: any): Promise<any | null>;
  guardCapability(req: any, res: any, capability: string, refusal?: { status: number; body: unknown }): Promise<boolean>;
  liveHoldersOf(capability: string): Promise<string[]>;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  /** Whether this person is the application's own applicant (server/lib/applicationReview.ts `isApplicant`). */
  isApplicant(ref: string, userId: string): Promise<boolean>;
  /** A member's name, for the first name a comment is signed with. */
  nameOf(userId: string): Promise<string | null>;
  /** The roles on offer, as the desk names them (`Name (Circle)`), for a decided card's roles. */
  roleFacts?: () => Promise<Array<{ id: string; name: string; circle: string; futureVenture?: boolean }>>;
  now?: () => Date;
}

const BASE = "/api/admin/gate-cards";
/** The door that serves the whole of one long comment, asking who the reader is again. */
const commentHref = (ref: string, id: number): string => `${BASE}/${encodeURIComponent(ref)}/comments/${id}`;
const NOT_HERE = { error: "not_found", message: "That card is not here." };
const MINUTE = 60_000;

export const GATE_CARD_WORDS = {
  own: "Your own application is decided by others: you do not vote or comment on it.",
  vote: "Say up, down or none.",
  role: "Say which of the roles this application is for the vote is about.",
  comment: "Write a few words first.",
  commentTooLong: (over: number) =>
    `That is ${charactersOver(over)} more than one comment holds (${COMMENT_MAX.toLocaleString("en")}, about three hours of talk). Nothing was saved and nothing was cut. Put the rest in a second comment.`,
  archiveRefs: "Say which decided cards, up to 100.",
  archiveWho: "Removing a card from the board is for the people who accept or decline proposals.",
  archiveOpen: "Only a decided card can be removed from the board. This one is still in review.",
} as const;

export function registerGateCards(app: Express, deps: GateCardsDeps): void {
  app.use([...APPLICANT_DOOR_PREFIXES.gateCards], applicantDoorGuard(deps));
  const now = () => (deps.now ? deps.now() : new Date());

  /** The person who may see the cards, by the desk's rule, or null after answering. */
  async function reader(req: Request, res: Response): Promise<{ id: string; name: string; welcomer: boolean; admin: boolean } | null> {
    const me = await deps.authedUser(req);
    if (me?.id == null) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    const welcomer = await welcomesPeople(req, deps.getPool(), me);
    if (!welcomer && !(await deps.guardCapability(req, res, "intake.moderate", notTheTeam(true)))) return null;
    // An admin or a founder, a person (never an agent): the only readers of the Investors tab.
    const admin = (await voiceViewerOf(req, deps.getPool(), me)).admin;
    return { id: String(me.id), name: String(me.name ?? ""), welcomer, admin };
  }

  /** A form card's row, when the ref names a form a tab holds, or null. */
  async function formOf(ref: string): Promise<(InboundRow & { tab: InboundTab }) | null> {
    const id = formIdOf(ref);
    if (!id) return null;
    const row = await readInbound(deps.getPool(), id);
    const tab = row ? inboundTabOf(row.type) : null;
    return row && tab ? { ...row, tab } : null;
  }

  /** Whether this reader may see this card: any application card; a form card only in a tab they read. */
  async function sees(who: { admin: boolean }, ref: string): Promise<boolean> {
    if (kindOfRef(ref)) return true;
    const form = await formOf(ref);
    return !!form && (!adminsOnly(form.tab) || who.admin);
  }

  /** The application this ref names, if it exists. */
  async function exists(ref: string): Promise<boolean> {
    const pool = deps.getPool();
    if (kindOfRef(ref) === "open") return !!(await readOpenProposal(pool, ref));
    if (kindOfRef(ref) === "member") return !!((await readApplication(pool, ref)) ?? (await readApplication(pool, ref.slice(3))));
    return false;
  }

  /** Whether this card is the reader's own application or form, by every spelling of its reference, as `writable` asks. */
  async function isOwnCard(ref: string, userId: string): Promise<boolean> {
    const form = await formOf(ref);
    if (form) return form.userId === userId;
    return (await deps.isApplicant(ref, userId)) || (kindOfRef(ref) === "member" && kindOfRef(ref.slice(3)) === "member" && (await deps.isApplicant(ref.slice(3), userId)));
  }

  /** The roles an application is for: a proposal's roles, a member's seats; none for a form or a conversation. */
  async function rolesOf(ref: string): Promise<string[]> {
    const pool = deps.getPool();
    if (kindOfRef(ref) === "open") return ((await readOpenProposal(pool, ref))?.body.roles ?? []).map((r) => r.roleId).filter(Boolean);
    if (kindOfRef(ref) === "member") return ((await readApplication(pool, ref)) ?? (await readApplication(pool, ref.slice(3))))?.seatIds ?? [];
    return [];
  }

  /** The card a write is about, for a person who may write on it, or null after answering. */
  async function writable(req: Request, res: Response, bucket: string): Promise<{ ref: string; userId: string } | null> {
    const who = await reader(req, res);
    if (!who) return null;
    if (await deps.overLimit(`gate-cards-${bucket}:${who.id}`, 60, 10 * MINUTE)) {
      res.status(429).json({ error: "too_many" });
      return null;
    }
    const ref = String(req.params.ref ?? "");
    const form = await formOf(ref);
    if (form ? adminsOnly(form.tab) && !who.admin : !kindOfRef(ref) || !(await exists(ref))) {
      res.status(404).json(NOT_HERE);
      return null;
    }
    // The applicant is asked by every spelling of the reference that `exists` accepts, so the refusal is one rule.
    const own = form
      ? form.userId === who.id
      : (await deps.isApplicant(ref, who.id)) || (kindOfRef(ref) === "member" && kindOfRef(ref.slice(3)) === "member" && (await deps.isApplicant(ref.slice(3), who.id)));
    if (own) {
      res.status(403).json({ error: "own", message: GATE_CARD_WORDS.own });
      return null;
    }
    return { ref, userId: who.id };
  }

  app.get(BASE, async (req, res) => {
    const who = await reader(req, res);
    if (!who) return;
    const pool = deps.getPool();
    const onTeam = who.welcomer || (await applicationDeciders(deps)).includes(who.id);
    const totals = seesVoteTotals(onTeam);
    const [kept, comments, steps, flagged, latestRows] = await Promise.all([repo.keptVotes(pool), repo.commentCounts(pool), repo.lastStepTimes(pool), repo.calendarFlags(pool), board.latestSteps(pool)]);
    // A VOTE IS FOR ONE ROLE APPLICATION (0464): each role someone voted on by role has its own votes; every other role,
    // and a card that names none, counts the votes from before (shared/gateCards.ts `roleVotesOf`).
    const byRole = roleVotesOf(kept.before, kept.byRole);
    // A card that names no role votes under '': those votes are the card's own, standing in front of the ones from before.
    const whole = wholeVotes(kept.before);
    for (const r of kept.byRole) if (r.roleId === "") whole.set(r.ref, byRole.get(roleVoteKey(r.ref, ""))!);
    const net = (v: ReadonlyMap<string, number>) => { const t = tallyOf(v); return t.up - t.down; };
    // One order across them all, so a role's own votes and the votes from before rank on one scale.
    const ranks = ranksOf(new Map([...Array.from(whole, ([ref, v]) => [ref, net(v)] as [string, number]), ...Array.from(byRole, ([key, v]) => [key, net(v)] as [string, number])]));
    const tallies = new Map(Array.from(whole, ([ref, v]) => [ref, tallyOf(v)]));
    const rolesOfRef = new Map<string, string[]>();
    for (const r of kept.byRole) {
      if (r.roleId === "") continue;
      const list = rolesOfRef.get(r.ref) ?? [];
      if (!list.includes(r.roleId)) list.push(r.roleId);
      rolesOfRef.set(r.ref, list);
    }
    const mine = new Map(Array.from(whole, ([ref, v]) => [ref, v.get(who.id)] as [string, number | undefined]).filter(([, v]) => v !== undefined));
    const cards: Record<string, CardVotes> = {};
    // A vote from before stands for every role its giver has not voted on, so beside votes by role only the people behind
    // the votes can say how many there are (shared/gateCards.ts `sumOfVotes`). Few cards hold both, so few are read.
    const old = wholeVotes(kept.before);
    const sums = new Map(await Promise.all(Array.from(rolesOfRef.keys()).filter((ref) => totals && old.has(ref)).map(async (ref) => [ref, sumOfVotes(await rolesOf(ref), old.get(ref), kept.byRole.filter((v) => v.ref === ref))] as const)));
    // An investor's card is for admins and founders only: nobody else is told it has votes or comments.
    const hidden = who.admin ? new Set<string>() : new Set((await listInbound(pool, INBOUND_TYPES.investors)).map((r) => formRefOf(r.id)));
    for (const ref of Array.from(new Set([...Array.from(tallies.keys()), ...Array.from(rolesOfRef.keys()), ...Array.from(comments.keys())]))) {
      if (hidden.has(ref)) continue;
      const t = tallies.get(ref);
      const roles: Record<string, RoleVotes> = {};
      for (const roleId of rolesOfRef.get(ref) ?? []) {
        const key = roleVoteKey(ref, roleId);
        const v = byRole.get(key);
        const rt = tallyOf(v);
        roles[roleId] = { rank: ranks.get(key) ?? 0, mine: voteChoice(v?.get(who.id)), ...(totals ? { up: rt.up, down: rt.down } : {}) };
      }
      cards[ref] = {
        rank: ranks.get(ref) ?? 0,
        mine: voteChoice(mine.get(ref)),
        comments: comments.get(ref) ?? 0,
        ...(totals && t ? { up: t.up, down: t.down } : {}),
        ...(Object.keys(roles).length ? { roles } : {}),
        ...(sums.has(ref) ? { sum: sums.get(ref) } : {}),
      };
    }
    const lastStep: Record<string, string> = {};
    for (const [ref, at] of Array.from(steps)) lastStep[ref] = at.toISOString();
    const calendarFlags: Record<string, CalendarFlag[]> = {};
    for (const [ref, list] of Array.from(flagged)) {
      const known = list.filter((f): f is CalendarFlag => (CALENDAR_FLAGS as readonly string[]).includes(f));
      if (known.length) calendarFlags[ref] = known;
    }
    // Each card's latest step by kind (the lead, 11 Dec 2026): the status line's "First reply sent · 2 days ago".
    const latest: Record<string, LatestStep> = {};
    for (const [ref, l] of Array.from(latestRows)) latest[ref] = { kind: l.kind, at: l.at.toISOString() };
    // A confirmation letter that was lost (shared/confirmationLetter.ts): on the card where there is one, else one line with
    // the roles and the day it is cleared. No name, no address and no reference of an application nobody may open.
    const waiting = await waitingOnAddress(pool);
    const lost = await lostLetters(pool, waiting.map((w) => w.id));
    const letterLost: Record<string, LetterLost> = {};
    const unseen: UnseenApplication[] = [];
    for (const w of waiting) {
      const how = lost.get(w.id);
      if (!how) continue;
      if (w.kept) letterLost[w.id] = how;
      else unseen.push({ roles: await applicationRoleNames(pool, w.roleIds, null), lost: how, clearsAt: new Date(w.createdAt.getTime() + OPEN_CONFIRM_HOURS * 60 * MINUTE).toISOString() });
    }
    const body: GateCardsRead = { totals, cards, lastStep, calendarFlags, latest, letterLost, unseen };
    res.set("Cache-Control", "private, no-store").json(body);
  });

  /*
   * THE INBOUND TABS (the lead, 30 Nov 2026): every form still on the board, by tab, for this reader. Questions and
   * Joining for the board's readers; Investors only for an admin or a founder, and left out for anyone else. Contact
   * details stay on the form's own page: a card carries a name, the kind, when it arrived and its step.
   */
  app.get(`${BASE}/inbound`, async (req, res) => {
    const who = await reader(req, res);
    if (!who) return;
    const pool = deps.getPool();
    const tabs: Partial<Record<InboundTab, InboundCard[]>> = {};
    const replies = await formReplies(pool, deps.nameOf);
    for (const tab of INBOUND_TABS) {
      if (adminsOnly(tab) && !who.admin) continue;
      tabs[tab] = (await listInbound(pool, INBOUND_TYPES[tab])).filter((r) => onBoard(r.status)).map((r) => {
        const next = nextInboundStep(r.type, r.status);
        const named = typeof r.data.name === "string" && r.data.name.trim() ? r.data.name.trim() : r.userName;
        return {
          ref: formRefOf(r.id),
          id: r.id,
          type: r.type,
          name: named ?? null,
          arrived: r.submittedAt ? r.submittedAt.toISOString() : null,
          status: r.status as InboundCard["status"],
          member: !!r.userId,
          next,
          ...(replies[r.id] ? { replied: replies[r.id] } : {}),
          toldOnNext: !!r.userId && !!next && !!submissionStatusNotice(r.type, next, r.data),
          // The form's task id in Sera, when it is one of Sera's tasks: the handling route tells Sera a reason only then.
          ...(seraTaskIdFrom(r.data) ? { seraTaskId: seraTaskIdFrom(r.data)! } : {}),
          // How an investor reached the village, so the card offers "Let them in" only where a key would open the page.
          ...(r.type === INVESTOR_INTEREST_FORM ? { reached: (r.userId ? "account" : namesAHolder({ userId: r.userId, data: r.data }) ? "proven" : "unproven") as InvestorReached } : {}),
        };
      });
    }
    // Whether this reader may move a form (the pipeline's own route asks `intake.moderate`). A holder of the
    // onboarding role reads these tabs without it, so the board offers them no move it would refuse. Asked of the
    // one gate with a refusal nobody sees: this read answers 200 either way.
    const quiet = { status: () => quiet, json: () => quiet } as unknown as Response;
    const mayMove = await deps.guardCapability(req, quiet, "intake.moderate");
    // Whether the form's own page (the forms desk, an admin's today) opens for this reader: an admin or a founder.
    res.set("Cache-Control", "private, no-store").json({ tabs, mayMove, mayOpen: who.admin });
  });

  /** Whether this person may decide applications (the decide routes' own rule), so may remove decided cards. */
  async function mayDecide(userId: string): Promise<boolean> {
    return adoptRefusal(await decideRule(deps), userId, "") === null;
  }

  /*
   * THE DECIDED CARDS (the lead, 11 Dec 2026): every proposal that was on the board and is decided, with its stamp
   * (Accepted, Declined, Withdrawn), when and who decided, whether the decision letter has gone, and whether it is
   * archived from the board view. The board's own readers; a name the 90-day removal took stays absent.
   */
  app.get(`${BASE}/decided`, async (req, res) => {
    const who = await reader(req, res);
    if (!who) return;
    const pool = deps.getPool();
    const [rows, archive, roles, mayRemove] = await Promise.all([board.decidedProposals(pool), board.readArchive(pool), deps.roleFacts ? deps.roleFacts().catch(() => []) : Promise.resolve([]), mayDecide(who.id)]);
    const letters = await board.decisionLetterStatuses(pool, rows);
    const roleOf = new Map(roles.map((r) => [r.id, r]));
    const firstNames = new Map<string, string | null>();
    for (const id of Array.from(new Set(rows.map((r) => r.actorUserId).filter((x): x is string => !!x)))) firstNames.set(id, String((await deps.nameOf(id)) ?? "").trim().split(/\s+/)[0] || null);
    const cards: DecidedCard[] = rows.map((r) => ({
      ref: r.ref,
      name: r.name,
      roles: r.roleIds.map((id) => {
        const f = roleOf.get(id);
        return { roleId: id, name: f ? `${f.name} (${f.circle})` : null, ...(f?.futureVenture ? { futureVenture: true as const } : {}) };
      }),
      outcome: r.outcome,
      decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
      decidedBy: r.byApplicant ? "applicant" : r.actorUserId ? (firstNames.get(r.actorUserId) ?? null) : null,
      letter: letterStateOf(letters.get(r.ref) ?? [], r.hasAddress),
      archived: archive[r.ref] ?? null,
    }));
    const body: DecidedRead = { cards, mayRemove };
    res.set("Cache-Control", "private, no-store").json(body);
  });

  /*
   * REMOVE FROM THE BOARD, one or many (the lead, 11 Dec 2026). It ARCHIVES: the card leaves the board view and the
   * record stays whole (no proposal, step, vote, comment or letter is touched; erasure has its own rules and the 90-day
   * name removal). `archived: false` brings cards back. Decided cards only, and only for whoever may decide.
   */
  app.post(`${BASE}/archive`, async (req, res) => {
    const who = await reader(req, res);
    if (!who) return;
    if (await deps.overLimit(`gate-cards-archive:${who.id}`, 60, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    // Who first, then what: a person who may not decide is told so before anything about the body.
    if (!(await mayDecide(who.id))) return res.status(403).json({ error: "not_a_decider", message: GATE_CARD_WORDS.archiveWho });
    const refs = archiveRefsOf(req.body?.refs);
    if (!refs) return res.status(400).json({ error: "refs", message: GATE_CARD_WORDS.archiveRefs });
    const pool = deps.getPool();
    // A write through the connector is refused by the applicant door's guard above, so this is a person's press.
    const decided = await board.decidedAmong(pool, refs);
    if (refs.some((r) => !decided.has(r))) return res.status(409).json({ error: "not_decided", message: GATE_CARD_WORDS.archiveOpen });
    const archived = req.body?.archived !== false;
    const changed = await board.setArchived(pool, refs, archived, who.id, now());
    res.json({ success: true, archived, changed });
  });

  app.post(`${BASE}/:ref/vote`, async (req, res) => {
    // Who is asking comes first: a person who may not see the cards is told so, never told how to word a vote.
    const w = await writable(req, res, "vote");
    if (!w) return;
    const vote = parseVote(req.body?.vote);
    if (!vote) return res.status(400).json({ error: "vote", message: GATE_CARD_WORDS.vote });
    // A VOTE IS FOR ONE ROLE APPLICATION (the lead, 8 Dec 2026): the role named must be one this application is for, or
    // '' for a card that names none. One person, one vote on each: the unique key on (application, role, person).
    const roleId = parseVoteRole(req.body?.role);
    const roles = await rolesOf(w.ref);
    if (roleId === null || (roleId === "" ? roles.length > 0 : !roles.includes(roleId))) return res.status(400).json({ error: "role", message: GATE_CARD_WORDS.role });
    await repo.setVote(deps.getPool(), { ref: w.ref, roleId, userId: w.userId, vote: voteValue(vote), at: now() });
    res.json({ success: true, vote, role: roleId });
  });

  /*
   * ONE APPLICANT'S TIMELINE (the lead, 30 Nov 2026: "track every point of interaction in this process"): the whole
   * story in order, from what is already recorded (server/lib/applicantTimeline.ts). The card's own readers and nobody
   * else: no new power, and an agent account is refused by the guard above before this runs. A vote's direction only to
   * a reader who sees vote totals.
   */
  app.get(`${BASE}/:ref/timeline`, async (req, res) => {
    const who = await reader(req, res);
    if (!who) return;
    const ref = String(req.params.ref ?? "");
    if (!(await sees(who, ref))) return res.status(404).json(NOT_HERE);
    const onTeam = who.welcomer || (await applicationDeciders(deps)).includes(who.id);
    const timeline = await timelineFor({ getPool: deps.getPool, nameOf: deps.nameOf }, ref, { withVotes: seesVoteTotals(onTeam) });
    if (!timeline) return res.status(404).json(NOT_HERE);
    res.set("Cache-Control", "private, no-store").json({ timeline });
  });

  app.get(`${BASE}/:ref/comments`, async (req, res) => {
    const who = await reader(req, res);
    if (!who) return;
    const ref = String(req.params.ref ?? "");
    // Asked as the door to one comment asks it, below.
    if (!(await sees(who, ref)) || (await isOwnCard(ref, who.id))) return res.status(404).json(NOT_HERE);
    const pool = deps.getPool();
    // A page is sent a long comment's opening; `?text=whole` is the guide's own read, as this same reader (guideComments.ts).
    const whole = req.query?.text === "whole";
    const stored = await repo.commentsOf(pool, ref, whole);
    const first = new Map<string, string>();
    for (const id of Array.from(new Set(stored.map((c) => c.authorUserId)))) first.set(id, String((await deps.nameOf(id)) ?? "").trim().split(/\s+/)[0] ?? "");
    // The step each note was written at ("at Our review", 4b), read from the stamps already kept: no column, no guess.
    const facts = await stageFactsOf(pool, ref).catch(() => null);
    const comments: GateComment[] = stored.map((c) => ({ id: c.id, by: first.get(c.authorUserId) || "A member", ...(whole ? { body: c.body } : servedText(c.body, c.chars, commentHref(ref, c.id))), at: c.createdAt.toISOString(), mine: c.authorUserId === who.id, stage: facts ? stageAt(facts, c.createdAt.getTime()) : null }));
    res.set("Cache-Control", "private, no-store").json({ comments });
  });

  /** The whole of one comment. Its card's readers are asked again; the applicant and anybody else learn nothing. */
  app.get(`${BASE}/:ref/comments/:id`, async (req, res) => {
    const who = await reader(req, res);
    if (!who) return;
    if (await deps.overLimit(`gate-cards-comment-text:${who.id}`, 120, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = String(req.params.ref ?? "");
    const id = Number(req.params.id);
    const may = Number.isInteger(id) && id > 0 && (await sees(who, ref)) && !(await isOwnCard(ref, who.id));
    const comment = may ? await repo.commentById(deps.getPool(), ref, id) : null;
    if (!comment) return res.status(404).json(NOT_HERE);
    res.set("Cache-Control", "private, no-store").json({ body: comment.body });
  });

  app.post(`${BASE}/:ref/comments`, async (req, res) => {
    const w = await writable(req, res, "comment");
    if (!w) return;
    const body = cleanComment(req.body?.body);
    if (!body) {
      const over = commentOver(req.body?.body);
      return res.status(400).json(over ? { error: "too_long", message: GATE_CARD_WORDS.commentTooLong(over) } : { error: "comment", message: GATE_CARD_WORDS.comment });
    }
    // A person's note for the people who see the cards. It is never sent to the applicant: nothing here posts mail.
    const id = await repo.addComment(deps.getPool(), { ref: w.ref, userId: w.userId, body, at: now() });
    res.json({ success: true, id });
  });

  app.delete(`${BASE}/:ref/comments/:id`, async (req, res) => {
    const w = await writable(req, res, "comment");
    if (!w) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).json(NOT_HERE);
    if (!(await repo.removeOwnComment(deps.getPool(), { ref: w.ref, id, userId: w.userId, at: now() }))) return res.status(404).json(NOT_HERE);
    res.json({ success: true });
  });
}
