/**
 * THANKS IN TOKENS FOR THE FIX DESK (docs/FIX_DESK_SPEC.md section 7a, "Thanks in tokens"; shared/fixThanks.ts holds
 * the pure half and the founder's words).
 *
 * Rye, 4 Dec 2026: "1. Only send tokens when confirmed, token sending is in the store with a list of which accounts did
 * what changes and how many total tokens (so I can confirm a total amount for an account or piecemeal)".
 *
 * WHAT IS OWED (`thanksView`, reads only). A person is owed thanks for a report when ALL hold: the report's root is
 * live (`done`); it is confirmed (a reporter of the root or of a repeat answered "fixed", or a founder pressed "Confirm
 * it works"); the person signed the report, is a person (no agent's account, no standing example) and has not left; no
 * thanks row for (that report, that person) exists. The root's own reporter is owed the amount for the root's size
 * (`effectiveSize`), someone who reported the same thing the small amount ("3. Yes all with the small."). A person who
 * sent both the root and a repeat of it, or two repeats, is thanked once per root: for the root when they sent it, else
 * for their earliest repeat.
 *
 * THE SEND (`sendThanks`, the only thing here that moves value) is a person's press, decided by the route. It computes
 * everything from these rows and the dials at that moment and takes nothing about amount, size or token from the
 * request. Each item is claimed first (`claimThanks`, one INSERT the unique key lets one press win), then moved by ONE
 * of two doors, then recorded:
 *
 *   - a minted token: the hand-mint's own decision, `handMint` (server/lib/handMint.ts), with source `fix_thanks` and
 *     key `fix_thanks:<report>:<user>`. Every hand-mint guard applies because it IS the hand-mint: the token's refusals,
 *     the recipient's, the cap per moon with what waits counted, the co-sign line and a grant to oneself (both become a
 *     pending `admin_mint_requests` row the existing approval route signs).
 *   - Gratitude: `giveGameBuilderThanks` below, the ONE function where the named exception to "the village never
 *     mints Gratitude" lives (Rye, 4 Dec 2026: "Let's have the village mint it from a Game Builder account").
 *
 * A thanks can never move twice: the row per (report, person), AND the ledger key every door posts under, which is the
 * same for both doors, so a change of the selector between presses finds the earlier posting and records it.
 */
import type { Pool } from "mysql2/promise";
import {
  amountOwed,
  effectiveSize,
  FIX_THANKS_SOURCE,
  GAME_BUILDER,
  GAME_BUILDER_PUBLIC,
  isFixSize,
  MINT_THANKS_REASON,
  THANKS_DIALS,
  THANKS_GRATITUDE,
  thanksKey,
  thanksSentence,
  type FixSize,
  type SendAnswer,
  type SendOutcomeItem,
  type ThanksAccount,
  type ThanksAmounts,
  type ThanksItem,
  type ThanksRole,
  type ThanksSettings,
  type ThanksTokenChoice,
  type ThanksView,
  type WaitingRoot,
} from "../../shared/fixThanks";
import { titleOfBrief } from "../../shared/fixDeskOrders";
import { lostConcurrencyRace } from "../db/concurrency";
import { allTokens, lockLedgerAccounts, memberAccount, postTransferOn, RECOGNITION_FAUCET, tokenDef } from "./ledger";
import { cycleWindow, economyReady, fromLedgerUnits, HEARTS, toLedgerUnits, villageId } from "./economy";
import { parseCycleId } from "./gratitude-cycles";
import { issuanceRefusal } from "./gameStart";
import { mintCycleStart } from "./mintCap";
import { mintRecipientRefusal } from "./gratitude";
import { cosignOver, handMint, type HandMintDeps } from "./handMint";
import { recordEvent } from "./events";
import { numberVar, stringVar } from "./variables";
import { linkFor } from "./fixDesk";
import { postingByKey } from "../repos/tokenLedger";
import { mintRequestsByIds } from "../repos/adminMintRequests";
import {
  allThanks,
  claimThanks,
  confirmRoot,
  dropDeclinedPending,
  finishThanks,
  gameBuilderIssuedSince,
  gameBuilderNoteExists,
  insertGameBuilderNote,
  liveRoots,
  markPendingSent,
  peopleByIds,
  releaseClaim,
  repeatsOf,
  sendingIsStale,
  setSizeByPerson,
  thanksFor,
  unskipThanks,
  type LiveRootRow,
  type ThanksPerson,
  type ThanksReportRow,
  type ThanksRow,
} from "../repos/fixThanks";
import { refusalWords } from "./refuse";

export interface FixThanksDeps extends HandMintDeps {
  notify(input: { userId: string; type: string; title: string; body?: string | null; link?: string | null; actorUserId?: string | null; dedupeKey: string }): Promise<unknown>;
}

// ── The settings ────────────────────────────────────────────────────────────

