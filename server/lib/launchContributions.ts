/**
 * WHAT PEOPLE GAVE BEFORE THE GAME BEGAN, and the one way it ever moves.
 *
 * Founders keep a list (server/routes/launchContributions.ts). Nothing on that list issues anything.
 * The transaction that opens a launch vote stamps every line with the ballot, and after a vote has
 * CARRIED, `sendLaunchContributions` turns the stamped lines into owed postings and settles them
 * (server/repos/questOwedPostings.ts: one transaction each, the occurrence key is the primary key,
 * so running it again or finishing a half run sends nothing twice). The launch closer calls it, and
 * an hourly job calls it again. No route and no import calls it.
 *
 * WHEN THE LIST IS SHUT. While a launch vote is open, and from the moment one has passed and not
 * been held. A vote that missed, was withdrawn or was held leaves the list open again.
 */
import crypto from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import { LAUNCH_SUBJECT_REF, VILLAGE_LAUNCH } from "../../shared/ballotSubjects";
import {
  IMPORT_MAX_ROWS,
  LAUNCH_CONTRIBUTION_CASH_SOURCE,
  LAUNCH_CONTRIBUTION_SOURCE,
  REASON_MAX,
  type ContributionLine,
  type ContributionSummary,
  type OwnContributionLine,
} from "../../shared/launchContributions";
import { finerThanScale } from "../../shared/tokenScale";
import { parseContributionKind } from "../../shared/voiceSourceCaps";
import {
  contributionRows,
  contributionRowsOfBallot,
  contributionRowsOfMember,
  deleteContribution,
  ensureGate,
  insertContribution,
  lockGate,
  readNone,
  stampContributions,
  updateContribution,
  writeNone,
  type ContributionRow,
} from "../repos/launchContributions";
import { owedPostingsFor, recordOwed, settleOwedForClaim } from "../repos/questOwedPostings";
import { openBallotFor, ballotsFor } from "./ballots";
import { fromLedgerUnits, HEARTS, toLedgerUnits, type OwedPosting } from "./economy";
import { mintRecipientRefusal } from "./gratitude";
import { launchedByBallotIdOf } from "./launch";
import { launchHeldOf } from "./launchSeasonFrozen";
import { refusalWords } from "./refuse";
import { balanceOf, memberAccount, tokenDef } from "./ledger";

const FAUCET = "sys:mint";
export const launchClaimId = (ballotId: string): string => `launch_contribution:${ballotId}`;

export interface Refusal {
  status: number;
  code?: string;
  error: string;
  /** Which part of a line or a sheet row it is about. */
  cell?: "member" | "token" | "amount" | "given" | "reason" | "kind";
}

const refusal = (status: number, words: { error: string; code?: string }, cell?: Refusal["cell"]): Refusal => ({ status, ...words, ...(cell ? { cell } : {}) });

export const LOCKED = refusal(409, refusalWords("launch.contributionsLocked", "The launch vote carries this list as it stands, so it cannot change. Withdraw the vote to change it, then open the vote again."));
export const CARRIED = refusal(409, refusalWords("launch.contributionsCarried", "The launch vote has carried. A correction is an ordinary mint request now."));
export const CHANGED = refusal(409, refusalWords("launch.contributionsChanged", "Somebody else changed the list. Read it again before you save."));

export interface Member {
  id: string;
  name?: unknown;
  handle?: unknown;
  email?: unknown;
  isExample?: unknown;
  [k: string]: unknown;
}

export interface Deps {
  getPool: () => Pool;
  members: { all: () => Member[] | Promise<Member[]>; byId: (id: string) => Member | null | undefined | Promise<Member | null | undefined> };
}

export interface LineAsk {
  userId?: unknown;
  tokenSlug?: unknown;
  kind?: unknown;
  total?: unknown;
  given?: unknown;
  reason?: unknown;
}

type Fields = Omit<ContributionRow, "id" | "ballotId" | "revision" | "enteredBy">;

/** Why a token can never carry a line, or null. Asked when a line is written and again when it is sent. */
export function tokenRefusal(slug: string): Refusal | null {
  const def = tokenDef(slug);
  if (!def) return refusal(404, refusalWords("launch.contributionsUnknownToken", "There is no token by that name."), "token");
  if (slug === HEARTS) return refusal(400, refusalWords("launch.contributionsThanksToken", "Thanks are only ever sent by one person to another, so they cannot be on this list."), "token");
  if (def.isExample) return refusal(400, refusalWords("launch.contributionsExampleToken", "That is an example token."), "token");
  if (def.governance !== "platform") return refusal(400, refusalWords("launch.contributionsNotOurToken", "This village does not issue that token itself."), "token");
  return null;
}

