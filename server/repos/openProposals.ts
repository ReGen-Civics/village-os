/**
 * `open_role_proposals` and `open_proposal_links` (0305). Every statement
 * open proposals run lives here, so the tables' readers and writers stay
 * enumerable: the route (server/routes/openProposals.ts) and its tidy job call
 * these and hold no SQL of their own. The contract is shared/openProposals.ts.
 *
 * Instants are written from Node's clock and read back with UNIX_TIMESTAMP,
 * as server/repos/roleProposals.ts does, so the database's own zone never
 * moves one. Raw SQL only, never `dbCollection`.
 *
 * THE DECISION RIDES IN THE BODY (part B). An adoption is recorded in words
 * that name a role, and under the authority it was made by (`org.seat@<role
 * id>`), and the account the invitation later makes carries that authority.
 * Both are written once, with the status, as two plain keys of `body_json`
 * (`decidedWords`, `decidedAuthority`), so part B needs no migration. The
 * body's reader (`openBodyOf`) never sees them, and they name nobody, so the
 * tidy job's anonymising leaves them as they are.
 */
import { emailKeyOf } from "../../shared/comms/address";
import { overLimitOf, type OverLimitStamp } from "../../shared/commitmentLimit";
import { heldSplitsOf, type HeldSplit } from "../../shared/proposalCompare";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { openBodyOf, OPEN_PROPOSAL_STATUSES, type OpenProposalBody, type OpenProposalStatus } from "../../shared/openProposals";
import { OPEN_INVITE_PREFIX, type OpenDecision } from "../../shared/openProposalDecide";
import type { EnglishWords, WrittenWords } from "../../shared/voiceNotes";
import { deleteReferencesOf } from "./applicantOnboarding";
import { EMAIL_KEY_IS, twice } from "./exactAddress";

type Db = Pool | PoolConnection;

export interface StoredOpenProposal {
  id: string;
  name: string | null;
  email: string | null;
  status: OpenProposalStatus;
  targetSeasonId: string | null;
  body: OpenProposalBody;
  linkId: string | null;
  createdAt: Date;
  confirmedAt: Date | null;
  decidedAt: Date | null;
  /** The decision in words and the authority it was made under, once decided (part B). */
  decision: OpenDecision;
  /** Kept although its confirmation email did not go: the address is not confirmed yet. Null for every other proposal. */
  addressUnconfirmed: AddressUnconfirmed | null;
  /** A decider's choice to adopt above a role's limit (shared/commitmentLimit.ts). Written by the decider door only. */
  overLimit?: OverLimitStamp[];
  /** The deliverables a saved split gives this person, by role (shared/proposalCompare.ts). Read by the admin section only. */
  held?: HeldSplit[];
}

/**
 * KEPT WHEN THE CONFIRMATION EMAIL DID NOT GO (Rye, 14 Nov 2026: "we still get
 * the application even if the email is broken"). The proposal is confirmed at
 * once, and this note rides in the body, beside the decision, so it needs no
 * migration: when it was kept and, once one has gone, when its confirmation
 * email went. No `sentAt` means one is still owed. Cleared when the address opens its link.
 */
export interface AddressUnconfirmed {
  since: Date;
  /** True until a confirmation email has gone to the address: no `sentAt` yet. */
  owed: boolean;
  /** When a confirmation email went, if one has. Absent from the body until then, never a JSON null. */
  sentAt: Date | null;
}

const dateOr = (v: unknown): Date | null => {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

function addressUnconfirmedOf(raw: unknown): AddressUnconfirmed | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>).addressUnconfirmed : null;
  if (!o || typeof o !== "object") return null;
  const n = o as Record<string, unknown>;
  const sentAt = dateOr(n.sentAt);
  return { since: dateOr(n.since) ?? new Date(0), owed: !sentAt, sentAt };
}

const COLUMNS =
  "id, name, email, status, target_season_id, body_json, link_id, " +
  "UNIX_TIMESTAMP(created_at) AS created_s, UNIX_TIMESTAMP(confirmed_at) AS confirmed_s, UNIX_TIMESTAMP(decided_at) AS decided_s";

const json = (v: unknown): unknown => {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") {
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  }
  return v;
};

const fromSeconds = (v: unknown): Date | null => (v === null || v === undefined ? null : new Date(Number(v) * 1000));

const textOr = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/** The decision kept in the body, whatever else the body holds. Never throws. */
function decisionOf(raw: unknown): OpenDecision {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { words: textOr(o.decidedWords), authority: textOr(o.decidedAuthority) };
}

function rowOf(r: any): StoredOpenProposal {
  const status = (OPEN_PROPOSAL_STATUSES as readonly string[]).includes(String(r.status)) ? (r.status as OpenProposalStatus) : "unconfirmed";
  return {
    id: String(r.id),
    name: r.name ?? null,
    email: r.email ?? null,
    status,
    targetSeasonId: r.target_season_id ?? null,
    body: openBodyOf(json(r.body_json)),
    linkId: r.link_id ?? null,
    createdAt: fromSeconds(r.created_s) as Date,
    confirmedAt: fromSeconds(r.confirmed_s),
    decidedAt: fromSeconds(r.decided_s),
    decision: decisionOf(json(r.body_json)),
    addressUnconfirmed: addressUnconfirmedOf(json(r.body_json)),
    ...stampsOf(json(r.body_json)),
  };
}

/** The deciders' stamps in a stored body (server/repos/proposalStamps.ts), left out when there are none. */
function stampsOf(raw: unknown): Pick<StoredOpenProposal, "overLimit" | "held"> {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const over = overLimitOf(o.overLimit);
  const held = heldSplitsOf(o.heldSplit);
  return { ...(over.length ? { overLimit: over } : {}), ...(held.length ? { held } : {}) };
}