export function thanksSettings(): ThanksSettings {
  return {
    small: Math.max(0, Math.floor(numberVar(THANKS_DIALS.small))),
    medium: Math.max(0, Math.floor(numberVar(THANKS_DIALS.medium))),
    large: Math.max(0, Math.floor(numberVar(THANKS_DIALS.large))),
    token: String(stringVar(THANKS_DIALS.token) ?? "").trim(),
    gratitudeMoonCap: Math.max(0, Math.floor(numberVar(THANKS_DIALS.gratitudeMoonCap))),
  };
}

/**
 * Why thanks cannot be paid in this token, or null when they can. Gratitude goes the Game Builder's way. Any other
 * token must be one the hand-mint could mint: registered, in use, issued here (never Hypha), never an example, and
 * never recognition-kind (recognition is Gratitude's, and it reaches a person only as gratitude). The mint's own
 * refusals still run again at the press, inside `handMint`.
 */
export function tokenRefusal(slug: string): string | null {
  const choose = "Choose which token thanks are paid in, in the Store's settings, then send again.";
  if (!slug) return `No token is chosen for thanks yet. ${choose}`;
  if (slug === THANKS_GRATITUDE) return tokenDef(HEARTS) ? null : `This village has no Gratitude token registered. ${choose}`;
  const def = tokenDef(slug);
  if (!def) return `There is no token called "${slug}" in this village. ${choose}`;
  if (def.isExample) return `${def.name} is an example token, and nothing real is ever minted in it. ${choose}`;
  if (def.governance !== "platform") return `${def.name} is issued on Hypha, so the village cannot mint it here. ${choose}`;
  if (def.kind === "recognition") return `${def.name} is a recognition token, and recognition is only ever given as Gratitude. ${choose}`;
  if (!def.active) return `${def.name} is no longer in use. ${choose}`;
  return null;
}

/** The selector's choices: Gratitude first, then every token the hand-mint could mint. */
export function tokenChoices(): ThanksTokenChoice[] {
  const out: ThanksTokenChoice[] = [];
  if (tokenDef(HEARTS)) out.push({ slug: THANKS_GRATITUDE, name: tokenDef(HEARTS)!.name, way: "game_builder" });
  for (const t of allTokens().sort((a, b) => a.name.localeCompare(b.name))) {
    if (t.slug === HEARTS) continue;
    if (!tokenRefusal(t.slug)) out.push({ slug: t.slug, name: t.name, way: "mint" });
  }
  return out;
}

const amountsOf = (s: ThanksSettings): ThanksAmounts => ({ small: s.small, medium: s.medium, large: s.large });

// ── What is owed ────────────────────────────────────────────────────────────

/** One (report, person) the thanks could be about, before any row is read. */
export interface Candidate {
  report: ThanksReportRow;
  root: LiveRootRow;
  role: ThanksRole;
  size: FixSize;
  sizeBy: ReturnType<typeof effectiveSize>["by"];
  title: string | null;
  confirmedAt: string | null;
  confirmedHow: "reporter" | "founder";
}

export interface OwedRead {
  candidates: Candidate[];
  waiting: WaitingRoot[];
  rows: ThanksRow[];
  people: Map<string, ThanksPerson>;
}

/** A person who may be thanked: signed, a person, here, and no standing example. */
function thankable(p: ThanksPerson | undefined): boolean {
  if (!p || p.isAgent || p.isExample) return false;
  return !mintRecipientRefusal({ email: p.email, isExample: p.isExample });
}

/** The judge's title of what was fixed, never the reporter's own words. */
const titleOf = (root: LiveRootRow): string | null => (root.workBrief ? titleOfBrief(root.workBrief) || null : null);

/** Every candidate thanks and every live root still waiting to be confirmed. Plain SELECTs; nothing writes. */
export async function readOwed(pool: Pool): Promise<OwedRead> {
  const roots = await liveRoots(pool);
  const repeats = await repeatsOf(pool, roots.map((r) => r.id));
  const byRoot = new Map<string, ThanksReportRow[]>();
  for (const r of repeats) byRoot.set(r.rootId, [...(byRoot.get(r.rootId) ?? []), r]);
  const people = await peopleByIds(pool, [...roots, ...repeats].map((r) => r.submittedBy ?? ""));
  const candidates: Candidate[] = [];
  const waiting: WaitingRoot[] = [];
  for (const root of roots) {
    const family = [root, ...(byRoot.get(root.id) ?? [])];
    const answeredFixed = family.find((f) => f.verdict === "fixed");
    const confirmedHow = root.confirmedAt ? "founder" : answeredFixed ? "reporter" : null;
    if (!confirmedHow) {
      waiting.push({ rootId: root.id, title: titleOf(root), liveAt: root.liveAt, people: new Set(family.map((f) => f.submittedBy).filter(Boolean)).size });
      continue;
    }
    const { size, by } = effectiveSize(root);
    const seen = new Set<string>();
    for (const report of family) {
      const who = report.submittedBy;
      if (!who || seen.has(who) || !thankable(people.get(who))) continue;
      seen.add(who);
      candidates.push({
        report, root, role: report.id === root.id ? "reported" : "also_reported", size, sizeBy: by, title: titleOf(root),
        // A reporter's "fixed" carries no time of its own; a founder's confirmation does. Read the live time otherwise.
        confirmedAt: root.confirmedAt ?? root.liveAt, confirmedHow,
      });
    }
  }
  candidates.sort((a, b) => String(a.confirmedAt ?? "").localeCompare(String(b.confirmedAt ?? "")) || a.report.id.localeCompare(b.report.id));
  return { candidates, waiting, rows: await allThanks(pool), people };
}