const number = (v: unknown): number => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.trim().replace(/,/g, "")) : NaN);

/** One line, checked whole. Amounts arrive in whole tokens. */
export async function checkLine(deps: Deps, ask: LineAsk): Promise<{ ok: true; fields: Fields } | { ok: false; refusal: Refusal }> {
  const no = (r: Refusal) => ({ ok: false as const, refusal: r });
  const slug = String(ask.tokenSlug ?? "").trim();
  const badToken = tokenRefusal(slug);
  if (badToken) return no(badToken);
  const def = tokenDef(slug)!;
  const member = await deps.members.byId(String(ask.userId ?? ""));
  if (!member) return no(refusal(404, refusalWords("common.memberNotFound", "Member not found"), "member"));
  const gone = mintRecipientRefusal(member);
  if (gone) return no(refusal(gone.status, gone.body, "member"));
  const parsed = parseContributionKind(ask.kind);
  if (!parsed) return no(refusal(400, refusalWords("launch.contributionsKind", "Say cash or other."), "kind"));
  // Only Voice is ever told apart by where it came from (the cap on cash Voice).
  const kind = def.kind === "voice" ? parsed : "other";
  const total = number(ask.total);
  const given = ask.given === undefined || ask.given === null || ask.given === "" ? 0 : number(ask.given);
  if (!(total > 0)) return no(refusal(400, refusalWords("launch.contributionsAmount", "Give an amount above zero."), "amount"));
  if (!(given >= 0)) return no(refusal(400, refusalWords("launch.contributionsGiven", "What was already given cannot be below zero."), "given"));
  if (finerThanScale(total, def.decimals)) return no(refusal(400, refusalWords("launch.contributionsTooFine", "That amount is finer than this token goes."), "amount"));
  if (finerThanScale(given, def.decimals)) return no(refusal(400, refusalWords("launch.contributionsTooFine", "That amount is finer than this token goes."), "given"));
  const totalUnits = toLedgerUnits(slug, total);
  const givenUnits = toLedgerUnits(slug, given);
  if (!Number.isSafeInteger(totalUnits)) return no(refusal(400, refusalWords("launch.contributionsTooLarge", "That amount is too large."), "amount"));
  if (givenUnits >= totalUnits) return no(refusal(400, refusalWords("launch.contributionsAllGiven", "All of it has been given already, so there is nothing to send."), "given"));
  const reason = String(ask.reason ?? "").trim();
  if (!reason) return no(refusal(400, refusalWords("launch.contributionsReason", "Say why, in one line."), "reason"));
  if (reason.length > REASON_MAX) return no(refusal(400, refusalWords("launch.contributionsReasonLong", "That reason is too long."), "reason"));
  return { ok: true, fields: { userId: String(member.id), tokenSlug: slug, kind, totalUnits, givenUnits, decimals: def.decimals, reason } };
}

/** Why the list cannot change now, read on the writing transaction after the gate is locked. */
async function shut(conn: PoolConnection, carried: Refusal | null): Promise<Refusal | null> {
  if (await openBallotFor(conn, VILLAGE_LAUNCH, LAUNCH_SUBJECT_REF)) return LOCKED;
  return carried;
}

/** A launch vote that passed and was not held. Read before the writing transaction: it only ever turns on. */
export async function carriedLaunch(pool: Pool): Promise<Refusal | null> {
  const latest = (await ballotsFor(pool, VILLAGE_LAUNCH, LAUNCH_SUBJECT_REF))[0];
  if (latest?.status === "passed" && !(await launchHeldOf(pool, latest.id))) return CARRIED;
  return (await launchedByBallotIdOf(pool)) ? CARRIED : null;
}

/** Run one write with the gate held and the list open. `work` returns a refusal to roll back. */
async function write<T>(deps: Deps, work: (conn: PoolConnection) => Promise<T | Refusal>): Promise<T | Refusal> {
  const pool = deps.getPool();
  await ensureGate(pool);
  const carried = await carriedLaunch(pool);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await lockGate(conn);
    const out = (await shut(conn, carried)) ?? (await work(conn));
    if (isRefusal(out)) await conn.rollback();
    else await conn.commit();
    return out;
  } catch (e: any) {
    await conn.rollback();
    if (e?.code === "ER_DUP_ENTRY") return refusal(409, refusalWords("launch.contributionsAlreadyListed", "That person already has a line in this token. Change that line."), "member");
    throw e;
  } finally {
    conn.release();
  }
}