export async function insertOpenProposal(
  db: Db,
  /** An agent's proposal (0374) has no address: its keeper is signed in, and is told in the bell. */
  p: { id: string; name: string; email: string | null; emailKey: string | null; targetSeasonId: string | null; body: OpenProposalBody; confirmHash: string; linkId: string | null; now: Date },
): Promise<void> {
  await db.query(
    "INSERT INTO open_role_proposals (id, name, email, email_key, status, target_season_id, body_json, confirm_hash, link_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [p.id, p.name, p.email, p.emailKey, "unconfirmed", p.targetSeasonId, JSON.stringify(p.body), p.confirmHash, p.linkId, p.now],
  );
}

/** One proposal, or null. Pass a transaction's connection and `lock` to hold its row until commit. */
export async function readOpenProposal(db: Db, id: string, lock = false): Promise<StoredOpenProposal | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM open_role_proposals WHERE id = ? LIMIT 1${lock ? " FOR UPDATE" : ""}`, [id]);
  return rows[0] ? rowOf(rows[0]) : null;
}

/** Several proposals by id, in one read. */
export async function openProposalsByIds(db: Db, ids: readonly string[]): Promise<StoredOpenProposal[]> {
  if (!ids.length) return [];
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM open_role_proposals WHERE id IN (?)`, [[...ids]]);
  return rows.map(rowOf);
}

/**
 * WHEN AN ADOPTED PROPOSAL'S INVITATION LAST WENT, and whether the email did:
 * kept in the body beside the decision, so no column is needed. Each send
 * (the adoption, then every "send again") replaces it.
 */
export async function noteInvitationSent(db: Db, id: string, at: Date, emailed: boolean): Promise<void> {
  await db.query(
    "UPDATE open_role_proposals SET body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.invitationSentAt', ?, '$.invitationEmailed', ?) WHERE id = ? AND status = 'adopted'",
    [at.toISOString(), emailed ? 1 : 0, id],
  );
}

export async function invitationSentOf(db: Db, id: string): Promise<{ at: Date; emailed: boolean } | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT JSON_UNQUOTE(JSON_EXTRACT(body_json, '$.invitationSentAt')) AS at, JSON_EXTRACT(body_json, '$.invitationEmailed') AS emailed FROM open_role_proposals WHERE id = ? LIMIT 1",
    [id],
  );
  const raw = rows[0]?.at;
  if (!raw || raw === "null") return null;
  const at = new Date(String(raw));
  return Number.isNaN(at.getTime()) ? null : { at, emailed: Number(rows[0]?.emailed) === 1 };
}

/**
 * The applicant asked for a new invitation from their status page. Kept in the
 * body beside the invitation's own note, so it needs no migration. Written once:
 * the first ask's time stands. True when this call wrote it.
 */
export async function noteNewInvitationAsked(db: Db, id: string, at: Date): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.newInvitationAskedAt', ?) " +
      "WHERE id = ? AND status = 'adopted' AND anonymised_at IS NULL AND JSON_EXTRACT(body_json, '$.newInvitationAskedAt') IS NULL",
    [at.toISOString(), id],
  );
  return Number(result.affectedRows ?? 0) === 1;
}

/** When the applicant asked for a new invitation, or null. */
export async function newInvitationAskedOf(db: Db, id: string): Promise<Date | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT JSON_UNQUOTE(JSON_EXTRACT(body_json, '$.newInvitationAskedAt')) AS at FROM open_role_proposals WHERE id = ? LIMIT 1", [id]);
  const raw = rows[0]?.at;
  if (!raw || raw === "null") return null;
  const at = new Date(String(raw));
  return Number.isNaN(at.getTime()) ? null : at;
}

/**
 * DECIDE A CONFIRMED PROPOSAL, once (part B): adopted or declined, the moment
 * it was decided, and the decision kept in the body. Guarded on `confirmed`, so
 * of two deciders at once exactly one moves it. True when this call did.
 */
export async function decideOpenProposal(
  db: Db,
  id: string,
  to: "adopted" | "declined",
  decision: OpenDecision,
  now: Date,
  note: string | null = null,
): Promise<boolean> {
  // A decider's note for the applicant rides in the same write, so it is there the moment the status is.
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET status = ?, decided_at = ?, " +
      "body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.decidedWords', ?, '$.decidedAuthority', ?" + (note ? ", '$.note', ?" : "") + ") " +
      "WHERE id = ? AND status = 'confirmed'",
    note ? [to, now, decision.words ?? "", decision.authority ?? "", note, id] : [to, now, decision.words ?? "", decision.authority ?? "", id],
  );
  return Number(result.affectedRows ?? 0) === 1;
}

/**
 * Rewrite a confirmed proposal's term to the moon running now (role journey L5,
 * "adopt for the moon running now"). Guarded on `confirmed`, so a decided
 * proposal is never changed under its decision. True when this call did.
 */
export async function rewriteTerm(db: Db, id: string, term: { startsOn: string; endsOn: string }): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.term', JSON_OBJECT('kind', 'moon', 'startsOn', ?, 'endsOn', ?)) WHERE id = ? AND status = 'confirmed'",
    [term.startsOn, term.endsOn, id],
  );
  return Number(result.affectedRows ?? 0) === 1;
}

/**
 * Confirm the proposal a token's hash names: only an unconfirmed one made after
 * `notBefore`, and only once, because its status moves as it is used. The
 * proposal it confirmed, or null. The hash stays, so the same link pressed again
 * is known for what it is (`proposalOfLink`).
 *
 * TWO PRESSES AT ONCE (a phone that tries again by itself): the row is locked as
 * it is read, so the second waits for the first and then finds it confirmed.
 *
 * `addressUnconfirmed`: the server confirms it itself because its confirmation
 * email did not go, and the note that says so is written in the same UPDATE,
 * so the proposal is never confirmed without it. Nobody holds that link, so its
 * hash goes.
 */
