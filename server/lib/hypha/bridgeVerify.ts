/**
 * THE BRIDGE'S VERIFIER: what happened on the chain, matched to what the village
 * sent there.
 *
 * It reads settled blocks only, from the last one it finished to the newest, and
 * it decides nothing. A member pressed Move, a steward made the list, the
 * stewards voted on Hypha, a member sent tokens home. This finishes what they did:
 *
 *   made there, and on a list     the line has arrived
 *   made by the village's own contract, which names the move: that move has arrived, and no other
 *   made there, and on no list    the token stops, both ways, and a person looks
 *   sent home from a known wallet given back to that member here, once they said the wallet is theirs
 *   sent home from anywhere else  kept aside for a steward to assign
 *
 * THE SUM THAT MUST HOLD, in the chain's own count: what people hold on Hypha is
 * never more than what left the village and arrived. If it is, the token stops.
 * Less is fine: somebody destroyed theirs, or it is at the treasury.
 *
 * WHAT IS KEPT ASIDE IS ALWAYS FINISHED. Tokens made by mistake come back to the
 * treasury, and some are sent back to whoever they came from. What waits then adds
 * up to more than the treasury stands behind, and while it does, nobody's tokens
 * come home by themselves. So a payment back settles as much of what waits as it
 * paid, the extra of a stopped token is settled as it starts again, and a steward
 * closes any other (`closeArrival`): never more than the sum is short by.
 *
 * NOTHING GOES HOME ON A HALF-READ PAGE. The whole stretch is read first. One
 * transaction then writes everything found in it and moves `scan_block` on, or
 * writes nothing at all. A long stretch is read over several runs, and what was
 * read so far waits in memory for the rest.
 *
 * AND A PAGE IS WHOLE ONLY WHEN IT ADDS UP. A node can leave an event out and
 * say nothing about it. How many of the token there are, and how many of those
 * the treasury holds, are read beside the events, and every change to both since
 * the last block has to be among them. When it is not, the answer is no answer.
 */
import { randomUUID } from "crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import { HYPHA_BRIDGE_ACCOUNT, HYPHA_DECIMALS, unitsToWei, weiToUnits } from "../../../shared/hyphaBridge";
import * as repo from "../../repos/hyphaBridge";
import { homeRow, keepHere } from "../../repos/hyphaHomes";
import { toLedgerUnits } from "../economy";
import { cosignOver } from "../handMint";
import { balanceOf, memberAccount, postTransferOn, tokenDef } from "../ledger";
import { refusalWords, sentences, type RefusalWords } from "../refuse";
import { formatUnits } from "../base-reads";
import { Refused, carrierOf, decide, inTransaction, isDead, lockMember, otherChain, publish, readProposals, stillOpenFor, alone, type BridgeCtx, type Outcome } from "./bridge";
import type { ChainTransfer } from "./bridgePort";
import { contractsOf } from "../../repos/hyphaOperator";
import { isThisMove, numberTheMints } from "./operatorMatch";

/** Blocks asked for at once. */
const STEP = 2_000;
/** Steps in one run: about nine days of Base. A longer gap is read over several runs. */
const MAX_STEPS = 200;

const ZERO = BigInt(0);
const NOBODY = "0x" + "0".repeat(40);

export type VerifyOutcome =
  /** `unpaid`: how many of `unclaimed` are a known member's, and could not be put in their balance. */
  | { result: "read"; toBlock: number; complete: boolean; arrived: number; home: number; unclaimed: number; unpaid: number }
  | { result: "unknown"; why: string }
  | { result: "stopped"; reason: string }
  | { result: "idle" };

/** Found inside the transaction, and thrown so that nothing of it is written. Each thing it found keeps its code. */
class Stop extends Error {
  readonly found: RefusalWords[];
  constructor(...found: RefusalWords[]) {
    super(sentences(found));
    this.found = found;
  }
}

/** Why an arrival is kept aside for a steward. The move's row keeps the English, and `asideWords` finds the code again. */
const ASIDE = {
  tooLarge: refusalWords("hypha.asideTooLarge", "More than this village's ledger can count"),
  fraction: refusalWords("hypha.asideFraction", "Not a whole amount here"),
  unknownWallet: refusalWords("hypha.asideUnknownWallet", "From an address nobody here has linked"),
  notSpoken: refusalWords("hypha.asideNotSpoken", "From a wallet a steward linked, and its member has not said it is theirs yet"),
  notPaid: refusalWords("hypha.asideNotPaid", "From a member's wallet, and the village could not put it in their balance, so a steward gives it to them"),
  unsure: refusalWords("hypha.asideUnsure", "More came home than the village could be sure of, so a steward decides"),
};
export const asideWords = (note: string | null): RefusalWords | null => Object.values(ASIDE).find((w) => w.error === note) ?? null;

/** A whole stretch: every event in it, each once, and what there was at the end of it. */
interface Span {
  link: repo.LinkRow;
  toBlock: number;
  transfers: ChainTransfer[];
  /** How many there are, and how many of those the treasury holds. */
  supply: bigint;
  treasury: bigint;
  /** What people hold on Hypha. */
  circulating: bigint;
  /** The events account for every change to both since the last stretch. */
  addsUp: boolean;
}

