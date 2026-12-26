/**
 * WHAT PEOPLE GAVE BEFORE THE GAME BEGAN, and the one way it ever moves.
 *
 * Founders keep a list (server/routes/launchContributions.ts). Nothing on that list issues anything.
 * The transaction that opens a launch vote stamps every line with the ballot, and after a vote has
 * CARRIED, `sendLaunchContributions` turns the stamped lines into owed postings and settles them
 * (server/repos/questOwedPostings.ts: one transaction each, the occurrence key is the primary key,
 * so running it again or finishing a half run sends nothing twice). The launch closer calls it, and
 * a job calls it again every five minutes. No route and no import calls it.
 *
 * WHEN THE LIST IS SHUT. While a launch vote is open, and from the moment one has passed and not
 * been held. A vote that missed, was withdrawn or was held leaves the list open again. Every write
 * asks that AFTER it holds the gate, on the gate's own connection, and the send takes only a line
 * whose revision is the one the vote stamped.
 *
 * A FOUNDER'S OWN LINE IS ALLOWED (the lead, 27 Nov 2026), on every roll. The launch document names
 * each person with what they receive and marks who is a founding member, so each voter knows.
 *
 * The transaction that opens the ballot also keeps who each of those lines is for (`keepWhoIsListed`),
 * because the rows here cannot say it later: somebody who leaves takes theirs along, and the next vote
 * stamps the rest for itself, while the document of a vote that missed stays to be read.
 */
import crypto from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import { LAUNCH_SUBJECT_REF, VILLAGE_LAUNCH } from "../../shared/ballotSubjects";
import {
  IMPORT_MAX_ROWS,
  LAUNCH_CONTRIBUTION_CASH_SOURCE,
  LAUNCH_CONTRIBUTION_SOURCE,
  readAmount,
  REASON_MAX,
  type ContributionLine,
  type FounderList,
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
  heldByAccount,
  insertContribution,
  lockGate,
  readNone,
  removeContributionRow,
  stampContributions,
  updateContribution,
  waitingByMember,
  writeNone,
  type ContributionRow,
} from "../repos/launchContributions";
import { landingRowOf } from "../repos/ballotLandings";
import { owedPostingsFor, recordOwed, refuseOwed, settleOwedPosting, type OwedPostingRow } from "../repos/questOwedPostings";
import { ownsItsAddress } from "./applicantAccount";
import { DEPARTED_OPENS_A_SENTENCE } from "./ballotErasure";
import { openBallotFor, ballotsFor } from "./ballots";
import { EARNED_EQUITY, fromLedgerUnits, HEARTS, toLedgerUnits, type OwedPosting } from "./economy";
import { recordEvent } from "./events";
import { leftTheVillage, withoutFormerMembers } from "./formerMember";
import { readGameStart } from "./gameStart";
import { DEPARTED_RECIPIENT, departedRecipient } from "./departed";
import { mintRecipientRefusal } from "./gratitude";
import { launchedByBallotIdOf } from "./launch";
import { inOrderOfName, keepWhoIsListed, votesThatList, type ListedPerson } from "./launchProposal";
import { launchHeldOf } from "./launchSeasonFrozen";
import { refusalWords } from "./refuse";
import { allTokens, memberAccount, tokenDef } from "./ledger";

export { readAmount };

const FAUCET = "sys:mint";
export const launchClaimId = (ballotId: string): string => `launch_contribution:${ballotId}`;

/**
 * A refusal only the founders' list itself can answer with. Its words are not in the client's shared catalog: the
 * page that shows them carries them, keyed by the same codes (client/src/components/road/ContributionsPanel.tsx).
 */
const plain = (code: string, error: string) => ({ code, error });

export interface Refusal {
  status: number;
  code?: string;
  error: string;
  /** Which part of a line or a sheet row it is about. */
  cell?: "member" | "token" | "amount" | "given" | "reason" | "kind";
}

const refusal = (status: number, words: { error: string; code?: string }, cell?: Refusal["cell"]): Refusal => ({ status, ...words, ...(cell ? { cell } : {}) });

export const LOCKED = refusal(409, refusalWords("launch.contributionsLocked", "The launch vote carries this list as it stands, so it cannot change while the vote is open. To stop it, vote no: one no holds the launch, and the list opens again when the vote ends. While nobody else has voted, you can call the vote off instead."));
export const CARRIED = refusal(409, plain("launch.contributionsCarried", "The launch vote has carried. A correction now is a mint request, made by a steward or the Treasury role."));
export const CHANGED = refusal(409, plain("launch.contributionsChanged", "Somebody else changed the list. Read it again before you save."));
export const MOVED_AT_OPEN = refusal(409, refusalWords("launch.contributionsMovedAtOpen", "The list of contributions changed while the vote was opening, so no vote opened. Read the list and open the vote again."));
export const STILL_LANDING = refusal(409, refusalWords("launch.contributionsStillLanding", "The launch vote has carried and is still taking effect. Wait a few minutes."));
export const STALLED = refusal(409, refusalWords("launch.contributionsStalled", "The launch vote has carried and is waiting, because applying decisions automatically is turned off. Turn it on in Admin. The stewards then have at least three days to stop it, and after that it takes effect."));