export async function confirmOpenProposal(db: Db, confirmHash: string, notBefore: Date, now: Date, opts: { addressUnconfirmed?: boolean } = {}): Promise<StoredOpenProposal | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id FROM open_role_proposals WHERE confirm_hash = ? AND status = 'unconfirmed' AND created_at > ? LIMIT 1 FOR UPDATE",
    [confirmHash, notBefore],
  );
  const id = rows[0]?.id ? String(rows[0].id) : null;
  if (!id) return null;
  const note = opts.addressUnconfirmed
    ? ", confirm_hash = NULL, body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.addressUnconfirmed', JSON_OBJECT('since', ?))"
    : "";
  const [result] = await db.query<ResultSetHeader>(
    `UPDATE open_role_proposals SET status = 'confirmed', confirmed_at = ?${note} WHERE id = ? AND status = 'unconfirmed' AND confirm_hash = ?`,
    opts.addressUnconfirmed ? [now, now.toISOString(), id, confirmHash] : [now, id, confirmHash],
  );
  if (Number(result.affectedRows ?? 0) !== 1) return null;
  return readOpenProposal(db, id);
}

/**
 * The proposal a confirmation link was sent for, whatever has become of it since, or null when none knows the link. It only
 * reads. On a weak connection our answer can be lost after the work is done, and people press the link in the email again
 * to find their way back: the route tells both what is true now. `cleared`: its details were removed.
 */
export async function proposalOfLink(db: Db, confirmHash: string): Promise<{ proposal: StoredOpenProposal; cleared: boolean } | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS}, anonymised_at IS NOT NULL AS cleared FROM open_role_proposals WHERE confirm_hash = ? LIMIT 1`, [confirmHash]);
  return rows[0] ? { proposal: rowOf(rows[0]), cleared: Number(rows[0].cleared) === 1 } : null;
}

/**
 * Put an adoption back, when the place it was to make could not be made: the
 * proposal waits on the village again, its decision cleared. Guarded on
 * `adopted`, and only ever called by the request that adopted it.
 */
export async function undoAdoption(db: Db, id: string): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET status = 'confirmed', decided_at = NULL, " +
      "body_json = JSON_REMOVE(COALESCE(body_json, JSON_OBJECT()), '$.decidedWords', '$.decidedAuthority', '$.note') WHERE id = ? AND status = 'adopted'",
    [id],
  );
  return Number(result.affectedRows ?? 0) === 1;
}

/** The proposals waiting with the village, or in any one status, oldest first. */
/** The proposals adopted most recently, newest first: the Gate's Start column reads those still in their first week. */
export async function listRecentlyAdopted(db: Db, limit = 200): Promise<StoredOpenProposal[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM open_role_proposals WHERE status = 'adopted' AND decided_at IS NOT NULL ORDER BY decided_at DESC, id LIMIT ?`, [Math.max(1, Math.trunc(limit))]);
  return rows.map(rowOf);
}

export async function listOpenProposals(db: Db, statuses: readonly OpenProposalStatus[], limit = 200): Promise<StoredOpenProposal[]> {
  if (statuses.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE status IN (${statuses.map(() => "?").join(",")}) ORDER BY created_at, id LIMIT ?`,
    [...statuses, Math.max(1, Math.trunc(limit))],
  );
  return rows.map(rowOf);
}

/**
 * Every proposal for one agent account (0374) in these statuses, oldest first, with NO cap (audit, 15 Nov 2026):
 * who keeps an agent is read from these, and a keeper past a capped list read as nobody, so any member could claim it.
 */
export async function proposalsForAgent(db: Db, agentUserId: string, statuses: readonly OpenProposalStatus[]): Promise<StoredOpenProposal[]> {
  if (statuses.length === 0 || !agentUserId) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE status IN (${statuses.map(() => "?").join(",")}) AND JSON_UNQUOTE(JSON_EXTRACT(body_json, '$.agent.agentUserId')) = ? ORDER BY created_at, id`,
    [...statuses, agentUserId],
  );
  return rows.map(rowOf);
}

/** Every adopted proposal from one address (its folded key), oldest decision first. */
export async function adoptedForAddress(db: Db, emailKey: string): Promise<StoredOpenProposal[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE status = 'adopted' AND ${EMAIL_KEY_IS} ORDER BY decided_at, id`,
    twice(emailKey),
  );
  return rows.map(rowOf);
}

/**
 * A confirmed application from this address (its folded key) still waiting for the village, for any of these
 * roles; the oldest, or null (shared/applicationAgain.ts). Anonymised rows carry no key, so they never match.
 */
/** Every confirmed application from this address still waiting for the village, newest first (the applicant's profile card). */
/** The newcomer's buddy (the lead, 27 Nov 2026), kept on the proposal: a member id, or null for the default. */
export async function setBuddy(db: Db, id: string, userId: string | null): Promise<void> {
  await db.query("UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.buddyUserId', ?) WHERE id = ?", [userId, id]);
}

/** Ruling 8: Ops directed "start now" (the step `start_now`, Ops's own act on the walkthrough). */
export async function startNowOf(db: Db, id: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT 1 FROM application_steps WHERE application_ref = ? AND kind = 'start_now' LIMIT 1", [id]);
  return rows.length > 0;
}

export async function buddyOf(db: Db, id: string): Promise<string | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT JSON_UNQUOTE(JSON_EXTRACT(body_json, '$.buddyUserId')) AS b FROM open_role_proposals WHERE id = ? LIMIT 1", [id]);
  const b = rows[0]?.b;
  return b && b !== "null" ? String(b) : null;
}

/** Adopted proposals from this address, newest first (the newcomer's first week on their profile). */
export async function adoptedFromAddress(db: Db, emailKey: string): Promise<StoredOpenProposal[]> {
  if (!emailKey) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE status = 'adopted' AND ${EMAIL_KEY_IS} AND anonymised_at IS NULL ORDER BY decided_at DESC, id LIMIT 5`,
    twice(emailKey),
  );
  return rows.map(rowOf);
}