/** The Store's list, one account per person. `token` is the chosen token, for the amounts owed now. */
export function accountsFrom(read: OwedRead, settings: ThanksSettings): ThanksAccount[] {
  const rowOf = new Map(read.rows.map((r) => [`${r.feedbackId}:${r.userId}`, r]));
  const accounts = new Map<string, ThanksAccount>();
  for (const c of read.candidates) {
    const userId = c.report.submittedBy!;
    const row = rowOf.get(`${c.report.id}:${userId}`);
    const owedNow = amountOwed(c.role, c.size, amountsOf(settings));
    const item: ThanksItem = {
      reportId: c.report.id, rootId: c.root.id, title: c.title, role: c.role, size: c.size, sizeBy: c.sizeBy,
      confirmedAt: c.confirmedAt, confirmedHow: c.confirmedHow,
      amount: row ? row.amount : owedNow,
      state: row ? row.status : "owed",
      sentAmount: row ? row.amount : null, sentToken: row ? row.tokenSlug : null, note: row?.note ?? null,
      mintRequestId: row?.mintRequestId ?? null,
    };
    const acct = accounts.get(userId) ?? { userId, name: read.people.get(userId)?.name ?? "", items: [], owed: 0, sent: {} };
    acct.items.push(item);
    if (item.state === "owed") acct.owed += owedNow;
    if (row?.status === "sent") acct.sent[row.tokenSlug] = (acct.sent[row.tokenSlug] ?? 0) + row.amount;
    accounts.set(userId, acct);
  }
  return Array.from(accounts.values()).sort((a, b) => b.owed - a.owed || a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId));
}

/** What the Game Builder may still give this moon, in whole Gratitude. */
export async function gameBuilderLeft(pool: Pool): Promise<number> {
  const cap = thanksSettings().gratitudeMoonCap;
  if (cap <= 0) return 0;
  const used = fromLedgerUnits(HEARTS, await gameBuilderIssuedSince(pool, RECOGNITION_FAUCET, HEARTS, mintCycleStart()));
  return Math.max(0, cap - used);
}

/** Why nothing can be sent now, in plain words, or null. */
export async function sendBlocked(pool: Pool, settings: ThanksSettings): Promise<string | null> {
  const token = tokenRefusal(settings.token);
  if (token) return token;
  const closed = await issuanceRefusal(pool);
  if (closed) return `${closed} Nothing can be sent until then.`;
  if (settings.token === THANKS_GRATITUDE && !(await economyReady(pool)).ready) {
    return "This village's economy is not set up yet, so Gratitude cannot be given. Nothing can be sent until it is.";
  }
  return null;
}

/** The whole view the Store reads. `maySend` and `mayConfirm` are the route's own answers about the reader. */
export async function thanksView(pool: Pool, reader: { id: string | null; maySend: boolean; mayConfirm: boolean }): Promise<ThanksView> {
  const settings = thanksSettings();
  const read = await readOwed(pool);
  const gratitude = settings.token === THANKS_GRATITUDE;
  return {
    settings,
    tokenName: tokenRefusal(settings.token) ? null : gratitude ? tokenDef(HEARTS)?.name ?? null : tokenDef(settings.token)?.name ?? null,
    blocked: await sendBlocked(pool, settings),
    choices: tokenChoices(),
    accounts: accountsFrom(read, settings),
    waiting: read.waiting,
    maySend: reader.maySend,
    mayConfirm: reader.mayConfirm,
    whoMaySend: "Thanks are sent by a person who holds the power to mint tokens (token.mint), the same people who may mint by hand. Nobody sends thanks to themselves.",
    gameBuilderLeft: gratitude ? await gameBuilderLeft(pool) : null,
    me: reader.id,
  };
}

// ── The named exception: the Game Builder gives Gratitude ───────────────────

export type GameBuilderOutcome =
  | { ok: true; already: boolean; balance: number | null }
  | { ok: false; error: string };