export interface Member {
  id: string;
  name?: unknown;
  handle?: unknown;
  email?: unknown;
  role?: unknown;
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

type Fields = Omit<ContributionRow, "id" | "ballotId" | "revision" | "stampedRevision" | "enteredBy" | "changedBy">;

/** Why a token can never carry a line, or null. Asked when a line is written and again when it is sent. */
export function tokenRefusal(slug: string): Refusal | null {
  const def = tokenDef(slug);
  if (!def) return refusal(404, plain("launch.contributionsUnknownToken", "There is no token by that name."), "token");
  if (slug === HEARTS) return refusal(400, plain("launch.contributionsThanksToken", "Thanks are only ever sent by one person to another, so they cannot be on this list."), "token");
  if (def.isExample) return refusal(400, plain("launch.contributionsExampleToken", "That is an example token."), "token");
  if (def.governance !== "platform") return refusal(400, plain("launch.contributionsNotOurToken", "This village does not issue that token itself."), "token");
  // The same rule as every other pay in it (server/lib/workPay.ts).
  if (slug === EARNED_EQUITY && !String(def.description ?? "").trim()) {
    return refusal(400, plain("launch.contributionsEquityUnwritten", "Say what this token is a share of first: Admin, Tokens, the meaning beside it."), "token");
  }
  return null;
}

/** `efectivo` and `otro` are what the Spanish refusal asks for. */
const kindOf = (v: unknown) => {
  const word = typeof v === "string" ? v.trim().toLowerCase() : v;
  return parseContributionKind(word === "efectivo" ? "cash" : word === "otro" ? "other" : word);
};

const UNREADABLE = () => plain("launch.contributionsUnreadable", "Write the amount with digits and at most two decimals, like 1250 or 1250,50.");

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
  if (await leftTheVillage(deps.getPool(), member)) {
    return no(refusal(409, plain("launch.contributionsMemberLeft", "That person has left the village."), "member"));
  }
  // The cash mark is kept on every token, as the hand mint keeps it: any token may weigh a vote.
  const kind = kindOf(ask.kind);
  if (!kind) return no(refusal(400, plain("launch.contributionsKind", "Say cash or other."), "kind"));
  const total = readAmount(ask.total);
  const given = ask.given === undefined || ask.given === null || ask.given === "" ? 0 : readAmount(ask.given);
  if (total === null) return no(refusal(400, UNREADABLE(), "amount"));
  if (given === null) return no(refusal(400, UNREADABLE(), "given"));
  if (!(total > 0)) return no(refusal(400, plain("launch.contributionsAmount", "Give an amount above zero."), "amount"));
  if (!(given >= 0)) return no(refusal(400, plain("launch.contributionsGiven", "What was already given cannot be below zero."), "given"));
  if (finerThanScale(total, def.decimals)) return no(refusal(400, plain("launch.contributionsTooFine", "That amount is finer than this token goes."), "amount"));
  if (finerThanScale(given, def.decimals)) return no(refusal(400, plain("launch.contributionsTooFine", "That amount is finer than this token goes."), "given"));
  const totalUnits = toLedgerUnits(slug, total);
  const givenUnits = toLedgerUnits(slug, given);
  if (!Number.isSafeInteger(totalUnits)) return no(refusal(400, plain("launch.contributionsTooLarge", "That amount is too large."), "amount"));
  if (givenUnits >= totalUnits) return no(refusal(400, plain("launch.contributionsAllGiven", "All of it has been given already, so there is nothing to send."), "given"));
  const reason = String(ask.reason ?? "").trim();
  if (!reason) return no(refusal(400, plain("launch.contributionsReason", "Say why, in one line."), "reason"));
  if (reason.length > REASON_MAX) return no(refusal(400, plain("launch.contributionsReasonLong", "That reason is too long."), "reason"));
  return { ok: true, fields: { userId: String(member.id), tokenSlug: slug, kind, totalUnits, givenUnits, decimals: def.decimals, reason } };
}

/**
 * Which launch vote carried: the launch on record, or else the ballot named on the day issuance
 * began (the two are written one after the other, server/index.ts). Null until then.
 */
export async function carriedBallot(db: Pool | PoolConnection): Promise<string | null> {
  return (await launchedByBallotIdOf(db)) ?? (await readGameStart(db)).ballotId ?? null;
}