/** Whether a proposal's name and address are gone (closed and cleared, or erased). Unknown reads as gone. */
export async function isAnonymised(db: Db, id: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT anonymised_at IS NOT NULL AS gone FROM open_role_proposals WHERE id = ? LIMIT 1", [id]);
  return rows.length === 0 || Number(rows[0].gone) === 1;
}

/** The proposals at an address that still have a page: past confirming, details not yet removed. Newest first, a few. */
export async function pagesAtAddress(db: Db, emailKey: string, limit = 3): Promise<StoredOpenProposal[]> {
  if (!emailKey) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE status <> 'unconfirmed' AND ${EMAIL_KEY_IS} AND anonymised_at IS NULL ORDER BY created_at DESC, id LIMIT ?`,
    [...twice(emailKey), limit],
  );
  return rows.map(rowOf);
}

export async function waitingAllFromAddress(db: Db, emailKey: string): Promise<StoredOpenProposal[]> {
  if (!emailKey) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE status = 'confirmed' AND ${EMAIL_KEY_IS} AND anonymised_at IS NULL ORDER BY created_at DESC, id LIMIT 20`,
    twice(emailKey),
  );
  return rows.map(rowOf);
}

export async function waitingFromAddress(db: Db, emailKey: string, roleIds: readonly string[]): Promise<StoredOpenProposal | null> {
  if (!emailKey || roleIds.length === 0) return null;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE status = 'confirmed' AND ${EMAIL_KEY_IS} AND anonymised_at IS NULL ORDER BY created_at, id LIMIT 50`,
    twice(emailKey),
  );
  return rows.map(rowOf).find((p) => p.body.roles.some((r) => roleIds.includes(r.roleId))) ?? null;
}

/**
 * Every adopted proposal not anonymised, oldest first, with no date in the read (the joining-words backfill,
 * server/lib/joiningWordsBackfill.ts): an adoption whose `decided_at` was never stamped is still an adoption.
 */
export async function adoptedOpenProposals(db: Db): Promise<StoredOpenProposal[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM open_role_proposals WHERE status = 'adopted' AND anonymised_at IS NULL ORDER BY created_at, id`);
  return rows.map(rowOf);
}

/** Every adopted proposal decided before `before` that still carries a name or an address. */
export async function adoptedDecidedBefore(db: Db, before: Date): Promise<StoredOpenProposal[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE status = 'adopted' AND decided_at < ? AND anonymised_at IS NULL ORDER BY decided_at, id`,
    [before],
  );
  return rows.map(rowOf);
}

/**
 * WHAT ANONYMISING TAKES OFF A PROPOSAL'S BODY, one list for every path that
 * anonymises (one proposal, the decided ones, the expired ones, and erasure),
 * so a new personal field cannot be missed by one of them (security sweep,
 * 14 Nov 2026: `$.selfKnowledge` and `$.payAsk` were missed by all three,
 * `$.pieceSuggestions` by the expiry). The name, address and address key go
 * with the row's own columns. `ANONYMISE_KEEPS` is what stays, and the test
 * walks a body with every field filled against both lists.
 */
export const ANONYMISE_REMOVES = [
  "$.card.timeZone",
  "$.card.windows",
  "$.card.earliestStart",
  "$.links",
  "$.files",
  "$.photo",
  "$.socials",
  "$.facesDeclined",
  "$.aiNotes",
  "$.references",
  "$.backgroundCheck",
  "$.about",
  "$.note",
  "$.pieceSuggestions",
  "$.voice",
  "$.selfKnowledge",
  "$.lettersYes",
  "$.payAsk",
  "$.paySplit",
  // Each role's own price ask and split on a proposal naming several roles (the lead, 17 Nov 2026). A path that is
  // not there is passed over by JSON_REMOVE, so a one-role proposal loses nothing more.
  "$.roles[0].payAsk",
  "$.roles[0].paySplit",
  "$.roles[1].payAsk",
  "$.roles[1].paySplit",
  "$.roles[2].payAsk",
  "$.roles[2].paySplit",
  // The record of the applicant's edits (shared/proposalEdits.ts) keeps what their answers said before, so it goes too.
  "$.edits",
] as const;

/** What anonymising leaves: the application's substance, with nothing that names or reaches the person. */
export const ANONYMISE_KEEPS = ["kind", "roles", "why", "aim", "term", "card", "membership", "locale", "counterOffer", "agent", "knowUs", "rampUp"] as const;

const REMOVE_PERSONAL = `JSON_REMOVE(COALESCE(body_json, JSON_OBJECT()), ${ANONYMISE_REMOVES.map((path) => `'${path}'`).join(", ")})`;

/** The address each of these proposals came from, as its key. One whose address is gone is left out. */
export async function addressesOfProposals(db: Db, ids: readonly string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, email FROM open_role_proposals WHERE id IN (?) AND email IS NOT NULL", [[...ids]]);
  return new Map(rows.map((r) => [String(r.id), emailKeyOf(String(r.email))]));
}

/** The versions of the membership letter that applications from this address aligned with, once the address was confirmed. */
export async function letterVersionsFrom(db: Db, emailKey: string): Promise<Set<string>> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT DISTINCT JSON_UNQUOTE(JSON_EXTRACT(body_json, '$.membership.letterVersion')) AS version FROM open_role_proposals WHERE ${EMAIL_KEY_IS} AND confirmed_at IS NOT NULL AND JSON_EXTRACT(body_json, '$.addressUnconfirmed') IS NULL`,
    twice(emailKey),
  );
  return new Set(rows.map((r) => String(r.version ?? "")).filter(Boolean));
}