/** A stretch too long for one run: how far it has been read, and what was in it. Only a whole one is written down. */
const halfRead = new Map<string, { key: string; at: number; transfers: ChainTransfer[] }>();

/** Read one token from where the village stopped. Null when the chain did not answer, a block number when there is more to read. */
async function readSpan(ctx: BridgeCtx, link: repo.LinkRow, finalized: number): Promise<Span | number | null> {
  const contract = link.contract!;
  // The village's own bridge contracts for this token (0484), an earlier one too: each says which move it made.
  const makers = await contractsOf(ctx.pool, link.slug);
  const key = [contract, link.chainId, link.scanBlock, ...makers.map((m) => m.contract)].join(":");
  const before = halfRead.get(link.slug);
  let { at, transfers } = before?.key === key && before.at <= finalized ? before : { at: link.scanBlock, transfers: [] as ChainTransfer[] };
  for (let i = 0; i < MAX_STEPS && at < finalized; i++) {
    const to = Math.min(at + STEP, finalized);
    let got = await ctx.chain.transfers(contract, at + 1, to);
    for (const m of makers) {
      const made = got && ((await ctx.chain.moveMints?.(m.contract, at + 1, to)) ?? null);
      got = made && got && numberTheMints(got, made);
    }
    if (!got) return null;
    transfers = [...transfers, ...got];
    at = to;
    halfRead.set(link.slug, { key, at, transfers });
  }
  if (at < finalized) return at;

  const supply = await ctx.chain.supply(contract, at);
  const treasury = supply === null ? null : await ctx.chain.balance(contract, link.bridgeAddress!, at);
  if (supply === null || treasury === null) return null;
  halfRead.delete(link.slug);
  const seen = new Set<string>();
  const once = transfers.filter((t) => {
    const event = `${t.txHash}:${t.logIndex}`;
    if (t.wei === ZERO || seen.has(event)) return false;
    seen.add(event);
    return true;
  });
  const change = (who: string) => once.reduce((s, t) => s + (t.to === who ? t.wei : ZERO) - (t.from === who ? t.wei : ZERO), ZERO);
  const addsUp = link.scanSupply - change(NOBODY) === supply && link.scanTreasury + change(link.bridgeAddress!) === treasury;
  return { link, toBlock: at, transfers: once, supply, treasury, circulating: supply - treasury, addsUp };
}

/** Since when a token's events have not accounted for its figures. One bad answer is read again, and an hour of them is a fault. */
const notAddingUp = new Map<string, { scanBlock: number; since: number }>();
const TOO_LONG_MS = 60 * 60 * 1000;
const waitedTooLong = (link: repo.LinkRow): boolean => {
  const first = notAddingUp.get(link.slug);
  if (first?.scanBlock === link.scanBlock) return Date.now() - first.since >= TOO_LONG_MS;
  notAddingUp.set(link.slug, { scanBlock: link.scanBlock, since: Date.now() });
  return false;
};

const sum = (list: ReadonlyArray<{ wei: bigint }>): bigint => list.reduce((s, r) => s + r.wei, ZERO);
/** What settled part of an arrival without paying anybody. */
const SENT_BACK = "Sent back on Hypha";
const THE_EXTRA = "Made there by mistake, and sent to the treasury";

/** What has left the village for Hypha and arrived there, in the chain's count. */
async function owedOnHypha(conn: PoolConnection, slug: string, decimals: number): Promise<bigint> {
  const waiting = [...(await repo.movesLocked(conn, slug, "listed")), ...(await repo.movesLocked(conn, slug, "held"))];
  const left = await balanceOf(conn, HYPHA_BRIDGE_ACCOUNT, slug);
  return unitsToWei(Math.max(0, left - waiting.reduce((s, m) => s + m.units, 0)), decimals);
}

/** The chain's own count in whole tokens, to the last decimal. */
const exact = (wei: bigint): string => formatUnits(wei.toString(), HYPHA_DECIMALS);
const overHeld = (held: bigint, owed: bigint) =>
  refusalWords("hypha.stopOverHeld", "{held} is held on Hypha and only {owed} went there from here", { held: exact(held), owed: exact(owed) });
const SILENT = "Base did not answer";
const NOT_WHOLE = "what Base answered does not add up, so none of it was counted";
/** Units of a count that may be far past anything this ledger can hold. */
function weiOrMany(wei: bigint, decimals: number): { units: number | null; dust: bigint } {
  try {
    return weiToUnits(wei, decimals);
  } catch {
    return { units: null, dust: ZERO };
  }
}

/**
 * Write everything one stretch of blocks says. Throws `Stop` when it does not
 * add up, and then none of it is written.
 *
 * With `accepted`, a steward has looked at a stopped token and is starting it
 * again. What was made there on no list is then counted for what it is: matched
 * to a waiting move for the same wallet and amount, or left standing. Either way
 * the sum has to hold, so nobody can start a token that is still short.
 */