/**
 * THE GAME BUILDER'S THANKS IN GRATITUDE: THE ONE PLACE THE VILLAGE GIVES GRATITUDE ITSELF.
 *
 * Gratitude is otherwise only ever sent from one member to another (`GRATITUDE_ONLY_SENT`, shared/workValue.ts), and
 * every other door still refuses it: the hand-mint, a mint request's approval, a circle treasury, the proposal reward.
 * Rye named this exception on 4 Dec 2026: "Let's have the village mint it from a Game Builder account so their things
 * i "Game builder thanks you for your feedback abc, about what they did"". And on why it is worth having: "Yes but
 * gratitude DOES distribute earnings tokens (whether credits, or the Amora token or some combination) from what's in
 * the Gratitude pool so it will translate to a reward that way."
 *
 * Only `sendThanks` calls this, and only the send route calls that, behind `token.mint` and a person's press. In ONE
 * transaction, under the recognition faucet's lock that every gratitude posting takes:
 *
 *   1. the moon's room: `feedback.thanks_gratitude_moon_cap`, counted on the mint cap's own clock (`mintCycleStart`)
 *      from the ledger, the way the mint cap counts. 0 means none: caps fail closed;
 *   2. the gratitude record: a `gratitude_log` row whose giver is the Game Builder (no member), so this counts as
 *      gratitude received in the moon's split (server/lib/gratitude-cycles.ts `settleCycle`) and on the wall exactly
 *      as a member's gift does. Its nonce is the thanks key, so it is recorded once across the village;
 *   3. the posting, from `sys:gratitude-pool` to the helper, through `postTransferOn`, source `gratitude_received`
 *      (the source every gratitude record is paired with: the boot reconciliation, erasure and reversal all read the
 *      pair by it), key `fix_thanks:<report>:<user>`. The ledger refuses it before the launch vote, as any issuance.
 *
 * It spends no member's allowance and takes nothing of any member's share of another's giving: its giver is nobody's
 * allowance. Both, or neither: a refusal or an error rolls the record back with the posting.
 */
export async function giveGameBuilderThanks(
  deps: HandMintDeps,
  t: { reportId: string; userId: string; userName: string | null; amount: number; sentence: string },
): Promise<GameBuilderOutcome> {
  const { pool } = deps;
  const key = thanksKey(t.reportId, t.userId);
  const nonce = key.slice(0, 120);
  if (!Number.isInteger(t.amount) || t.amount <= 0) return { ok: false, ...refusalWords("fix.thereNothingGiveOne", "There is nothing to give for this one.") };
  for (let attempt = 1; ; attempt++) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await lockLedgerAccounts(conn, RECOGNITION_FAUCET, memberAccount(t.userId));
      const cap = Math.max(0, Math.floor(numberVar(THANKS_DIALS.gratitudeMoonCap)));
      const units = toLedgerUnits(HEARTS, t.amount);
      const used = await gameBuilderIssuedSince(conn, RECOGNITION_FAUCET, HEARTS, mintCycleStart());
      if (cap <= 0 || used + units > toLedgerUnits(HEARTS, cap)) {
        await conn.rollback();
        const left = Math.max(0, cap - fromLedgerUnits(HEARTS, used));
        return {
          ok: false,
          error: cap <= 0
            ? `${GAME_BUILDER} may give no Gratitude at all while its limit for a moon is 0. Raise the limit in the Store's settings, then send again.`
            : `${GAME_BUILDER} has ${left} Gratitude left to give this moon and this would take ${t.amount}. Send it next moon, or raise the limit in the Store's settings.`,
        };
      }
      const { key: cycleId } = cycleWindow(new Date());
      const noteId = await insertGameBuilderNote(conn, {
        villageId: villageId(), toUserId: t.userId, toName: t.userName, amount: t.amount, message: GAME_BUILDER_PUBLIC,
        reportId: t.reportId, cycleId, cycleNumber: parseCycleId(cycleId), key: nonce,
      });
      if (!noteId) {
        await conn.rollback();
        return { ok: true, already: true, balance: null };
      }
      const res = await postTransferOn(conn, {
        from: RECOGNITION_FAUCET,
        to: memberAccount(t.userId),
        tokenType: HEARTS,
        amount: units,
        source: "gratitude_received",
        sourceRef: noteId,
        description: t.sentence,
        // The thanks key (shared/fixThanks.ts `thanksKey`), written out so the economics reader can name its shape.
        idempotencyKey: `fix_thanks:${t.reportId}:${t.userId}`,
      });
      if (!res.ok) {
        await conn.rollback();
        return { ok: false, error: String(res.error ?? "The ledger refused it.") };
      }
      if (res.duplicate) {
        // The posting is there already and the record is not: nothing more moves, and the record is not added.
        await conn.rollback();
        return { ok: true, already: true, balance: null };
      }
      await conn.commit();
      await deps.members.update(t.userId, (u: any) => { u.recognitionBalance = res.toBalance; });
      return { ok: true, already: false, balance: res.toBalance };
    } catch (e) {
      try { await conn.rollback(); } catch { /* already gone */ }
      if (lostConcurrencyRace(e) && attempt < 3) continue;
      if (lostConcurrencyRace(e)) return { ok: false, ...refusalWords("fix.villageBusyMomentThanksDid", "The village was busy for a moment, so this thanks did not go through. Nothing moved. Send it again.") };
      throw e;
    } finally {
      conn.release();
    }
  }
}