/**
 * A MEMBER'S OWN PUBLIC APPLICATIONS, for their erasure (security sweep, 14 Nov
 * 2026): every one not yet anonymised made from their address, and every one
 * whose invitation made or reached their account. Ids only.
 */
export async function openProposalsOfMember(db: Db, who: { emailKey: string; userId: string }): Promise<string[]> {
  const ids = new Set<string>();
  if (who.emailKey) {
    const [rows] = await db.query<RowDataPacket[]>(`SELECT id FROM open_role_proposals WHERE ${EMAIL_KEY_IS} AND anonymised_at IS NULL`, twice(who.emailKey));
    for (const r of rows) ids.add(String(r.id));
  }
  if (who.userId) {
    const [invites] = await db.query<RowDataPacket[]>("SELECT id FROM member_invites WHERE used_by_user_id = ? AND id LIKE ?", [who.userId, `${OPEN_INVITE_PREFIX}%`]);
    for (const r of invites) {
      const id = String(r.id).slice(OPEN_INVITE_PREFIX.length);
      if (id) ids.add(id);
    }
  }
  return Array.from(ids).sort();
}

/**
 * An application still waiting (unconfirmed or confirmed) is closed as withdrawn, before it is anonymised. True when this
 * call closed it. Its link confirms nothing from then on, and says that it was withdrawn (`proposalOfLink`).
 */
export async function withdrawForErasure(db: Db, id: string, now: Date): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET status = 'withdrawn', decided_at = ? WHERE id = ? AND status IN ('unconfirmed', 'confirmed')",
    [now, id],
  );
  return Number(result.affectedRows ?? 0) === 1;
}

/** Take the name and address off one proposal, once. True when this call did. */
export async function anonymiseOpenProposal(db: Db, id: string, now: Date): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET body_json = " + REMOVE_PERSONAL + ", name = NULL, email = NULL, email_key = NULL, anonymised_at = ? WHERE id = ? AND anonymised_at IS NULL",
    [now, id],
  );
  // The references the applicant gave once shortlisted (0412) go now, with the name and address, whoever anonymises.
  // The bulk paths (decided, expired) are cleared by the same tidy run's `clearReviewOf`.
  await deleteReferencesOf(db, [id]);
  return Number(result.affectedRows ?? 0) === 1;
}

/** Delete one proposal nobody could confirm, because its confirmation never went. Only while it is unconfirmed. */
export async function deleteOpenProposal(db: Db, id: string): Promise<void> {
  await db.query("DELETE FROM open_role_proposals WHERE id = ? AND status = 'unconfirmed'", [id]);
}

/**
 * Delete every proposal still unconfirmed that was made before `before`. How many went.
 * A proposal kept because its confirmation email did not go is confirmed, so it is never
 * one of these; the note is checked here too, so no path that leaves one unconfirmed loses it.
 */
export async function deleteUnconfirmedBefore(db: Db, before: Date): Promise<number> {
  const [result] = await db.query<ResultSetHeader>(
    "DELETE FROM open_role_proposals WHERE status = 'unconfirmed' AND created_at < ? AND JSON_EXTRACT(COALESCE(body_json, JSON_OBJECT()), '$.addressUnconfirmed') IS NULL",
    [before],
  );
  return Number(result.affectedRows ?? 0);
}

/**
 * The kept proposals whose address is still owed a confirmation email: still
 * waiting on the village, made after `since`, not anonymised, an address still
 * on the row, oldest first. The tidy job tries each again every hour.
 */
export async function owedConfirmations(db: Db, since: Date, limit = 50): Promise<StoredOpenProposal[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE status = 'confirmed' AND created_at > ? AND anonymised_at IS NULL AND email IS NOT NULL ` +
      "AND JSON_EXTRACT(body_json, '$.addressUnconfirmed') IS NOT NULL AND JSON_EXTRACT(body_json, '$.addressUnconfirmed.sentAt') IS NULL ORDER BY created_at, id LIMIT ?",
    [since, Math.max(1, Math.trunc(limit))],
  );
  return rows.map(rowOf);
}

/**
 * A new confirmation link for a kept proposal, before its email goes: only the
 * hash is kept, and it replaces any earlier one. True when written.
 */
export async function setKeptConfirmHash(db: Db, id: string, confirmHash: string): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET confirm_hash = ? WHERE id = ? AND anonymised_at IS NULL AND JSON_EXTRACT(body_json, '$.addressUnconfirmed') IS NOT NULL",
    [confirmHash, id],
  );
  return Number(result.affectedRows ?? 0) === 1;
}

/** The confirmation email to a kept proposal went: nothing more is owed, and when it went is kept. */
export async function noteKeptConfirmationSent(db: Db, id: string, at: Date): Promise<void> {
  await db.query(
    "UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.addressUnconfirmed.sentAt', ?) " +
      "WHERE id = ? AND JSON_EXTRACT(body_json, '$.addressUnconfirmed') IS NOT NULL",
    [at.toISOString(), id],
  );
}

/** The kept proposal a confirmation link's hash names, unless it was withdrawn, or null. */
export async function keptByConfirmHash(db: Db, confirmHash: string): Promise<StoredOpenProposal | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE confirm_hash = ? AND status NOT IN ('unconfirmed', 'withdrawn') AND anonymised_at IS NULL ` +
      "AND JSON_EXTRACT(body_json, '$.addressUnconfirmed') IS NOT NULL LIMIT 1",
    [confirmHash],
  );
  return rows[0] ? rowOf(rows[0]) : null;
}