/** Why the list cannot change now, or null. Asked on the writing transaction, after the gate is locked. */
export async function whyShut(db: Pool | PoolConnection): Promise<Refusal | null> {
  if (await openBallotFor(db, VILLAGE_LAUNCH, LAUNCH_SUBJECT_REF)) return LOCKED;
  const latest = (await ballotsFor(db, VILLAGE_LAUNCH, LAUNCH_SUBJECT_REF))[0];
  if (latest?.status === "passed" && !(await launchHeldOf(db, latest.id))) return CARRIED;
  return (await carriedBallot(db)) ? CARRIED : null;
}

/** How long a passed launch vote that nothing will take up again is given to take effect. */
const LANDING_MS = 10 * 60 * 1000;

/**
 * Another launch vote that passed, was not held, and may still take effect. One waiting to land
 * ("pending" or "stalled") counts for as long as it waits: the job takes it up again, and lines
 * stamped by a second vote would then belong to the wrong one. Anything else counts for those minutes
 * only: a landing cut off by a stop is never taken up again, and the founders have to be able to ask
 * once more.
 */
async function passedMayStillLand(db: Pool | PoolConnection, except: string | null = null): Promise<Refusal | null> {
  for (const b of await ballotsFor(db, VILLAGE_LAUNCH, LAUNCH_SUBJECT_REF)) {
    if (b.status !== "passed" || b.id === except || (await launchHeldOf(db, b.id))) continue;
    const landing = (await landingRowOf(db as Pool, b.id))?.landingStatus;
    if (landing === "stalled") return STALLED;
    if (landing === "pending") return STILL_LANDING;
    if (b.closedAt && Date.now() - Date.parse(b.closedAt) < LANDING_MS) return STILL_LANDING;
  }
  return null;
}

/** Why a second launch vote cannot be opened yet, or null. */
export async function launchStillLanding(pool: Pool): Promise<Refusal | null> {
  return passedMayStillLand(pool);
}

/** Run one write with the gate held and the list open. `work` returns a refusal to roll back. */
async function write<T>(deps: Deps, work: (conn: PoolConnection) => Promise<T | Refusal>): Promise<T | Refusal> {
  const pool = deps.getPool();
  await ensureGate(pool);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await lockGate(conn);
    // Nothing is read through the pool from here: the answer has to be the one that holds now.
    const out = (await whyShut(conn)) ?? (await work(conn));
    if (isRefusal(out)) await conn.rollback();
    else await conn.commit();
    return out;
  } catch (e: any) {
    await conn.rollback();
    if (e?.code === "ER_DUP_ENTRY") return refusal(409, plain("launch.contributionsAlreadyListed", "That person already has a line in this token. Change that line."), "member");
    throw e;
  } finally {
    conn.release();
  }
}

/** Who changed which line, with no name and no amount. */
const note = (pool: Pool, by: string, verb: "added" | "changed" | "removed", id: string) =>
  void recordEvent(pool, { kind: "audit", text: `contributions:${verb}:${id}`, actorUserId: by, entityType: "launch_contribution", entityRef: id, audience: "admin" });

export const isRefusal = (x: unknown): x is Refusal => typeof x === "object" && x !== null && "status" in x && "error" in x;

const newId = () => `lc-${crypto.randomBytes(6).toString("hex")}`;

export async function addLine(deps: Deps, by: string, ask: LineAsk): Promise<{ id: string } | Refusal> {
  const checked = await checkLine(deps, ask);
  if (!checked.ok) return checked.refusal;
  const out = await write(deps, async (conn) => {
    const id = newId();
    await insertContribution(conn, { id, ...checked.fields, enteredBy: by });
    // A line is an answer: "nobody gave anything" is no longer true.
    await writeNone(conn, null);
    return { id };
  });
  if (!isRefusal(out)) note(deps.getPool(), by, "added", out.id);
  return out;
}

export async function editLine(deps: Deps, by: string, id: string, revision: unknown, ask: LineAsk): Promise<{ id: string } | Refusal> {
  const checked = await checkLine(deps, ask);
  if (!checked.ok) return checked.refusal;
  const out = await write(deps, async (conn) => {
    const line = (await contributionRows(conn, true)).find((r) => r.id === id);
    if (!line || line.revision !== Number(revision)) return CHANGED;
    await updateContribution(conn, { id, ...checked.fields, changedBy: by });
    return { id };
  });
  if (!isRefusal(out)) note(deps.getPool(), by, "changed", out.id);
  return out;
}

export async function removeLine(deps: Deps, by: string, id: string, revision: unknown): Promise<{ id: string } | Refusal> {
  const out = await write(deps, async (conn) => {
    const line = (await contributionRows(conn, true)).find((r) => r.id === id);
    if (!line || line.revision !== Number(revision)) return CHANGED;
    await deleteContribution(conn, id);
    return { id };
  });
  if (!isRefusal(out)) note(deps.getPool(), by, "removed", out.id);
  return out;
}