// ── The send ────────────────────────────────────────────────────────────────

/** A hand-mint refusal in words a person reads. The ledger's launch sentence is already plain. */
function mintSaid(error: string, tokenName: string): string {
  if (error.includes("mint cap") || error.includes("admin_mint_cycle_cap")) {
    return `The village has reached its limit for minting ${tokenName} this moon, so this one is still owed. Send it next moon, or after the limit is raised.`;
  }
  return `${error.replace(/\.?\s*$/, ".")} Nothing moved, and it is still owed.`;
}

export interface SendInput {
  presserId: string;
  presserName: string | null;
  userId: string;
  /** Absent: everything owed to this account now ("Send all"). */
  reportIds?: readonly string[];
}

/**
 * THE SEND. The route has already decided the presser may (a person holding `token.mint`, never an agent's account,
 * the connector or a job). Everything else is decided here from the rows and dials at this moment.
 */
export async function sendThanks(deps: FixThanksDeps, input: SendInput): Promise<{ ok: true; answer: SendAnswer } | { ok: false; status: number; error: string }> {
  const { pool } = deps;
  const settings = thanksSettings();
  const blocked = await sendBlocked(pool, settings);
  if (blocked) return { ok: false, status: 409, error: blocked };
  const gratitude = settings.token === THANKS_GRATITUDE;
  const tokenName = gratitude ? tokenDef(HEARTS)!.name : tokenDef(settings.token)!.name;
  const read = await readOwed(pool);
  const rowOf = new Map(read.rows.map((r) => [`${r.feedbackId}:${r.userId}`, r]));
  const mine = read.candidates.filter((c) => c.report.submittedBy === input.userId);
  const asked = input.reportIds ? new Set(input.reportIds.map(String)) : null;
  const items: SendOutcomeItem[] = [];
  if (asked) {
    for (const id of Array.from(asked)) {
      if (!mine.some((c) => c.report.id === id)) {
        items.push({ reportId: id, userId: input.userId, outcome: "refused", amount: 0, token: settings.token, said: "This report is not owed thanks to this person now: it is not live and confirmed, or it is not theirs. Read the list again." });
      }
    }
  }
  const person = read.people.get(input.userId);
  for (const c of mine) {
    if (asked && !asked.has(c.report.id)) continue;
    const reportId = c.report.id;
    const amount = amountOwed(c.role, c.size, amountsOf(settings));
    const base = { reportId, userId: input.userId, amount, token: settings.token };
    const row = rowOf.get(`${reportId}:${input.userId}`);
    if (row) {
      if (asked) items.push({ ...base, amount: row.amount, token: row.tokenSlug, outcome: row.status === "sent" ? "already_sent" : row.status === "pending" ? "pending" : "refused", said: row.status === "sent" ? "This one was already sent." : row.status === "pending" ? "This one already waits for a second signer." : row.status === "skipped" ? "This one was skipped. Un-skip it first to send it." : "This one is being sent by another press, or a send stopped part way. Open it to see where it stands." });
      continue;
    }
    if (input.presserId === input.userId) {
      items.push({ ...base, outcome: "still_owed", said: "Nobody sends thanks to themselves. Another person who holds the mint power sends this one." });
      continue;
    }
    if (amount <= 0) {
      items.push({ ...base, outcome: "still_owed", said: `Thanks for ${c.role === "also_reported" ? "also reporting" : `a ${c.size} fix`} is set to 0, so nothing is sent for it. Change the amount in the Store's settings to send it.` });
      continue;
    }
    /*
     * THE CO-SIGN LINE BINDS THE GRATITUDE DOOR TOO (the coordinator's review, 4 Dec 2026). The mint door sends an item
     * above `ledger.admin_mint_cosign_over` to a second signer; the Game Builder's door has no second signer, so an item
     * above the line stays owed, before anything is claimed or posted.
     */
    const line = cosignOver();
    if (gratitude && line > 0 && amount > line) {
      items.push({ ...base, outcome: "still_owed", said: `This thanks is ${amount} ${tokenName}, more than one person may send alone (${line}). Nothing was sent, and it is still owed. To send it, lower the amount for ${c.role === "also_reported" ? "small" : c.size} fixes in the settings above the list, or raise the line for a second signer in the mint's settings.` });
      continue;
    }
    const claim = await claimThanks(pool, {
      feedbackId: reportId, userId: input.userId, rootId: c.root.id, role: c.role, size: c.size, amount,
      tokenSlug: settings.token, status: "sending", byUserId: input.presserId, note: null,
    });
    if (!claim) {
      items.push({ ...base, outcome: "refused", said: "Another press is sending this one at the same moment. Read the list again in a moment." });
      continue;
    }
    const key = thanksKey(reportId, input.userId);
    try {
      // Moved before, by either door, under this key: record what it was, and move nothing.
      const before = await postingByKey(pool, key);
      if (before) {
        await finishThanks(pool, claim, { status: "sent", amount: fromLedgerUnits(before.token, before.amount), tokenSlug: before.token, mintRequestId: null, note: "Found already sent on the ledger." });
        items.push({ ...base, amount: fromLedgerUnits(before.token, before.amount), token: before.token, outcome: "already_sent", said: "This one was already sent before, so nothing more moved." });
        continue;
      }
      // The helper's own words of thanks, with what they helped with: their notice and their ledger line. The public
      // record and a grant the village may vote on say none of it (GAME_BUILDER_PUBLIC, MINT_THANKS_REASON).
      const sentence = thanksSentence(c.role, c.title, gratitude);
      if (gratitude) {
        if (await gameBuilderNoteExists(pool, villageId(), key.slice(0, 120))) {
          await finishThanks(pool, claim, { status: "sent", amount, tokenSlug: THANKS_GRATITUDE, mintRequestId: null, note: "Found already given." });
          items.push({ ...base, outcome: "already_sent", said: "This one was already given before, so nothing more moved." });
          continue;
        }
        const out = await giveGameBuilderThanks(deps, { reportId, userId: input.userId, userName: person?.name ?? null, amount, sentence });
        if (!out.ok) {
          await releaseClaim(pool, claim);
          items.push({ ...base, outcome: "still_owed", said: out.error.includes("launch vote") ? out.error : out.error.endsWith(".") ? out.error : `${out.error} Nothing moved, and it is still owed.` });
          continue;
        }
        await finishThanks(pool, claim, { status: "sent", amount, tokenSlug: THANKS_GRATITUDE, mintRequestId: null, note: null });
        items.push({ ...base, outcome: out.already ? "already_sent" : "sent", said: out.already ? "This one was already given before, so nothing more moved." : `${amount} ${tokenName} given by ${GAME_BUILDER}.` });
        if (!out.already) await tellHelper(deps, c, input.userId, amount, tokenName, sentence);
        continue;
      }
      const out = await handMint(deps, {
        slug: settings.token, toUserId: input.userId, amount, reason: MINT_THANKS_REASON, contribution: "other",
        actingId: input.presserId, tag: { source: FIX_THANKS_SOURCE, reportId, userId: input.userId },
      });
      if (out.status === 200) {
        await finishThanks(pool, claim, { status: "sent", amount, tokenSlug: settings.token, mintRequestId: null, note: null });
        const dup = out.body.duplicate === true;
        items.push({ ...base, outcome: dup ? "already_sent" : "sent", said: dup ? "This one was already sent before, so nothing more moved." : `${amount} ${tokenName} minted to them.` });
        if (!dup) await tellHelper(deps, c, input.userId, amount, tokenName, sentence);
      } else if (out.status === 202) {
        const requestId = String(out.body.requestId ?? "");
        await finishThanks(pool, claim, { status: "pending", amount, tokenSlug: settings.token, mintRequestId: requestId || null, note: String(out.body.message ?? "") || null });
        items.push({ ...base, outcome: "pending", requestId, said: `This one is over what one person may mint alone, so it waits for a second person who holds the mint power. They sign it in the Store's mint requests (Give the second signature on a mint).` });
      } else {
        await releaseClaim(pool, claim);
        items.push({ ...base, outcome: "still_owed", said: mintSaid(String(out.body.error ?? "The mint refused it"), tokenName) });
      }
    } catch (e) {
      // Whether anything moved is the ledger's to say. Moved: record it. Not moved: let the claim go, still owed.
      const moved = await postingByKey(pool, key).catch(() => null);
      if (moved) await finishThanks(pool, claim, { status: "sent", amount: fromLedgerUnits(moved.token, moved.amount), tokenSlug: moved.token, mintRequestId: null, note: "Recorded after an error." }).catch(() => false);
      else await releaseClaim(pool, claim).catch(() => undefined);
      console.error(`[fix-thanks] ${reportId}: ${String((e as Error)?.message ?? e).slice(0, 160)}`);
      items.push({ ...base, outcome: moved ? "sent" : "still_owed", said: moved ? "This one went through, though the page did not hear back at first." : "This one did not go through because of an error on the server. Nothing moved, and it is still owed. Send it again." });
    }
  }
  const count = (o: SendOutcomeItem["outcome"]) => items.filter((i) => i.outcome === o).length;
  const sent = count("sent");
  const pending = count("pending");
  const stillOwed = count("still_owed") + count("refused");
  const parts = [
    sent ? `${sent} sent` : "",
    count("already_sent") ? `${count("already_sent")} already sent before` : "",
    pending ? `${pending} waiting for a second signer` : "",
    stillOwed ? `${stillOwed} still owed` : "",
  ].filter(Boolean);
  void recordEvent(pool, {
    kind: "audit", text: `fix-thanks:send:${sent}:${pending}:${stillOwed}:${settings.token}`,
    actorUserId: input.presserId, entityType: "user", entityRef: input.userId, audience: "admin",
  });
  return { ok: true, answer: { sent, pending, stillOwed, items, summary: parts.length ? `${parts.join(", ")}.` : "Nothing was owed to this person, so nothing was sent." } };
}