async function applySpan(conn: PoolConnection, span: Span, accepted: boolean): Promise<VerifyOutcome> {
  const { slug, chainId } = span.link;
  const treasury = span.link.bridgeAddress!;
  const link = await repo.linkLocked(conn, slug);
  if (!link || link.scanBlock !== span.link.scanBlock || link.state !== span.link.state || link.contract !== span.link.contract) {
    return { result: "unknown", why: "another reading finished first" };
  }
  const decimals = tokenDef(slug)?.decimals;
  if (decimals === undefined) return { result: "unknown", why: "the token is not in the village's list" };

  if (!span.addsUp) {
    // More there than ever left here is a fact about the figures alone, whatever the events say.
    const everLeft = unitsToWei(Math.max(0, await balanceOf(conn, HYPHA_BRIDGE_ACCOUNT, slug)), decimals);
    if (!accepted && span.circulating > everLeft) throw new Stop(overHeld(span.circulating, everLeft));
    if (!accepted && waitedTooLong(link)) {
      throw new Stop(refusalWords("hypha.stopNotWhole", "For an hour, what Base says happened to this token has not added up to what it says there is. Look at the Base address this village reads from"));
    }
    return { result: "unknown", why: NOT_WHOLE };
  }
  notAddingUp.delete(slug);

  const { transfers } = span;
  const mints = transfers.filter((t) => t.from === NOBODY);
  const arrivals = transfers.filter((t) => t.to === treasury && t.from !== NOBODY && t.from !== treasury);
  const sentOut = transfers.filter((t) => t.from === treasury && t.to !== NOBODY && t.to !== treasury);

  // ── Every mint against a line ────────────────────────────────────────────
  const listed = await repo.movesLocked(conn, slug, "listed");
  // A mint that names its move may find it still waiting here: the village's books were put back to an earlier day.
  const held = accepted || mints.some((m) => m.moveNo !== undefined) ? await repo.movesLocked(conn, slug, "held") : [];
  const counted = await repo.confirmedMints(conn, slug, mints.map((m) => m.txHash));
  const take = (rows: repo.MoveRow[], m: ChainTransfer) => {
    const i = rows.findIndex((r) => isThisMove(r, m));
    return i < 0 ? null : rows.splice(i, 1)[0];
  };
  const landed: Array<{ row: repo.MoveRow; mint: ChainTransfer; note?: string }> = [];
  const strangers: ChainTransfer[] = [];
  for (const mint of mints) {
    if (counted.has(`${mint.txHash}:${mint.logIndex}`)) continue;
    const row = take(listed, mint);
    const waiting = row || (!accepted && mint.moveNo === undefined) ? null : take(held, mint);
    if (row) landed.push({ row, mint });
    else if (waiting) landed.push({ row: waiting, mint, note: mint.moveNo === undefined ? "Arrived outside a list, matched by a steward" : "Made by the village's contract under this move's number" });
    else strangers.push(mint);
  }
  if (strangers.length && !accepted) {
    const m = strangers[0];
    throw new Stop(
      refusalWords("hypha.stopNotListed", "{amount} was made on Hypha for {address}, and no list here asked for it. Transaction {tx}", { amount: exact(m.wei), address: m.to, tx: m.txHash }),
      ...(strangers.length > 1 ? [refusalWords("hypha.stopNotListedMore", "More was made the same way: {n}", { n: strangers.length - 1 })] : []),
    );
  }
  for (const { row, mint, note } of landed) {
    await repo.claimMove(conn, row.id, row.state, "confirmed", { txHash: mint.txHash, logIndex: mint.logIndex, note });
  }
  await repo.finishBatches(conn, slug);
  await repo.passSpentNumbers(conn, slug, mints.flatMap((m) => (m.moveNo === undefined ? [] : [m.moveNo])));

  // ── The sum ──────────────────────────────────────────────────────────────
  const owed = await owedOnHypha(conn, slug, decimals);
  if (span.circulating > owed) {
    if (accepted) {
      throw new Refused(409, refusalWords("hypha.stillOver", "More of this token is still held on Hypha than went there from here. It can start again once the extra is destroyed or sent to the treasury there"));
    }
    throw new Stop(overHeld(span.circulating, owed));
  }

  // ── Home ─────────────────────────────────────────────────────────────────
  const waiting = (await repo.movesLocked(conn, slug, "unclaimed")).map((row) => ({ row, wei: row.wei }));
  /** `wei` is what is still to be settled of the transfer `t`, and `closed` says what settled the rest. */
  const rows: Array<{ t: ChainTransfer; wei: bigint; closed: string | null; userId: string | null; units: number; note: RefusalWords | null }> = [];
  const look = async (r: (typeof rows)[number]): Promise<void> => {
    const wallet = await repo.walletAt(conn, r.t.from);
    const { units, dust } = weiOrMany(r.wei, decimals);
    r.note =
      units === null ? ASIDE.tooLarge
        : dust > ZERO ? ASIDE.fraction
          : !wallet ? ASIDE.unknownWallet
            : !wallet.spoken ? ASIDE.notSpoken
              : null;
    r.units = units ?? 0;
    r.userId = r.note ? null : wallet!.userId;
  };
  for (const t of arrivals) {
    if (await repo.moveBySourceLocked(conn, homeKey(chainId, t))) continue;
    const r = { t, wei: t.wei, closed: null, userId: null, units: 0, note: null };
    await look(r);
    rows.push(r);
  }

  // A payment back settles what waits from that address, the one it equals first and then the oldest, in part if that is all it paid.
  const earlier = (a: ChainTransfer, b: ChainTransfer) => a.block < b.block || (a.block === b.block && a.logIndex < b.logIndex);
  for (const t of sentOut) {
    const theirs = [...waiting.filter((w) => w.row.address === t.to), ...rows.filter((r) => !r.userId && r.t.from === t.to && earlier(r.t, t))].filter((w) => w.wei > ZERO);
    let paid = t.wei;
    for (const w of [...theirs.filter((x) => x.wei === paid).slice(0, 1), ...theirs]) {
      const part = w.wei < paid ? w.wei : paid;
      if (part === ZERO) continue;
      w.wei -= part;
      paid -= part;
      if ("t" in w) w.closed = SENT_BACK;
    }
  }

  // What was made by mistake and came back to the treasury is nobody's. It is settled as the token starts again, and never more of it than what waits is short by.
  const stands = owed - span.circulating;
  let short = sum(waiting) + sum(rows) - stands;
  for (const mint of strangers) {
    let extra = mint.wei;
    for (const r of rows) {
      const part = [r.wei, extra, short].reduce((a, b) => (b < a ? b : a));
      if (r.t.from !== mint.to || !earlier(mint, r.t) || part <= ZERO) continue;
      r.wei -= part;
      extra -= part;
      short -= part;
      r.closed = THE_EXTRA;
    }
  }

  for (const { row, wei } of waiting) if (wei < row.wei) await settlePart(conn, row, row.wei - wei, decimals, SENT_BACK);
  for (const r of rows) if (r.wei > ZERO && r.wei < r.t.wei) await look(r);
  const open = rows.filter((r) => r.wei > ZERO);
  // What may be given back without touching what somebody else still holds there.
  const room = stands - sum(waiting) - sum(open.filter((r) => !r.userId));
  const fits = sum(open.filter((r) => r.userId)) <= room;

  // ONE THAT CANNOT BE PAID HOLDS UP NOBODY. Each is paid by itself, and when the ledger will not have it, whatever
  // the reason, it waits for a steward like any other arrival, and the rest of the stretch goes on.
  const here = fits ? await membersHere(conn, open.flatMap((r) => r.userId ?? [])) : new Set<string>();
  let home = 0;
  let unpaid = 0;
  for (const r of rows) {
    if (r.closed) await repo.insertMove(conn, closedPart({ slug, address: r.t.from, wei: r.t.wei - r.wei, txHash: r.t.txHash, logIndex: r.t.logIndex, sourceKey: homeKey(chainId, r.t) + (r.wei > ZERO ? ":settled" : "") }, decimals, r.closed));
  }
  for (const r of open) {
    const settleArrival = async (userId: string | null, note: RefusalWords | null): Promise<true> => {
      const id = `hmv-${randomUUID()}`;
      await repo.insertMove(conn, {
        id, direction: "home", slug, userId, address: r.t.from, units: r.units, wei: r.wei,
        state: userId ? "released" : "unclaimed", txHash: r.t.txHash, logIndex: r.t.logIndex, sourceKey: homeKey(chainId, r.t), note: note?.error ?? null,
      });
      if (userId) await giveBack(conn, { slug, userId, units: r.units, moveId: id, key: homeKey(chainId, r.t) });
      return true;
    };
    const { userId } = r;
    if (fits && userId && here.has(userId) && (await repo.orUndone(conn, `${slug}: an arrival could not be paid`, () => settleArrival(userId, null)))) {
      home += 1;
      continue;
    }
    if (userId) unpaid += 1;
    await settleArrival(null, r.note ?? (fits ? ASIDE.notPaid : ASIDE.unsure));
  }
  await repo.setScanned(conn, slug, { block: span.toBlock, supply: span.supply, treasury: span.treasury });
  if (accepted) await repo.setLinkState(conn, slug, "linked", []);
  return { result: "read", toBlock: span.toBlock, complete: true, arrived: landed.length, home, unclaimed: open.length - home, unpaid };
}