/** "Nobody gave anything before", or that answer taken back. */
export async function answerNone(deps: Deps, by: string, none: boolean): Promise<{ none: boolean } | Refusal> {
  return write(deps, async (conn) => {
    if (none && (await contributionRows(conn, true)).length > 0) {
      return refusal(409, plain("launch.contributionsListNotEmpty", "The list has lines on it. Take them off first."));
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

/** What one accepted row does, so a founder can read who and how much before saving. Whole tokens. */
export interface SheetRow {
  row: number;
  userId: string;
  name: string;
  handle: string;
  tokenSlug: string;
  tokenName: string;
  kind: "cash" | "other";
  before: number | null;
  after: number;
  send: number;
  /** What this line would have sent before the sheet, or null for a new line. */
  sendBefore: number | null;
  /** The sheet counts less as already given than the line does. */
  givenDown: boolean;
  change: "add" | "change" | "same";
}

export interface SheetResult {
  dryRun: boolean;
  revision: string;
  added: number;
  changed: number;
  unchanged: number;
  rows: SheetRow[];
  refused: SheetRefusal[];
}

/**
 * The member a sheet names, by id, handle, email or full name. A word that fits different people in
 * different places is never guessed: a first name here may be somebody else's handle.
 */
export function memberNamed(everyone: Member[], who: string): Member | "none" | "several" {
  const said = who.trim().toLowerCase();
  // An @ says "this is a handle", so nobody's name or email is looked at.
  const handleOnly = said.startsWith("@");
  const key = said.replace(/^@/, "");
  if (!key) return "none";
  const found = everyone.filter((m) => (handleOnly ? [m.handle] : [m.id, m.handle, m.email, m.name]).some((v) => String(v ?? "").trim().toLowerCase() === key));
  return found.length === 1 ? found[0] : found.length > 1 ? "several" : "none";
}

/**
 * An address names somebody only once it is theirs: confirmed, or an accepted member's (`ownsItsAddress`,
 * ./applicantAccount.ts). An account that only typed another person's address in would take that person's line, and what
 * the launch sends cannot be called back. Asked for the addresses a sheet holds, and for no others.
 */
export async function withAddressesTheyOwn(everyone: Member[], sheet: ReadonlyArray<Record<string, unknown>>, owns: (m: Member) => Promise<boolean>): Promise<Member[]> {
  const words = new Set(sheet.map((cells) => String(cells?.member ?? "").trim().toLowerCase()));
  return Promise.all(
    everyone.map(async (m) => {
      const address = String(m.email ?? "").trim().toLowerCase();
      return address && words.has(address) && !(await owns(m)) ? { ...m, email: "" } : m;
    }),
  );
}

/** A token by its key, or by the name on the screen. */
function tokenNamed(word: unknown): string {
  const key = String(word ?? "").trim();
  if (tokenDef(key)) return key;
  const named = allTokens().filter((t) => t.name.trim().toLowerCase() === key.toLowerCase());
  return named.length === 1 ? named[0].slug : key;
}

const absent = (v: unknown) => v === undefined || v === null || String(v).trim() === "";

/**
 * Read a sheet in. A row for a person, token and kind already listed changes that line; a cell the
 * sheet leaves out keeps what the line holds; nothing is ever removed, and a row that changes
 * nothing writes nothing. A dry run writes nothing; the write needs the revision the dry run
 * answered with. Every row is checked exactly as a typed line is.
 */
export async function importSheet(deps: Deps, by: string, input: { rows?: unknown; dryRun?: unknown; revision?: unknown }): Promise<SheetResult | Refusal> {
  const sheet = Array.isArray(input.rows) ? (input.rows as Array<Record<string, unknown>>) : null;
  if (!sheet || sheet.length === 0) return refusal(400, plain("launch.contributionsSheetEmpty", "The sheet has no rows."));
  if (sheet.length > IMPORT_MAX_ROWS) return refusal(400, plain("launch.contributionsSheetLong", "The sheet has too many rows."));
  const dryRun = input.dryRun !== false;
  const everyone = await withAddressesTheyOwn(await deps.members.all(), sheet, (m) => ownsItsAddress(m, deps.getPool()));
  const listed = await contributionRows(deps.getPool());
  const good: Array<{ row: number; member: Member; fields: Fields }> = [];
  const refused: SheetRefusal[] = [];
  const seen = new Set<string>();
  const linesOf = (member: Member, slug: string) => listed.filter((r) => r.userId === String(member.id) && r.tokenSlug === slug);
  /** Which kinds the sheet itself holds for each person and token. A blank mark counts as what it is read as below: their one line. */
  const inSheet = new Map<string, Set<string>>();
  for (const cells of sheet) {
    const who = memberNamed(everyone, String(cells?.member ?? ""));
    if (typeof who === "string") continue;
    const slug = tokenNamed(cells?.token);
    const key = `${who.id}|${slug}`;
    const theirs = linesOf(who, slug);
    const kind = !absent(cells?.kind) ? kindOf(cells?.kind) : theirs.length === 1 ? theirs[0].kind : null;
    if (kind) inSheet.set(key, (inSheet.get(key) ?? new Set()).add(kind));
  }
  for (let i = 0; i < sheet.length; i++) {
    const row = i + 1;
    const cells = sheet[i] ?? {};
    const say = (cell: string, words: { error: string; code?: string }) => void refused.push({ row, cell, reason: words.code ?? "", message: words.error });
    const member = memberNamed(everyone, String(cells.member ?? ""));
    if (member === "none") { say("member", plain("launch.contributionsNoSuchMember", "No member matches that name.")); continue; }
    if (member === "several") { say("member", plain("launch.contributionsSeveralMembers", "More than one member matches. Use their handle or email.")); continue; }
    const slug = tokenNamed(cells.token);
    const theirs = linesOf(member, slug);
    if (absent(cells.kind) && theirs.length > 1) { say("kind", plain("launch.contributionsWhichKind", "This person has a cash line and another line in this token. Say which: cash or other.")); continue; }
    const kind = absent(cells.kind) ? theirs[0]?.kind : cells.kind;
    const held = theirs.find((r) => r.kind === kindOf(kind));
    // A mark corrected in a sheet would add a second line beside the first, and both would be sent.
    const other = theirs[0];
    const named = absent(cells.kind) ? null : kindOf(cells.kind);
    if (named && other && !held && !inSheet.get(`${member.id}|${slug}`)?.has(other.kind)) {
      const mark = other.kind === "cash" ? "marked cash" : "not cash";
      say("kind", plain("launch.contributionsMarkDiffers", `${String(member.name ?? "This person")} already has a line of ${fromLedgerUnits(slug, other.totalUnits)} in this token, ${mark}. To change its mark, change the line on the page, or put both rows in the sheet.`));
      continue;
    }
    const checked = await checkLine(deps, {
      userId: member.id,
      tokenSlug: slug,
      kind,
      total: cells.amount,
      given: absent(cells.given) && held ? fromLedgerUnits(slug, held.givenUnits) : cells.given,
      reason: absent(cells.reason) && held ? held.reason : cells.reason,
    });
    if (!checked.ok) { say(checked.refusal.cell ?? "row", checked.refusal); continue; }
    const key = `${checked.fields.userId}|${checked.fields.tokenSlug}|${checked.fields.kind}`;
    if (seen.has(key)) { say("member", plain("launch.contributionsTwiceInSheet", "This person and token appear twice in the sheet.")); continue; }
    seen.add(key);
    good.push({ row, member, fields: checked.fields });
  }
  const written: Array<{ id: string; verb: "added" | "changed" }> = [];
  const apply = async (conn: PoolConnection | Pool, commit: boolean): Promise<SheetResult | Refusal> => {
    const now = await contributionRows(conn, commit);
    const revision = listRevision(now);
    if (commit && String(input.revision ?? "") !== revision) return CHANGED;
    const rows: SheetRow[] = [];
    written.length = 0;
    for (const g of good) {
      const f = g.fields;
      const at = now.find((r) => r.userId === f.userId && r.tokenSlug === f.tokenSlug && r.kind === f.kind);
      const same = !!at && at.totalUnits === f.totalUnits && at.givenUnits === f.givenUnits && at.reason === f.reason;
      const change = !at ? "add" : same ? "same" : "change";
      rows.push({
        row: g.row,
        userId: f.userId,
        name: String(g.member.name ?? ""),
        handle: String(g.member.handle ?? ""),
        tokenSlug: f.tokenSlug,
        tokenName: tokenName(f.tokenSlug),
        kind: f.kind,
        before: at ? fromLedgerUnits(f.tokenSlug, at.totalUnits) : null,
        after: fromLedgerUnits(f.tokenSlug, f.totalUnits),
        send: fromLedgerUnits(f.tokenSlug, f.totalUnits - f.givenUnits),
        sendBefore: at ? fromLedgerUnits(f.tokenSlug, at.totalUnits - at.givenUnits) : null,
        givenDown: !!at && f.givenUnits < at.givenUnits,
        change,
      });
      if (!commit || change === "same") continue;
      const id = at?.id ?? newId();
      if (at) await updateContribution(conn as PoolConnection, { id, ...f, changedBy: by });
      else await insertContribution(conn as PoolConnection, { id, ...f, enteredBy: by });
      written.push({ id, verb: at ? "changed" : "added" });
    }
    // Where less than before counts as already given, more will be sent than a founder noted: said first.
    rows.sort((a, b) => Number(b.givenDown) - Number(a.givenDown) || a.row - b.row);
    if (commit && rows.some((r) => r.change !== "same")) await writeNone(conn as PoolConnection, null);
    const count = (c: SheetRow["change"]) => rows.filter((r) => r.change === c).length;
    return { dryRun: !commit, revision, added: count("add"), changed: count("change"), unchanged: count("same"), rows, refused };
  };
  if (dryRun) return (await whyShut(deps.getPool())) ?? apply(deps.getPool(), false);
  const out = await write(deps, (conn) => apply(conn, true));
  if (!isRefusal(out)) for (const w of written) note(deps.getPool(), by, w.verb, w.id);
  return out;
}

const tokenName = (slug: string): string => tokenDef(slug)?.name ?? slug;

const HAD_LEFT = "This person has left the village.";

/** Why a line waits or was refused, as the word the page has a sentence for. The ledger's own text is for the log. */
function whyOf(owed: OwedPostingRow | undefined): ContributionLine["why"] {
  if (owed?.state === "owed" && owed.refusalReason === "equity_meaning") return "equity";
  if (owed?.state !== "refused") return null;
  return owed.lastError === HAD_LEFT || owed.lastError === DEPARTED_RECIPIENT ? "left" : "token";
}

/** The whole list, for a founder, with everything the page needs to fill it and to read where each line stands. */
export async function founderView(deps: Deps, viewerId = ""): Promise<FounderList> {
  const pool = deps.getPool();
  const [rows, everyone, shut, waiting, carried, running, votes, held, listing] = await Promise.all([
    contributionRows(pool),
    deps.members.all(),
    whyShut(pool),
    waitingByMember(pool),
    carriedBallot(pool),
    openBallotFor(pool, VILLAGE_LAUNCH, LAUNCH_SUBJECT_REF),
    ballotsFor(pool, VILLAGE_LAUNCH, LAUNCH_SUBJECT_REF),
    heldByAccount(pool),
    votesThatList(pool),
  ]);
  const holding = (userId: string, slug: string) => fromLedgerUnits(slug, held.get(`${memberAccount(userId)}|${slug}`) ?? 0);
  const posted = carried ? await owedPostingsFor(pool, launchClaimId(carried)) : [];
  const byId = new Map(everyone.map((m) => [String(m.id), m]));
  const name = (id: string | null) => String(byId.get(id ?? "")?.name ?? "");
  const lines: ContributionLine[] = [];
  for (const r of rows) {
    const owed = carried ? posted.find((p) => p.idempotencyKey === `${launchClaimId(carried)}:${r.id}`) : undefined;
    const key = `${r.userId}|${r.tokenSlug}`;
    lines.push({
      id: r.id,
      userId: r.userId,
      name: name(r.userId),
      handle: String(byId.get(r.userId)?.handle ?? ""),
      tokenSlug: r.tokenSlug,
      tokenName: tokenName(r.tokenSlug),
      kind: r.kind,
      total: fromLedgerUnits(r.tokenSlug, r.totalUnits),
      given: fromLedgerUnits(r.tokenSlug, r.givenUnits),
      amount: fromLedgerUnits(r.tokenSlug, r.totalUnits - r.givenUnits),
      held: holding(r.userId, r.tokenSlug),
      reason: r.reason,
      enteredBy: name(r.enteredBy),
      changedBy: name(r.changedBy),
      revision: r.revision,
      state: !carried ? "before" : owed?.state === "posted" ? "sent" : owed?.state === "refused" ? "held" : "sending",
      why: whyOf(owed),
      waitingMoon: fromLedgerUnits(r.tokenSlug, waiting.moon.get(key) ?? 0),
      waitingMint: waiting.mint.get(key) ?? 0,
      mine: r.userId === viewerId,
      founder: byId.get(r.userId)?.role === "founder",
      mintCanHelp: false,
    });
  }
  // By name, as a founder looks for somebody: the ids are random, so a new line would land anywhere. Once the vote has
  // carried, what has not been sent comes before what has.
  const done = (l: ContributionLine) => Number(l.state === "sent");
  lines.sort((a, b) => done(a) - done(b) || a.name.localeCompare(b.name) || a.tokenName.localeCompare(b.tokenName) || a.kind.localeCompare(b.kind));
  const present = await withoutFormerMembers(pool, everyone.filter((m) => !mintRecipientRefusal(m)));
  const here = new Set(present.map((m) => String(m.id)));
  for (const line of lines) line.mintCanHelp = line.state === "held" && here.has(line.userId) && !tokenRefusal(line.tokenSlug);
  const tokens = allTokens()
    .filter((t) => !tokenRefusal(t.slug))
    .map((t) => ({ slug: t.slug, name: t.name, decimals: t.decimals }));
  const holds = (id: string) => Object.fromEntries(tokens.map((t) => [t.slug, holding(id, t.slug)]).filter(([, n]) => n !== 0));
  return {
    lines,
    revision: listRevision(rows),
    summary: await summaryOf(pool, rows),
    shut:
      shut === null
        ? null
        : running
          ? { code: "open", ballotId: running.id }
          : carried
            ? { code: "carried", ballotId: carried }
            : { code: "landing", ballotId: votes[0]?.id ?? null },
    namedIn: listing.map((v) => v.ballotId),
    people: present.map((m) => ({ id: String(m.id), name: String(m.name ?? ""), handle: String(m.handle ?? ""), holds: holds(String(m.id)) })).sort((a, b) => a.name.localeCompare(b.name)),
    tokens,
  };
}

/** What these rows send of each token, in whole tokens, in one order everywhere: the totals and each person's line read it. */
function sentByToken(rows: ContributionRow[]): Array<{ tokenSlug: string; tokenName: string; amount: number; people: number }> {
  const byToken = new Map<string, ContributionRow[]>();
  for (const r of rows) byToken.set(r.tokenSlug, [...(byToken.get(r.tokenSlug) ?? []), r]);
  return Array.from(byToken)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([slug, of]) => ({
      tokenSlug: slug,
      tokenName: tokenName(slug),
      amount: fromLedgerUnits(slug, of.reduce((n, r) => n + r.totalUnits - r.givenUnits, 0)),
      people: new Set(of.map((r) => r.userId)).size,
    }));
}

/** Totals and head counts for each token. Never a name. */
export async function summaryOf(pool: Pool, rows: ContributionRow[]): Promise<ContributionSummary> {
  return {
    totals: sentByToken(rows),
    people: new Set(rows.map((r) => r.userId)).size,
    none: rows.length === 0 && (await readNone(pool)) !== null,
  };
}

/** Each person these rows are for, as the launch document names them. An account already erased has neither name nor handle left to show. */
function eachPerson(rows: ContributionRow[], everyone: Member[]): ListedPerson[] {
  const byId = new Map(everyone.map((m) => [String(m.id), m]));
  const theirs = new Map<string, ContributionRow[]>();
  for (const r of rows) theirs.set(r.userId, [...(theirs.get(r.userId) ?? []), r]);
  return inOrderOfName(
    Array.from(theirs, ([userId, lines]) => {
      const member = byId.get(userId);
      const gone = !member || departedRecipient(member);
      return { userId, name: gone ? DEPARTED_OPENS_A_SENTENCE : member.name, handle: gone ? "" : member.handle, founder: !gone && member.role === "founder", amounts: sentByToken(lines) };
    }),
  );
}

/** One member's own lines, and nothing that shows another exists. */
export async function ownLines(deps: Deps, userId: string): Promise<OwnContributionLine[]> {
  const pool = deps.getPool();
  const rows = await contributionRowsOfMember(pool, userId);
  if (rows.length === 0) return [];
  const carried = await carriedBallot(pool);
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
      state: !carried ? "before" : owed?.state === "posted" ? "sent" : owed?.state === "refused" ? "held" : "sending",
    });
  }
  return out;
}