export const isRefusal = (x: unknown): x is Refusal => typeof x === "object" && x !== null && "status" in x && "error" in x;

const newId = () => `lc-${crypto.randomBytes(6).toString("hex")}`;

export async function addLine(deps: Deps, by: string, ask: LineAsk): Promise<{ id: string } | Refusal> {
  const checked = await checkLine(deps, ask);
  if (!checked.ok) return checked.refusal;
  return write(deps, async (conn) => {
    const id = newId();
    await insertContribution(conn, { id, ...checked.fields, enteredBy: by });
    // A line is an answer: "nobody gave anything" is no longer true.
    await writeNone(conn, null);
    return { id };
  });
}

export async function editLine(deps: Deps, by: string, id: string, revision: unknown, ask: LineAsk): Promise<{ id: string } | Refusal> {
  const checked = await checkLine(deps, ask);
  if (!checked.ok) return checked.refusal;
  return write(deps, async (conn) => {
    const line = (await contributionRows(conn, true)).find((r) => r.id === id);
    if (!line || line.revision !== Number(revision)) return CHANGED;
    await updateContribution(conn, { id, ...checked.fields, enteredBy: by });
    return { id };
  });
}

export async function removeLine(deps: Deps, id: string, revision: unknown): Promise<{ id: string } | Refusal> {
  return write(deps, async (conn) => {
    const line = (await contributionRows(conn, true)).find((r) => r.id === id);
    if (!line || line.revision !== Number(revision)) return CHANGED;
    await deleteContribution(conn, id);
    return { id };
  });
}

/** "Nobody gave anything before", or that answer taken back. */
export async function answerNone(deps: Deps, by: string, none: boolean): Promise<{ none: boolean } | Refusal> {
  return write(deps, async (conn) => {
    if (none && (await contributionRows(conn, true)).length > 0) {
      return refusal(409, refusalWords("launch.contributionsListNotEmpty", "The list has lines on it. Take them off first."));
    }
    await writeNone(conn, none ? { by, at: new Date().toISOString() } : null);
    return { none };
  });
}

/** What a sheet was previewed against: any line added, changed or removed moves it. */
export const listRevision = (rows: ContributionRow[]): string =>
  crypto.createHash("sha256").update(rows.map((r) => `${r.id}:${r.revision}`).join("|")).digest("hex").slice(0, 16);

export interface SheetRefusal {
  row: number;
  cell: string;
  reason: string;
  message: string;
}

export interface SheetResult {
  dryRun: boolean;
  revision: string;
  added: number;
  changed: number;
  refused: SheetRefusal[];
}

/** Find the member a sheet names: their id, handle, email or full name, and only when it is one person. */
export function memberNamed(everyone: Member[], who: string): Member | "none" | "several" {
  const key = who.trim().toLowerCase().replace(/^@/, "");
  if (!key) return "none";
  for (const field of ["id", "handle", "email", "name"] as const) {
    const found = everyone.filter((m) => String(m[field] ?? "").trim().toLowerCase() === key);
    if (found.length === 1) return found[0];
    if (found.length > 1) return "several";
  }
  return "none";
}

/**
 * Read a sheet in. A row for a person, token and kind already listed changes that line; nothing is
 * ever removed. A dry run writes nothing; the write needs the revision the dry run answered with.
 * Every row is checked exactly as a typed line is, and a refused row is left out, saying why.
 */