/** Those of these ids that are a member here, letter for letter. Every row is locked before the first balance is, in one order. */
async function membersHere(conn: PoolConnection, ids: readonly string[]): Promise<Set<string>> {
  const here = new Set<string>();
  for (const id of Array.from(new Set(ids)).sort()) {
    try {
      await lockMember(conn, id);
      here.add(id);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
    }
  }
  return here;
}

/** The row of an arrival, or of a part of one, that was settled without paying anybody. */
function closedPart(a: { slug: string; address: string; wei: bigint; txHash: string | null; logIndex: number | null; sourceKey: string }, decimals: number, note: string): repo.NewMove {
  return { id: `hmv-${randomUUID()}`, direction: "home", userId: null, units: weiOrMany(a.wei, decimals).units ?? 0, state: "refunded", note, ...a };
}

/** Settle so much of an arrival that waits, paying nobody. The whole of it ends the row, and a part leaves the rest waiting. */
async function settlePart(conn: PoolConnection, row: repo.MoveRow, wei: bigint, decimals: number, note: string): Promise<void> {
  if (wei >= row.wei) {
    await repo.claimMove(conn, row.id, "unclaimed", "refunded", { note });
    return;
  }
  const id = randomUUID();
  await repo.insertMove(conn, closedPart({ slug: row.slug, address: row.address, wei, txHash: row.txHash, logIndex: row.logIndex, sourceKey: `${row.sourceKey}:settled:${id}` }, decimals, note));
  const left = row.wei - wei;
  await repo.leaveWaiting(conn, row.id, { wei: left, units: weiOrMany(left, decimals).units ?? 0 });
}