/* ── The vote ─────────────────────────────────────────────────────────── */

/** Everything a vote would carry, so a change between the document and the stamp is caught. */
export const fingerprint = (rows: ContributionRow[]): string =>
  JSON.stringify(rows.map((r) => [r.id, r.userId, r.tokenSlug, r.kind, r.totalUnits, r.givenUnits, r.reason]));

export class ContributionsMoved extends Error {
  constructor(readonly refused: Refusal = MOVED_AT_OPEN) {
    super("the launch vote cannot open over this list");
  }
}

/** The list as one vote takes it: the nameless summary, who receives what beside it, and what tells whether it has moved since. */
export interface ListForVote {
  summary: ContributionSummary;
  each: ListedPerson[];
  fingerprint: string;
}

/** Read once, before the launch document is written: its totals, its people and what the vote stamps are this one read. */
export async function contributionsForVote(deps: Deps): Promise<ListForVote> {
  const pool = deps.getPool();
  await ensureGate(pool);
  const rows = await contributionRows(pool);
  return { summary: await summaryOf(pool, rows), each: eachPerson(rows, await deps.members.all()), fingerprint: fingerprint(rows) };
}

/** Inside the transaction that opens the ballot: stamp exactly what the document says and keep who its lines are for, or open nothing. */
export async function stampForVote(conn: PoolConnection, ballotId: string, list: Pick<ListForVote, "each" | "fingerprint">): Promise<void> {
  await lockGate(conn);
  // A second vote stamped over one that carried would take its lines from it, and nobody would be sent anything.
  const earlier = (await passedMayStillLand(conn, ballotId)) ?? ((await carriedBallot(conn)) ? STILL_LANDING : null);
  if (earlier) throw new ContributionsMoved(earlier);
  if (fingerprint(await contributionRows(conn, true)) !== list.fingerprint) throw new ContributionsMoved();
  await stampContributions(conn, ballotId);
  await keepWhoIsListed(conn, ballotId, list.each);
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
  /** Seconds since the epoch, or null while it waits. */
  settledAt: number | null;
}