/** The address of a kept proposal opened its link: the note goes, once. True when this call did. The hash stays (`proposalOfLink`). */
export async function confirmKeptAddress(db: Db, id: string, confirmHash: string): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET body_json = JSON_REMOVE(body_json, '$.addressUnconfirmed') WHERE id = ? AND confirm_hash = ? AND JSON_EXTRACT(body_json, '$.addressUnconfirmed') IS NOT NULL",
    [id, confirmHash],
  );
  return Number(result.affectedRows ?? 0) === 1;
}

/** Take the name and address off every declined or withdrawn proposal decided before `before`. How many. */
export async function anonymiseDecidedBefore(db: Db, before: Date, now: Date): Promise<number> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET body_json = " + REMOVE_PERSONAL + ", name = NULL, email = NULL, email_key = NULL, anonymised_at = ? " +
      "WHERE status IN ('declined', 'withdrawn') AND decided_at < ? AND anonymised_at IS NULL",
    [now, before],
  );
  return Number(result.affectedRows ?? 0);
}

/**
 * Close every confirmed proposal nobody decided before `before`, as withdrawn,
 * and take its name and address off in the same write. The form promises the
 * name and address go 90 days on; a proposal left waiting that long is as
 * good as a no. How many.
 */
/** What `expireUndecidedBefore` is about to close, read first, so the closed letter goes while the address is still here. */
export async function undecidedBefore(db: Db, before: Date, limit = 500): Promise<StoredOpenProposal[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM open_role_proposals WHERE status = 'confirmed' AND confirmed_at < ? AND anonymised_at IS NULL ORDER BY confirmed_at, id LIMIT ?`,
    [before, Math.max(1, Math.trunc(limit))],
  );
  return rows.map(rowOf);
}

export async function expireUndecidedBefore(db: Db, before: Date, now: Date): Promise<number> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET body_json = " + REMOVE_PERSONAL + ", status = 'withdrawn', decided_at = ?, name = NULL, email = NULL, email_key = NULL, anonymised_at = ? " +
      "WHERE status = 'confirmed' AND confirmed_at < ? AND anonymised_at IS NULL",
    [now, now, before],
  );
  return Number(result.affectedRows ?? 0);
}

/**
 * The same close, for these proposals only, under the same guard: the ones the
 * tidy job read and wrote to first. Returns the ids this call closed, so a
 * proposal a person decided a moment ago is never stamped as closed.
 */
export async function expireUndecided(db: Db, ids: readonly string[], before: Date, now: Date): Promise<string[]> {
  if (!ids.length) return [];
  const closed: string[] = [];
  for (const id of ids) {
    const [result] = await db.query<ResultSetHeader>(
      "UPDATE open_role_proposals SET body_json = " + REMOVE_PERSONAL + ", status = 'withdrawn', decided_at = ?, name = NULL, email = NULL, email_key = NULL, anonymised_at = ? " +
        "WHERE id = ? AND status = 'confirmed' AND confirmed_at < ? AND anonymised_at IS NULL",
      [now, now, id, before],
    );
    if (Number(result.affectedRows ?? 0) === 1) closed.push(id);
  }
  return closed;
}

// ── Links made for one person ───────────────────────────────────────────────

export interface StoredOpenLink {
  id: string;
  label: string;
  createdBy: string;
  createdAt: Date;
  revokedAt: Date | null;
}

const LINK_COLUMNS = "id, label, created_by, UNIX_TIMESTAMP(created_at) AS created_s, UNIX_TIMESTAMP(revoked_at) AS revoked_s";

const linkOf = (r: any): StoredOpenLink => ({
  id: String(r.id),
  label: String(r.label ?? ""),
  createdBy: String(r.created_by ?? ""),
  createdAt: fromSeconds(r.created_s) as Date,
  revokedAt: fromSeconds(r.revoked_s),
});

export async function insertOpenLink(db: Db, l: { id: string; tokenHash: string; label: string; createdBy: string; now: Date }): Promise<void> {
  await db.query("INSERT INTO open_proposal_links (id, token_hash, label, created_by, created_at) VALUES (?,?,?,?,?)", [l.id, l.tokenHash, l.label, l.createdBy, l.now]);
}

/** The link a token's hash names, only while it is switched on. */
export async function openLinkByHash(db: Db, tokenHash: string): Promise<StoredOpenLink | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${LINK_COLUMNS} FROM open_proposal_links WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1`, [tokenHash]);
  return rows[0] ? linkOf(rows[0]) : null;
}