/** One arrival, named for ever by where it happened. */
const homeKey = (chainId: number | null, t: ChainTransfer) => `home:${chainId}:${t.txHash}:${t.logIndex}`;

/** The one posting that brings value home. Its key is the arrival's own, so an arrival is paid once. */
async function giveBack(conn: PoolConnection, m: { slug: string; userId: string; units: number; moveId: string; key: string }): Promise<void> {
  const posted = await postTransferOn(conn, {
    from: HYPHA_BRIDGE_ACCOUNT,
    to: memberAccount(m.userId),
    tokenType: m.slug,
    // ALREADY MINOR, counted out of the chain's amount with nothing left over.
    amount: m.units,
    source: "hypha_home",
    sourceRef: m.moveId,
    description: "Came home from Hypha",
    idempotencyKey: `hypha_${m.key}`,
  });
  if (!posted.ok || posted.duplicate) throw new Error(`hypha bridge: ${m.moveId} could not be given back: ${posted.error ?? "already paid"}`);
  // A token that lives on Hypha is sent on from here, so what came home would leave again at once and circle for ever.
  if ((await homeRow(conn, m.slug))?.home === "hypha") await keepHere(conn, m.userId, m.slug, "came-home");
}

/** Read one linked token up to the newest settled block. */
export async function verifyToken(ctx: BridgeCtx, slug: string): Promise<VerifyOutcome> {
  const link = await repo.linkRow(ctx.pool, slug);
  if (!link || link.state === "pending" || !link.contract || !link.bridgeAddress) return { result: "idle" };
  if (link.state === "quarantined") return { result: "stopped", reason: sentences(link.reasons) };
  const span = await spanOf(ctx, link);
  if ("result" in span) return span;
  try {
    return await inTransaction(ctx.pool, (conn) => applySpan(conn, span, false));
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    await inTransaction(ctx.pool, async (conn) => {
      const now = await repo.linkLocked(conn, slug);
      if (now?.state === "linked") await repo.setLinkState(conn, slug, "quarantined", e.found);
    });
    return { result: "stopped", reason: e.message };
  }
}

/** A whole stretch, or why there is none yet. */
async function spanOf(ctx: BridgeCtx, link: repo.LinkRow): Promise<Span | Extract<VerifyOutcome, { result: "unknown" | "read" }>> {
  const chainId = await ctx.chain.chainId();
  if (chainId === null) return { result: "unknown", why: SILENT };
  if (chainId !== link.chainId) return { result: "unknown", why: otherChain().error };
  const finalized = await ctx.chain.finalizedBlock();
  if (finalized === null || finalized < link.scanBlock) return { result: "unknown", why: SILENT };
  const got = await readSpan(ctx, link, finalized);
  if (typeof got === "number") return { result: "read", toBlock: got, complete: false, arrived: 0, home: 0, unclaimed: 0, unpaid: 0 };
  return got ?? { result: "unknown", why: "Base did not answer about this token" };
}

/**
 * Start a stopped token again. A person says why, and the sum must hold first:
 * while more is held on Hypha than went there, this refuses whoever asks.
 */
export async function releaseToken(ctx: BridgeCtx, input: { slug: string; reason: unknown }): Promise<Outcome<{ outcome: VerifyOutcome }>> {
  const reason = String(input.reason ?? "").trim();
  if (reason.length < 3) return { ok: false, status: 400, ...refusalWords("hypha.sayWhyStart", "Say what you found and why it is safe to start again") };
  const link = await repo.linkRow(ctx.pool, input.slug);
  if (!link || link.state !== "quarantined") return { ok: false, status: 409, ...refusalWords("hypha.notStopped", "That token is not stopped") };
  const span = await spanOf(ctx, link);
  if ("result" in span && span.result === "read") {
    return { ok: false, status: 409, ...refusalWords("hypha.stillReading", "There are many days of Hypha to read first. Press it again in a minute, and it goes on from where it is") };
  }
  if ("result" in span) return { ok: false, status: 503, ...refusalWords("hypha.chainSilent", "Base did not answer, so nothing was changed. Try again in a few minutes") };
  return decide(ctx.pool, async (conn) => {
    const outcome = await applySpan(conn, span, true);
    if (outcome.result === "unknown" && outcome.why === NOT_WHOLE) {
      throw new Refused(503, refusalWords("hypha.notWhole", "What Base answered does not add up, so nothing was changed. Try again in a few minutes"));
    }
    if (outcome.result !== "read") throw new Refused(409, changedJustNow());
    return { outcome };
  });
}