/** The helper hears it, on the notification spine, under one key per (report, person). Never their own words. */
async function tellHelper(deps: FixThanksDeps, c: Candidate, userId: string, amount: number, tokenName: string, sentence: string): Promise<void> {
  try {
    await deps.notify({
      userId,
      type: "feedback",
      title: sentence.slice(0, 250),
      body: `${amount} ${tokenName}.`,
      link: linkFor({ id: c.report.id, pageUrl: c.report.pageUrl, contextJson: c.report.contextJson }),
      dedupeKey: `fix-thanks:${c.report.id}:${userId}`,
    });
  } catch (e) {
    console.error("[fix-thanks] could not tell the helper:", c.report.id, e);
  }
}

// ── The small presses that move nothing ────────────────────────────────────

/** How old a `sending` claim must be before "Check it" may settle it. */
export const RESOLVE_AFTER_MINUTES = 5;

type Plain = { ok: true } | { ok: false; status: number; error: string };

async function candidateFor(pool: Pool, reportId: string, userId: string): Promise<Candidate | null> {
  const read = await readOwed(pool);
  return read.candidates.find((c) => c.report.id === reportId && c.report.submittedBy === userId) ?? null;
}

/** SKIP: recorded with a sentence; moves nothing; the thanks is no longer owed. */
export async function skipThanks(pool: Pool, t: { reportId: string; userId: string; byUserId: string; why: string }): Promise<Plain> {
  const why = t.why.trim().slice(0, 1000);
  if (!why) return { ok: false, status: 400, ...refusalWords("fix.saySentenceWhyOneSkipped", "Say in a sentence why this one is skipped. The sentence is kept with it.") };
  const c = await candidateFor(pool, t.reportId, t.userId);
  if (!c) return { ok: false, status: 404, ...refusalWords("fix.oneNotOwedThanksNow", "This one is not owed thanks now, so there is nothing to skip. Read the list again.") };
  const settings = thanksSettings();
  const id = await claimThanks(pool, {
    feedbackId: t.reportId, userId: t.userId, rootId: c.root.id, role: c.role, size: c.size,
    amount: 0, tokenSlug: settings.token || THANKS_GRATITUDE, status: "skipped", byUserId: t.byUserId, note: why,
  });
  if (!id) return { ok: false, status: 409, ...refusalWords("fix.oneAlreadySentWaitingSkipped", "This one is already sent, waiting or skipped. Read the list again.") };
  void recordEvent(pool, { kind: "audit", text: `fix-thanks:skip:${t.reportId}`, actorUserId: t.byUserId, entityType: "user", entityRef: t.userId, audience: "admin" });
  return { ok: true };
}