export async function listOpenLinks(db: Db, limit = 200): Promise<StoredOpenLink[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${LINK_COLUMNS} FROM open_proposal_links ORDER BY created_at DESC, id LIMIT ?`, [Math.max(1, Math.trunc(limit))]);
  return rows.map(linkOf);
}

/** Switch a link off. True when it was on. */
export async function revokeOpenLink(db: Db, id: string, now: Date): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>("UPDATE open_proposal_links SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL", [now, id]);
  return Number(result.affectedRows ?? 0) === 1;
}

/**
 * The proposals decided before `before` that still hold a voice note (shared/voiceNotes.ts). A voice
 * note goes 90 days after the decision whatever the decision was, even where the written application
 * is kept because its applicant joined.
 */
export async function voiceDecidedBefore(db: Db, before: Date): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id FROM open_role_proposals WHERE decided_at < ? AND JSON_EXTRACT(body_json, '$.voice') IS NOT NULL ORDER BY decided_at, id",
    [before],
  );
  return rows.map((r) => String(r.id));
}

/** Take the voice note's record off these proposals. Call after their recordings are removed from disk. How many. */
export async function clearVoiceOf(db: Db, ids: readonly string[]): Promise<number> {
  if (!ids.length) return 0;
  const [result] = await db.query<ResultSetHeader>("UPDATE open_role_proposals SET body_json = JSON_REMOVE(body_json, '$.voice') WHERE id IN (?) AND JSON_EXTRACT(body_json, '$.voice') IS NOT NULL", [ids]);
  return Number(result.affectedRows ?? 0);
}

/**
 * Keep an AI transcript of one kept recording or clip with its proposal (the
 * lead, 17 Nov 2026; shared/voiceNotes.ts `written`). Under the row lock, and
 * only while the proposal still holds that recording, so a tidy that took the
 * voice meanwhile wins. True when written.
 */
export async function setVoiceWritten(pool: Pool, id: string, noteId: string, words: WrittenWords): Promise<boolean> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const p = await readOpenProposal(conn, id, true);
    const voice = p?.body.voice;
    if (!voice || ![...voice.notes, ...(voice.clips ?? [])].some((n) => n.id === noteId)) {
      await conn.rollback();
      return false;
    }
    const written = { ...(voice.written ?? {}), [noteId]: words };
    const [result] = await conn.query<ResultSetHeader>(
      // JSON_EXTRACT(?, '$') makes the map a JSON value on MySQL and MariaDB alike (MariaDB has no CAST AS JSON).
      "UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.voice.written', JSON_EXTRACT(?, '$')) WHERE id = ? AND JSON_EXTRACT(body_json, '$.voice') IS NOT NULL",
      [JSON.stringify(written), id],
    );
    await conn.commit();
    return Number(result.affectedRows ?? 0) === 1;
  } catch (e) {
    await conn.rollback().catch(() => undefined);
    throw e;
  } finally {
    conn.release();
  }
}

/**
 * Keep an English version beside one recording's written words (shared/voiceNotes.ts `english`), only while those are
 * still the words written down at `writtenAt`: "gone" when the proposal, its voice or the recording is not there,
 * "moved" when the words were written down again or taken away meanwhile.
 */
export async function setVoiceEnglish(pool: Pool, id: string, noteId: string, writtenAt: string, english: EnglishWords): Promise<"kept" | "gone" | "moved"> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const p = await readOpenProposal(conn, id, true);
    const voice = p?.body.voice;
    if (!voice || ![...voice.notes, ...(voice.clips ?? [])].some((n) => n.id === noteId)) {
      await conn.rollback();
      return "gone";
    }
    const now = voice.written?.[noteId];
    if (!now || now.at !== writtenAt) {
      await conn.rollback();
      return "moved";
    }
    const written = { ...(voice.written ?? {}), [noteId]: { ...now, english } };
    const [result] = await conn.query<ResultSetHeader>(
      "UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.voice.written', JSON_EXTRACT(?, '$')) WHERE id = ? AND JSON_EXTRACT(body_json, '$.voice') IS NOT NULL",
      [JSON.stringify(written), id],
    );
    await conn.commit();
    return Number(result.affectedRows ?? 0) === 1 ? "kept" : "gone";
  } catch (e) {
    await conn.rollback().catch(() => undefined);
    throw e;
  } finally {
    conn.release();
  }
}

/** Which of these proposals still keep their links and files: rows that exist and are not anonymised (Rye, 10 Nov 2026). */
export async function proposalsKeepingFiles(db: Db, ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const [rows] = await db.query<RowDataPacket[]>("SELECT id FROM open_role_proposals WHERE id IN (?) AND anonymised_at IS NULL", [ids]);
  return new Set(rows.map((r) => String(r.id)));
}

/**
 * Write a proposal's counter-offer (shared/counterOffer.ts), whole. Guarded on `confirmed`, so a
 * decided proposal's terms never change under its decision. The caller holds the row lock
 * (`readOpenProposal(conn, id, true)`) and has checked the revision it read. True when written.
 */
export async function setCounterOffer(db: Db, id: string, counterOffer: unknown): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    // JSON_EXTRACT(?, '$') makes the offer a JSON value on MySQL and MariaDB alike (MariaDB has no CAST AS JSON).
    "UPDATE open_role_proposals SET body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.counterOffer', JSON_EXTRACT(?, '$')) WHERE id = ? AND status = 'confirmed'",
    [JSON.stringify(counterOffer), id],
  );
  return Number(result.affectedRows ?? 0) === 1;
}

/** The record of the applicant's edits (shared/proposalEdits.ts), as stored. Never read by an AI. */
export async function proposalEditsOf(db: Db, id: string): Promise<unknown> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT JSON_EXTRACT(body_json, '$.edits') AS v FROM open_role_proposals WHERE id = ?", [id]);
  return rows.length ? json(rows[0].v) : null;
}

/**
 * THE APPLICANT EDITS THEIR APPLICATION (shared/proposalEdits.ts): each changed answer set or removed in place, so
 * everything the village keeps on the application (its term, the letter, the counter-offer, the decision's words)
 * stays exactly as it was. The record of edits is written with them, and the why and aim versions when those changed.
 * Guarded on `confirmed`, so a decided application never changes under its decision. The caller holds the row lock
 * and has checked the stage and the freeze.
 */
export async function editOpenProposal(
  db: Db,
  id: string,
  p: { set: Record<string, unknown>; remove: readonly string[]; edits: unknown[]; versions: unknown[] | null; name?: string },
): Promise<boolean> {
  const SAFE = /^[A-Za-z]+$/;
  const setKeys = Object.keys(p.set).filter((k) => SAFE.test(k));
  const removeKeys = p.remove.filter((k) => SAFE.test(k) && !setKeys.includes(k));
  let expr = "COALESCE(body_json, JSON_OBJECT())";
  if (removeKeys.length) expr = `JSON_REMOVE(${expr}, ${removeKeys.map((k) => `'$.${k}'`).join(", ")})`;
  const pairs = [...setKeys.map((k) => `'$.${k}', JSON_EXTRACT(?, '$')`), "'$.edits', JSON_EXTRACT(?, '$')", ...(p.versions ? ["'$.proposalVersions', JSON_EXTRACT(?, '$')"] : [])];
  const values = [...setKeys.map((k) => JSON.stringify(p.set[k])), JSON.stringify(p.edits), ...(p.versions ? [JSON.stringify(p.versions)] : [])];
  // JSON_EXTRACT(?, '$') makes each a JSON value on MySQL and MariaDB alike (MariaDB has no CAST AS JSON).
  const named = typeof p.name === "string" && p.name.trim() ? ", name = ?" : "";
  const [result] = await db.query<ResultSetHeader>(`UPDATE open_role_proposals SET body_json = JSON_SET(${expr}, ${pairs.join(", ")})${named} WHERE id = ? AND status = 'confirmed'`, [...values, ...(named ? [p.name as string] : []), id]);
  return Number(result.affectedRows ?? 0) === 1;
}

/**
 * THE APPLICANT REFINES THEIR PROPOSAL (shared/proposalRefine.ts): the earlier versions kept beside the body, oldest
 * first. Never read by an AI.
 */
export async function proposalVersionsOf(db: Db, id: string): Promise<unknown> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT JSON_EXTRACT(body_json, '$.proposalVersions') AS v FROM open_role_proposals WHERE id = ?", [id]);
  return rows.length ? json(rows[0].v) : null;
}

/**
 * Write the refined why and aim, and the versions with the one they replace appended. Guarded on `confirmed`, so a
 * decided proposal never changes under its decision. The caller holds the row lock and has checked the stage.
 */
export async function refineOpenProposal(db: Db, id: string, why: string, aim: string, versions: unknown[]): Promise<boolean> {
  const [result] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.why', ?, '$.aim', ?, '$.proposalVersions', JSON_EXTRACT(?, '$')) WHERE id = ? AND status = 'confirmed'",
    [why, aim, JSON.stringify(versions), id],
  );
  return Number(result.affectedRows ?? 0) === 1;
}

/*
 * THE APPLICANT ADDS THEIR LINKS OR PHOTO LATER, OR DECLINES (the lead, 8 Dec 2026; shared/applicantPhoto.ts). Each is
 * one JSON_SET on a proposal that is still live and not anonymised: confirmed, or adopted and in its first week. A
 * proposal that no longer qualifies changes nothing and the caller is told so.
 */
const FACES_LIVE = "WHERE id = ? AND status IN ('confirmed', 'adopted') AND anonymised_at IS NULL";

/** Keep the social links the applicant gave. True when the proposal took them. */
export async function setOpenProposalSocials(db: Db, id: string, socials: readonly string[]): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(`UPDATE open_role_proposals SET body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.socials', JSON_EXTRACT(?, '$')) ${FACES_LIVE}`, [JSON.stringify(socials), id]);
  return r.affectedRows > 0;
}