/** Lists that a proposal which ended holds all the same, because the village could not read whether another still carries them: since when. */
const heldUp = new Map<string, number>();
const HELD_UP_MS = 4 * 60 * 60 * 1000;

/** Finished lists whose own proposal one look has found open. */
const ownOnce = new Set<string>();

/**
 * Lists follow their proposals: found, or proved unable to pass. A finished list
 * is looked at once more, and for as long as a second proposal stands open that
 * would make its lines again. Answers the ones seen for the first time.
 *
 * A list whose own proposal has ended waits until the village has read that no
 * other can carry it. That takes a few runs at most. One that waits for hours is
 * added to `stuck`, so that somebody hears of it.
 */
export async function settleLists(ctx: BridgeCtx, slug: string, stuck: string[] = []): Promise<string[]> {
  const link = await repo.linkRow(ctx.pool, slug);
  if (link?.state !== "linked") return [];
  for (const batch of await repo.openBatches(ctx.pool, slug)) {
    const found = await readProposals(ctx, link, batch);
    if (found?.chosen) {
      heldUp.delete(batch.id);
      if (found.chosen.id !== batch.proposalId) await publish(ctx.pool, slug, batch.id, found.chosen.id);
      continue;
    }
    if (batch.state !== "published" || !batch.proposalId) continue;
    const proposal = await ctx.chain.proposal(batch.proposalId);
    if (!proposal || !isDead(proposal)) continue;
    // Another proposal can still reach somebody on it, or the chain did not say. The lines wait.
    const carrier = found && (await carrierOf(ctx, link, batch));
    if (!carrier) {
      const since = heldUp.get(batch.id) ?? Date.now();
      heldUp.set(batch.id, since);
      if (Date.now() - since >= HELD_UP_MS) stuck.push(batch.proposalId);
      continue;
    }
    heldUp.delete(batch.id);
    if (carrier.id) continue;
    await inTransaction(ctx.pool, async (conn) => {
      const now = await repo.linkLocked(conn, slug);
      const row = await repo.batchLocked(conn, batch.id);
      if (now?.state !== "linked" || row?.state !== "published" || row.proposalId !== proposal.id) return;
      await repo.killBatch(conn, batch.id, proposal.withdrawn ? `Proposal ${proposal.id} was withdrawn` : `Proposal ${proposal.id} did not pass`);
    });
  }
  const fresh: string[] = [];
  for (const batch of await repo.finishedToWatch(ctx.pool, slug)) {
    const open = await stillOpenFor(ctx, link, batch);
    if (!open) continue;
    // Its own proposal, seen open right after the lines arrived, may be one node a moment behind another. It is looked at twice.
    if (batch.proposalId && open.includes(batch.proposalId) && batch.alsoOpen === null && !ownOnce.delete(batch.id)) {
      ownOnce.add(batch.id);
      continue;
    }
    fresh.push(...open.filter((id) => !batch.alsoOpen?.includes(id) && !fresh.includes(id)));
    await repo.saveAlsoOpen(ctx.pool, batch.id, open);
  }
  return fresh;
}

const changedJustNow = () => refusalWords("hypha.changedJustNow", "Something changed a moment ago. Look again, then decide");

export interface RunReport {
  tokens: Array<{ slug: string; outcome: VerifyOutcome }>;
  /** Tokens this run stopped, for whoever has to be told. */
  stopped: Array<{ slug: string; reason: string }>;
  /** Proposals this run first saw that would make a finished list's lines again. */
  again: Array<{ slug: string; proposalId: string }>;
  /** Proposals that ended, whose lists have waited for hours because the village could not read the others. */
  stuck: Array<{ slug: string; proposalId: string }>;
  /** Tokens where something came home to a known member and could not be put in their balance, and up to which block. */
  unpaid: Array<{ slug: string; toBlock: number }>;
  /** Tokens whose reading broke off on a fault of the village's own. Nothing of them crosses until somebody looks. */
  failed: string[];
}

/**
 * Every linked token, then its lists. Runs whatever the module, the mode and the
 * pause say: what has already crossed must always be able to finish.
 */