export async function importSheet(deps: Deps, by: string, input: { rows?: unknown; dryRun?: unknown; revision?: unknown }): Promise<SheetResult | Refusal> {
  const rows = Array.isArray(input.rows) ? (input.rows as Array<Record<string, unknown>>) : null;
  if (!rows || rows.length === 0) return refusal(400, refusalWords("launch.contributionsSheetEmpty", "The sheet has no rows."));
  if (rows.length > IMPORT_MAX_ROWS) return refusal(400, refusalWords("launch.contributionsSheetLong", "The sheet has too many rows."));
  const dryRun = input.dryRun !== false;
  const everyone = await deps.members.all();
  const good: Array<{ row: number; fields: Fields }> = [];
  const refused: SheetRefusal[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const row = i + 1;
    const say = (cell: string, words: { error: string; code?: string }) => void refused.push({ row, cell, reason: words.code ?? "", message: words.error });
    const member = memberNamed(everyone, String(rows[i]?.member ?? ""));
    if (member === "none") { say("member", refusalWords("launch.contributionsNoSuchMember", "No member matches that name.")); continue; }
    if (member === "several") { say("member", refusalWords("launch.contributionsSeveralMembers", "More than one member matches. Use their handle or email.")); continue; }
    const checked = await checkLine(deps, { ...rows[i], userId: member.id, tokenSlug: rows[i].token, total: rows[i].amount });
    if (!checked.ok) { say(checked.refusal.cell ?? "row", checked.refusal); continue; }
    const key = `${checked.fields.userId}|${checked.fields.tokenSlug}|${checked.fields.kind}`;
    if (seen.has(key)) { say("member", refusalWords("launch.contributionsTwiceInSheet", "This person and token appear twice in the sheet.")); continue; }
    seen.add(key);
    good.push({ row, fields: checked.fields });
  }
  const apply = async (conn: PoolConnection | Pool, commit: boolean): Promise<SheetResult | Refusal> => {
    const now = await contributionRows(conn, commit);
    const revision = listRevision(now);
    if (commit && String(input.revision ?? "") !== revision) return CHANGED;
    let added = 0;
    let changed = 0;
    for (const g of good) {
      const at = now.find((r) => r.userId === g.fields.userId && r.tokenSlug === g.fields.tokenSlug && r.kind === g.fields.kind);
      if (at) changed++;
      else added++;
      if (!commit) continue;
      if (at) await updateContribution(conn as PoolConnection, { id: at.id, ...g.fields, enteredBy: by });
      else await insertContribution(conn as PoolConnection, { id: newId(), ...g.fields, enteredBy: by });
    }
    if (commit && good.length > 0) await writeNone(conn as PoolConnection, null);
    return { dryRun: !commit, revision, added, changed, refused };
  };
  if (dryRun) return (await carriedLaunch(deps.getPool())) ?? apply(deps.getPool(), false);
  return write(deps, (conn) => apply(conn, true));
}

const tokenName = (slug: string): string => tokenDef(slug)?.name ?? slug;

/** The whole list, for a founder. */
export async function founderView(deps: Deps): Promise<{ lines: ContributionLine[]; revision: string; summary: ContributionSummary; locked: boolean }> {
  const pool = deps.getPool();
  const [rows, everyone, carried, running] = await Promise.all([
    contributionRows(pool),
    deps.members.all(),
    carriedLaunch(pool),
    openBallotFor(pool, VILLAGE_LAUNCH, LAUNCH_SUBJECT_REF),
  ]);
  const names = new Map(everyone.map((m) => [String(m.id), String(m.name ?? m.handle ?? "")]));
  const lines: ContributionLine[] = [];
  for (const r of rows) {
    lines.push({
      id: r.id,
      userId: r.userId,
      name: names.get(r.userId) ?? "",
      tokenSlug: r.tokenSlug,
      tokenName: tokenName(r.tokenSlug),
      kind: r.kind,
      total: fromLedgerUnits(r.tokenSlug, r.totalUnits),
      given: fromLedgerUnits(r.tokenSlug, r.givenUnits),
      amount: fromLedgerUnits(r.tokenSlug, r.totalUnits - r.givenUnits),
      held: fromLedgerUnits(r.tokenSlug, await balanceOf(pool, memberAccount(r.userId), r.tokenSlug)),
      reason: r.reason,
      enteredBy: names.get(r.enteredBy) ?? "",
      revision: r.revision,
    });
  }
  return { lines, revision: listRevision(rows), summary: await summaryOf(pool, rows), locked: Boolean(carried || running) };
}

/** Totals per token and the number of people: all a member ever learns about other people's lines. */
export async function summaryOf(pool: Pool, rows: ContributionRow[]): Promise<ContributionSummary> {
  const units = new Map<string, number>();
  for (const r of rows) units.set(r.tokenSlug, (units.get(r.tokenSlug) ?? 0) + (r.totalUnits - r.givenUnits));
  const totals = [];
  for (const [slug, sum] of Array.from(units).sort(([a], [b]) => a.localeCompare(b))) {
    totals.push({ tokenSlug: slug, tokenName: tokenName(slug), amount: fromLedgerUnits(slug, sum) });
  }
  return { totals, people: new Set(rows.map((r) => r.userId)).size, none: rows.length === 0 && (await readNone(pool)) !== null };
}