/** Keep the photo the applicant sent (its bytes are already in the proposal's folder). True when the proposal took it. */
export async function setOpenProposalPhoto(pool: Pool, id: string, photo: { id: string; kind: string; size: number; sha256: string }): Promise<{ before: { id: string; kind: string } | null } | null> {
  // One transaction on the row (Technical Operations' privacy review of #2414): the photo it replaces is read under the
  // row's lock, so two uploads at the same moment queue, and each learns exactly which photo it took the place of.
  // The caller deletes that one, so no file is left behind that nothing records.
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket[]>(`SELECT JSON_EXTRACT(body_json, '$.photo') AS photo FROM open_role_proposals ${FACES_LIVE} FOR UPDATE`, [id]);
    if (!rows.length) {
      await conn.rollback();
      return null;
    }
    const raw = rows[0].photo;
    const was = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
    const before = was && typeof was === "object" && typeof (was as { id?: unknown }).id === "string" && typeof (was as { kind?: unknown }).kind === "string"
      ? { id: (was as { id: string }).id, kind: (was as { kind: string }).kind }
      : null;
    await conn.query(`UPDATE open_role_proposals SET body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.photo', JSON_EXTRACT(?, '$')) ${FACES_LIVE}`, [JSON.stringify(photo), id]);
    await conn.commit();
    return { before };
  } catch (e) {
    await conn.rollback().catch(() => undefined);
    throw e;
  } finally {
    conn.release();
  }
}

/** Record that the applicant declined one ask, so the page stops asking. True when the proposal took it. */
export async function declineOpenProposalFace(db: Db, id: string, which: "socials" | "photo", at: Date): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    `UPDATE open_role_proposals SET body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.facesDeclined', JSON_MERGE_PATCH(COALESCE(JSON_EXTRACT(body_json, '$.facesDeclined'), JSON_OBJECT()), JSON_OBJECT(?, ?))) ${FACES_LIVE}`,
    [which, at.toISOString(), id],
  );
  return r.affectedRows > 0;
}

/**
 * Keep the neutral AI note for one role of a live, unanonymised proposal (shared/applicantNote.ts). The note goes with
 * the rest when the proposal is anonymised (`$.aiNotes` in ANONYMISE_REMOVES). True when the proposal took it.
 */
export async function setOpenProposalAiNote(db: Db, id: string, roleId: string, kept: { note: unknown; version: string; at: string }): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET body_json = JSON_SET(COALESCE(body_json, JSON_OBJECT()), '$.aiNotes', JSON_MERGE_PATCH(COALESCE(JSON_EXTRACT(body_json, '$.aiNotes'), JSON_OBJECT()), JSON_OBJECT(?, JSON_EXTRACT(?, '$')))) " +
      "WHERE id = ? AND status IN ('confirmed', 'adopted') AND anonymised_at IS NULL",
    [roleId, JSON.stringify(kept), id],
  );
  return r.affectedRows > 0;
}