export async function runBridge(ctx: BridgeCtx): Promise<RunReport> {
  const report: RunReport = { tokens: [], stopped: [], again: [], stuck: [], unpaid: [], failed: [] };
  const links = (await repo.allLinks(ctx.pool)).filter((l) => l.state !== "pending");
  for (const link of links) {
    let outcome: VerifyOutcome;
    try {
      outcome = await verifyToken(ctx, link.slug);
      if (outcome.result === "read" && outcome.unpaid) report.unpaid.push({ slug: link.slug, toBlock: outcome.toBlock });
      if (outcome.result === "read") {
        const stuck: string[] = [];
        report.again.push(...(await settleLists(ctx, link.slug, stuck)).map((proposalId) => ({ slug: link.slug, proposalId })));
        report.stuck.push(...stuck.map((proposalId) => ({ slug: link.slug, proposalId })));
      }
    } catch (e: any) {
      console.error(`[hypha-bridge] ${link.slug}: ${String(e?.message ?? e)}`);
      outcome = { result: "unknown", why: "the reading failed, and the log says why" };
      report.failed.push(link.slug);
    }
    report.tokens.push({ slug: link.slug, outcome });
    if (outcome.result === "stopped" && link.state === "linked") report.stopped.push({ slug: link.slug, reason: outcome.reason });
    // A silent chain is silent for every token, and each question waits for its own timeout. One token nobody
    // answers about keeps none of the others unread.
    if (outcome.result === "unknown" && outcome.why === SILENT) break;
  }
  return report;
}

/**
 * By how much everything that waits is more than the treasury stands behind, at the block the books have reached.
 * Zero or less is as it should be.
 */
const shortBy = (waiting: bigint, owed: bigint, link: repo.LinkRow): bigint => waiting - (owed - (link.scanSupply - link.scanTreasury));

/** The same for the stewards' page, read without a lock. */
export async function arrivalsShort(pool: Pool, link: repo.LinkRow, decimals: number, waiting: readonly repo.MoveRow[], inFlight: number): Promise<bigint> {
  const left = await balanceOf(pool, HYPHA_BRIDGE_ACCOUNT, link.slug);
  const by = shortBy(sum(waiting.filter((m) => m.slug === link.slug)), unitsToWei(Math.max(0, left - inFlight), decimals), link);
  return by > ZERO ? by : ZERO;
}

interface Waiting { move: repo.MoveRow; decimals: number; others: repo.MoveRow[]; short: bigint }

/** One arrival that waits, with the books read up to now and everything that could change it locked. */
async function withArrival<T extends object>(
  ctx: BridgeCtx, id: string, userId: string | null, act: (conn: PoolConnection, w: Waiting) => Promise<T>,
): Promise<Outcome<T>> {
  const seen = await repo.moveById(ctx.pool, id);
  if (!seen || seen.state !== "unclaimed") return { ok: false, status: 404, ...refusalWords("hypha.noSuchArrival", "There is no such arrival waiting") };
  // Up to date first, so the sum is about the same moment as the ledger.
  const now = await verifyToken(ctx, seen.slug);
  if (now.result === "stopped") return { ok: false, status: 409, ...refusalWords("hypha.arrivalStopped", "This token is stopped while the stewards look into it. Start it again first") };
  const link = await repo.linkRow(ctx.pool, seen.slug);
  if (now.result !== "read" || !now.complete || !link) return { ok: false, status: 503, ...refusalWords("hypha.chainSilent", "Base did not answer, so nothing was changed. Try again in a few minutes") };
  return decide(ctx.pool, async (conn) => {
    const held = await repo.linkLocked(conn, seen.slug);
    if (userId !== null) await lockMember(conn, userId);
    const all = await repo.movesLocked(conn, seen.slug, "unclaimed");
    const move = all.find((m) => m.id === seen.id);
    // The reading just now may have settled part of it, and then somebody looks at what is left.
    if (held?.state !== "linked" || held.scanBlock !== link.scanBlock || !move || move.wei !== seen.wei) throw new Refused(409, changedJustNow());
    const decimals = tokenDef(move.slug)?.decimals ?? HYPHA_DECIMALS;
    return act(conn, { move, decimals, others: all.filter((m) => m !== move), short: shortBy(sum(all), await owedOnHypha(conn, move.slug, decimals), held) });
  });
}

/**
 * Whether one steward's word is enough for this arrival now, and whether they were alone with it. Null when it was
 * written down and waits for a second one. `whose` is the member it goes to, or null when they say it is nobody's.
 */
async function enough(ctx: BridgeCtx, conn: PoolConnection, move: repo.MoveRow, said: { whose: string | null; by: string; why: string }): Promise<{ alone: boolean } | null> {
  if (!(await takesTwo(conn, move))) return { alone: false };
  const stewards = ctx.stewards ? await ctx.stewards() : null;
  const agreed = move.asked !== null && move.asked.userId === said.whose && move.asked.by !== said.by && (stewards?.includes(move.asked.by) ?? true);
  const another = stewards?.some((id) => id !== said.by && id !== said.whose) ?? true;
  if (agreed || !another) return { alone: !agreed };
  await repo.askWhose(conn, move.id, { userId: said.whose, by: said.by, why: said.why });
  return null;
}