/** UN-SKIP: the thanks is owed again. */
export async function unskip(pool: Pool, t: { reportId: string; userId: string; byUserId: string }): Promise<Plain> {
  if (!(await unskipThanks(pool, t.reportId, t.userId))) return { ok: false, status: 409, ...refusalWords("fix.oneNotSkippedThereNothing", "This one is not skipped, so there is nothing to undo. Read the list again.") };
  void recordEvent(pool, { kind: "audit", text: `fix-thanks:unskip:${t.reportId}`, actorUserId: t.byUserId, entityType: "user", entityRef: t.userId, audience: "admin" });
  return { ok: true };
}

/** A person sets a fix's size. Moves nothing; the amount owed follows it until a thanks is sent. */
export async function setSize(pool: Pool, t: { rootId: string; size: unknown; byUserId: string }): Promise<Plain> {
  if (!isFixSize(t.size)) return { ok: false, status: 400, ...refusalWords("fix.chooseSmallMediumLarge", "Choose small, medium or large.") };
  // Nobody sizes a fix they reported (the coordinator's review, 4 Dec 2026): the size decides what they are thanked.
  const family = [...(await liveRoots(pool)).filter((r) => r.id === t.rootId), ...(await repeatsOf(pool, [t.rootId]))];
  if (family.some((f) => f.submittedBy === t.byUserId)) {
    return { ok: false, status: 409, ...refusalWords("fix.someoneElseSetsSizeBecause", "Someone else sets the size, because you reported this fix or the same thing. Ask another person who holds the mint power.") };
  }
  if (!(await setSizeByPerson(pool, t.rootId, t.size))) return { ok: false, status: 404, ...refusalWords("fix.reportNotOneWhoseSize", "That report is not one whose size can be set: it is a repeat, a report of how something felt, or it is gone. Read the list again.") };
  void recordEvent(pool, { kind: "audit", text: `fix-thanks:size:${t.rootId}:${t.size}`, actorUserId: t.byUserId, entityType: "feedback", entityRef: t.rootId, audience: "admin" });
  return { ok: true };
}