export interface Sent {
  /** Every stamped line with where it now stands. */
  lines: SentLine[];
  /** What this run settled. */
  posted: number;
  refused: number;
  /** Lines still owed after this run: not sent, and tried again. */
  waiting: number;
  /** The vote that carried, once there is one and it took a line. */
  ballotId?: string;
  /** Lines on the list that the vote that carried did not stamp, so it never sends them. Only when there are any. */
  unstamped?: number;
}

/** A line settled longer ago than this is never spoken of again: the notice sweep may forget what was said. */
export const RECENT_SECONDS = 24 * 60 * 60;

/**
 * Send what the carried launch vote carries. Does nothing until a launch vote has carried. Each
 * line is its own transaction with its own catch, so one that fails holds up no other.
 */
export async function sendLaunchContributions(deps: Deps): Promise<Sent> {
  const nothing: Sent = { lines: [], posted: 0, refused: 0, waiting: 0 };
  const pool = deps.getPool();
  const ballotId = await carriedBallot(pool);
  if (!ballotId) return nothing;
  // A line changed since the vote stamped it is not what was voted on, and is not sent. The list is
  // shut from the moment a vote opens, so a line this vote did not stamp is a fault somebody must hear.
  const rows = (await contributionRowsOfBallot(pool, ballotId)).filter((r) => r.stampedRevision === r.revision);
  const unstamped = (await contributionRows(pool)).length - rows.length;
  const fault = unstamped > 0 ? { unstamped } : {};
  const claim = launchClaimId(ballotId);
  let standing = await owedPostingsFor(pool, claim);
  const waiting = () => standing.some((o) => o.state === "owed");
  const recent = () => standing.some((o) => o.settledAt !== null && Date.now() / 1000 - o.settledAt < RECENT_SECONDS);
  if (standing.length >= rows.length && !waiting() && !recent()) return { ...nothing, ...fault };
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
  standing = await owedPostingsFor(pool, claim);
  const out: Sent = { lines: [], posted: 0, refused: 0, waiting: 0, ...fault };
  for (const o of standing.filter((x) => x.state === "owed")) {
    try {
      const member = await deps.members.byId(o.toUserId);
      if (member && (await leftTheVillage(pool, member))) {
        await refuseOwed(pool, o.idempotencyKey, HAD_LEFT);
        out.refused++;
        continue;
      }
      const res = await settleOwedPosting(pool, o.idempotencyKey);
      if (res.outcome === "posted" || res.outcome === "duplicate") out.posted++;
      else if (res.outcome === "refused") out.refused++;
      else if (res.outcome === "still_owed") console.error(`[launch] ${o.idempotencyKey}: still owed, ${res.message}`);
    } catch (e) {
      console.error(`[launch] ${o.idempotencyKey} could not be settled and will be tried again`, e);
    }
  }
  out.lines = (await owedPostingsFor(pool, claim)).map((o) => ({
    rowId: o.idempotencyKey.slice(claim.length + 1),
    userId: o.toUserId,
    tokenSlug: o.tokenSlug,
    tokenName: tokenName(o.tokenSlug),
    amount: fromLedgerUnits(o.tokenSlug, o.units),
    reason: o.description,
    state: o.state === "posted" ? "posted" : o.state === "refused" ? "refused" : "owed",
    why: o.lastError,
    settledAt: o.settledAt,
  }));
  out.waiting = out.lines.filter((l) => l.state === "owed").length;
  out.ballotId = ballotId;
  return out;
}