/**
 * Give an arrival nobody claimed to the member it belongs to. A steward's
 * decision with a reason, and never one about themselves while another steward
 * could make it.
 *
 * NOT WHILE WHAT WAITS IS MORE THAN THE TREASURY STANDS BEHIND. Then some of it is
 * nobody's, and giving one away could pay it with another's. Every one is refused
 * until the part that is nobody's is closed (`closeArrival`).
 *
 * ABOVE THE LINE FOR A GRANT BY HAND IT TAKES TWO (`ledger.admin_mint_cosign_over`,
 * in whole tokens, 0 is off). Everything that came from one address weighs
 * together. The first steward's word is written on the row and pays nothing. It
 * is paid when a second one, who is not the member it goes to, says the same
 * name. Where nobody else could be the second, one is enough, and it says so.
 */
export async function assignUnclaimed(ctx: BridgeCtx, input: { id: string; userId: unknown; reason: unknown; by: string }): Promise<Outcome<{ move: repo.MoveRow; alone: boolean; waits: boolean }>> {
  const userId = String(input.userId ?? "").trim();
  const reason = String(input.reason ?? "").trim();
  if (!userId) return { ok: false, status: 400, ...refusalWords("hypha.assignWho", "Say whose these tokens are") };
  if (reason.length < 3) return { ok: false, status: 400, ...refusalWords("hypha.assignWhy", "Say how you know they are theirs") };
  const may = await alone(ctx, input.by, userId);
  if ("refusal" in may) return { ok: false, status: 409, ...may.refusal };

  return withArrival(ctx, input.id, userId, async (conn, { move, short }) => {
    if (move.units <= 0) throw new Refused(409, refusalWords("hypha.arrivalTooSmall", "That arrival is smaller than the least this token counts here, so there is nothing to give"));
    if (short > ZERO) {
      throw new Refused(409, refusalWords("hypha.arrivalNotCovered", "What waits here is {amount} more than the treasury stands behind, so giving any of it out could take somebody else's. First close what was made by mistake or was sent back on Hypha", { amount: exact(short) }));
    }
    const word = await enough(ctx, conn, move, { whose: userId, by: input.by, why: reason });
    if (!word) return { move: (await repo.moveById(conn, move.id))!, alone: false, waits: true };
    await repo.claimMove(conn, move.id, "unclaimed", "released", { userId, note: reason });
    await giveBack(conn, { slug: move.slug, userId, units: move.units, moveId: move.id, key: move.sourceKey });
    return { move: (await repo.moveById(conn, move.id))!, alone: may.alone || word.alone, waits: false };
  });
}

/**
 * Close an arrival that is nobody's: it was made on Hypha by mistake, or it was
 * sent back there. A steward's word with a reason. It pays nobody.
 *
 * ONLY AS MUCH AS IS MISSING. What waits has to be more than the treasury stands
 * behind, and no more than the difference is closed, so an arrival that is really
 * there can never be closed away. The rest of it goes on waiting.
 *
 * It takes two stewards where giving it away would. And nobody closes one while
 * something from a wallet of their own waits beside it, if another steward could.
 */
export async function closeArrival(ctx: BridgeCtx, input: { id: string; reason: unknown; by: string }): Promise<Outcome<{ move: repo.MoveRow; owner: string | null; rest: boolean; alone: boolean; waits: boolean }>> {
  const reason = String(input.reason ?? "").trim();
  if (reason.length < 3) return { ok: false, status: 400, ...refusalWords("hypha.closeWhy", "Say how you know these are nobody's") };
  return withArrival(ctx, input.id, null, async (conn, { move, decimals, others, short }) => {
    if (short <= ZERO) {
      throw new Refused(409, refusalWords("hypha.arrivalCovered", "The treasury stands behind everything that waits here, so none of it can be closed. Say whose it is"));
    }
    const ownerOf = async (address: string) => (await repo.walletAt(conn, address))?.userId ?? null;
    let single = false;
    for (const other of others) {
      if ((await ownerOf(other.address)) !== input.by) continue;
      const may = await alone(ctx, input.by, input.by);
      if ("refusal" in may) throw new Refused(409, refusalWords("hypha.closeBesideYours", "Something of your own waits beside this one, so another steward decides about it"));
      single = true;
    }
    const owner = await ownerOf(move.address);
    const word = await enough(ctx, conn, move, { whose: null, by: input.by, why: reason });
    if (!word) return { move: (await repo.moveById(conn, move.id))!, owner, rest: false, alone: false, waits: true };
    await settlePart(conn, move, short, decimals, `Closed by a steward: ${reason}`);
    return { move, owner, rest: short < move.wei, alone: single || word.alone, waits: false };
  });
}

/** Whether this arrival is more than one steward may decide about alone. */
export async function takesTwo(db: Parameters<typeof repo.unitsByHandFrom>[0], move: Pick<repo.MoveRow, "slug" | "address" | "units">): Promise<boolean> {
  const over = cosignOver();
  return over > 0 && Math.max(move.units, await repo.unitsByHandFrom(db, move.slug, move.address)) > toLedgerUnits(move.slug, over);
}