/** One member's own lines, and nothing that shows another exists. */
export async function ownLines(deps: Deps, userId: string): Promise<OwnContributionLine[]> {
  const pool = deps.getPool();
  const rows = await contributionRowsOfMember(pool, userId);
  if (rows.length === 0) return [];
  const carried = await launchedByBallotIdOf(pool);
  const posted = carried ? await owedPostingsFor(pool, launchClaimId(carried)) : [];
  const out: OwnContributionLine[] = [];
  for (const r of rows) {
    // After the carry, a line the vote did not take is nobody's promise.
    if (carried && r.ballotId !== carried) continue;
    const owed = posted.find((p) => p.idempotencyKey === `${launchClaimId(carried ?? "")}:${r.id}`);
    out.push({
      tokenSlug: r.tokenSlug,
      tokenName: tokenName(r.tokenSlug),
      amount: fromLedgerUnits(r.tokenSlug, r.totalUnits - r.givenUnits),
      reason: r.reason,
      state: !carried ? "before" : owed?.state === "posted" ? "sent" : "held",
    });
  }
  return out;
}

/* ── The vote ─────────────────────────────────────────────────────────── */

/** Everything a vote would carry, so a change between the document and the stamp is caught. */
export const fingerprint = (rows: ContributionRow[]): string =>
  JSON.stringify(rows.map((r) => [r.id, r.userId, r.tokenSlug, r.kind, r.totalUnits, r.givenUnits, r.reason]));

export class ContributionsMoved extends Error {
  constructor() {
    super("the list of contributions changed while the launch vote was opening");
  }
}

/** Read before the launch document is written. */
export async function contributionsForVote(pool: Pool): Promise<{ summary: ContributionSummary; fingerprint: string; voiceSlugs: string[] }> {
  await ensureGate(pool);
  const rows = await contributionRows(pool);
  return {
    summary: await summaryOf(pool, rows),
    fingerprint: fingerprint(rows),
    voiceSlugs: Array.from(new Set(rows.map((r) => r.tokenSlug).filter((s) => tokenDef(s)?.kind === "voice"))),
  };
}

/** Inside the transaction that opens the ballot: stamp exactly what the document counted, or open nothing. */
export async function stampForVote(conn: PoolConnection, ballotId: string, expected: string): Promise<void> {
  await lockGate(conn);
  if (fingerprint(await contributionRows(conn, true)) !== expected) throw new ContributionsMoved();
  await stampContributions(conn, ballotId);
}

/* ── The send ─────────────────────────────────────────────────────────── */

export interface SentLine {
  rowId: string;
  userId: string;
  tokenSlug: string;
  tokenName: string;
  amount: number;
  reason: string;
  state: "posted" | "refused" | "owed";
  why: string | null;
}

/**
 * Send what the carried launch vote carries. Answers every stamped line with where it now stands,
 * so the caller can tell the people concerned. Does nothing until a launch vote has carried.
 */
export async function sendLaunchContributions(pool: Pool): Promise<SentLine[]> {
  const ballotId = await launchedByBallotIdOf(pool);
  if (!ballotId) return [];
  const rows = await contributionRowsOfBallot(pool, ballotId);
  if (rows.length === 0) return [];
  const claim = launchClaimId(ballotId);
  const owed: OwedPosting[] = rows.map((r) => ({
    toUserId: r.userId,
    tokenSlug: r.tokenSlug,
    units: r.totalUnits - r.givenUnits,
    decimals: r.decimals,
    from: FAUCET,
    source: r.kind === "cash" ? LAUNCH_CONTRIBUTION_CASH_SOURCE : LAUNCH_CONTRIBUTION_SOURCE,
    sourceRef: ballotId,
    description: r.reason,
    idempotencyKey: `${claim}:${r.id}`,
  }));
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await recordOwed(conn, claim, owed);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  await settleOwedForClaim(pool, claim);
  const now = await owedPostingsFor(pool, claim);
  return now.map((o) => ({
    rowId: o.idempotencyKey.slice(claim.length + 1),
    userId: o.toUserId,
    tokenSlug: o.tokenSlug,
    tokenName: tokenName(o.tokenSlug),
    amount: fromLedgerUnits(o.tokenSlug, o.units),
    reason: o.description,
    state: o.state === "posted" ? "posted" : o.state === "refused" ? "refused" : "owed",
    why: o.lastError,
  }));
}