/** A FOUNDER'S "CONFIRM IT WORKS": on a live root nobody has answered about. Moves nothing. */
export async function confirmWorks(pool: Pool, t: { rootId: string; byUserId: string }): Promise<Plain> {
  const roots = await liveRoots(pool);
  const root = roots.find((r) => r.id === t.rootId);
  if (!root) return { ok: false, status: 404, ...refusalWords("fix.fixNotLiveCannotConfirmed", "That fix is not live, so it cannot be confirmed yet. Read the list again.") };
  const family = [root, ...(await repeatsOf(pool, [root.id]))];
  if (root.confirmedAt || family.some((f) => f.verdict === "fixed")) return { ok: false, status: 409, ...refusalWords("fix.someoneAlreadySaidWorksNeeds", "Someone already said this works, so it needs no confirming.") };
  if (!(await confirmRoot(pool, root.id, t.byUserId))) return { ok: false, status: 409, ...refusalWords("fix.someoneConfirmedMomentAgoRead", "Someone confirmed this a moment ago. Read the list again.") };
  void recordEvent(pool, { kind: "audit", text: `fix-thanks:confirmed:${root.id}`, actorUserId: t.byUserId, entityType: "feedback", entityRef: root.id, audience: "admin" });
  return { ok: true };
}

/**
 * A SEND THAT STOPPED PART WAY (a row left `sending` by a crash) is shown to a person, never retried blindly. This
 * press asks the ledger: moved, and the row becomes sent; not moved, and the claim is let go so it is owed again.
 * Moves nothing itself.
 */
export async function resolveSending(pool: Pool, t: { reportId: string; userId: string; byUserId: string }): Promise<{ ok: true; now: "sent" | "owed" } | { ok: false; status: number; error: string }> {
  const row = await thanksFor(pool, t.reportId, t.userId);
  if (!row || row.status !== "sending") return { ok: false, status: 409, ...refusalWords("fix.oneNotStuckPartWay", "This one is not stuck part way. Read the list again.") };
  // A send may still be running: only a claim older than five minutes, on the database's own clock, is settled here.
  if (!(await sendingIsStale(pool, row.id, RESOLVE_AFTER_MINUTES))) {
    return { ok: false, status: 409, ...refusalWords("fix.sendOneProgressTryAgain", "A send for this one is in progress. Try again in a few minutes.") };
  }
  const moved = await postingByKey(pool, thanksKey(t.reportId, t.userId));
  if (moved) {
    await finishThanks(pool, row.id, { status: "sent", amount: fromLedgerUnits(moved.token, moved.amount), tokenSlug: moved.token, mintRequestId: null, note: "Resolved by a person: it had moved." });
    return { ok: true, now: "sent" };
  }
  await releaseClaim(pool, row.id);
  void recordEvent(pool, { kind: "audit", text: `fix-thanks:resolved-owed:${t.reportId}`, actorUserId: t.byUserId, entityType: "user", entityRef: t.userId, audience: "admin" });
  return { ok: true, now: "owed" };
}

/**
 * THANKS THAT WAITED FOR A SECOND SIGNER, AFTER THEY SIGNED OR SAID NO. The signature itself is the existing approval
 * route's, untouched; this only brings the thanks rows level with it: signed, and the row is sent and the helper told;
 * declined, and the row goes so the thanks is owed again. Moves no value.
 */
export async function settleWaitingThanks(deps: FixThanksDeps): Promise<void> {
  const { pool } = deps;
  const waiting = (await allThanks(pool)).filter((r) => r.status === "pending" && r.mintRequestId);
  if (!waiting.length) return;
  const requests = new Map((await mintRequestsByIds(pool, waiting.map((r) => r.mintRequestId!))).map((q) => [q.id, q]));
  const read = await readOwed(pool);
  for (const row of waiting) {
    const q = requests.get(row.mintRequestId!);
    if (q?.status === "approved" && (await markPendingSent(pool, row.id))) {
      const c = read.candidates.find((x) => x.report.id === row.feedbackId && x.report.submittedBy === row.userId);
      if (c) await tellHelper(deps, c, row.userId, row.amount, tokenDef(row.tokenSlug)?.name ?? row.tokenSlug, thanksSentence(c.role, c.title, false));
    } else if (q?.status === "declined") {
      await dropDeclinedPending(pool, row.id);
    }
  }
}