/** Somebody whose lines fell away. `lineId` is one of them, so a second leaving is a second notice. No name for an erased person. */
export interface Fallen {
  userId: string;
  name: string;
  lineId: string;
}

/** A line went because its person did: kept by its id alone, with nobody as the actor. It cannot be rebuilt later. */
export const noteFell = (pool: Pool, id: string): Promise<void> =>
  recordEvent(pool, { kind: "audit", text: `contributions:fell:${id}`, actorUserId: null, entityType: "launch_contribution", entityRef: id, audience: "admin" });

/**
 * Before the vote has carried: take off the lines of people who have left or been erased, and answer
 * each such person once.
 */
export async function dropDepartedLines(deps: Deps): Promise<Fallen[]> {
  const pool = deps.getPool();
  if (await carriedBallot(pool)) return [];
  const fell = new Map<string, Fallen>();
  for (const r of await contributionRows(pool)) {
    const member = await deps.members.byId(r.userId);
    const erased = !member || departedRecipient(member);
    if (!erased && !(await leftTheVillage(pool, member))) continue;
    await removeContributionRow(pool, r.id);
    await noteFell(pool, r.id);
    fell.set(r.userId, { userId: r.userId, name: erased ? "" : String(member.name ?? ""), lineId: r.id });
  }
  return Array.from(fell.values());
}
