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
 *   sent home from a known wallet given back to that member here
 *   sent home from anywhere else  kept aside for a steward to assign
 *
 * THE SUM THAT MUST HOLD, in the chain's own count: what people hold on Hypha is
 * never more than what left the village and arrived. If it is, the token stops.
 * Less is fine: somebody destroyed theirs, or it is at the treasury.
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
import type { PoolConnection } from "mysql2/promise";
import { HYPHA_BRIDGE_ACCOUNT, HYPHA_DECIMALS, unitsToWei, weiToUnits } from "../../../shared/hyphaBridge";
import * as repo from "../../repos/hyphaBridge";
import { homeRow, keepHere } from "../../repos/hyphaHomes";
import { lockUserRowForUpdate } from "../../repos/users";
import { balanceOf, memberAccount, postTransferOn, tokenDef } from "../ledger";
import { refusalWords, sentences, type RefusalWords } from "../refuse";
import { formatUnits } from "../base-reads";
import { Refused, decide, inTransaction, isDead, otherChain, publish, readProposals, stillOpenFor, alone, type BridgeCtx, type Outcome } from "./bridge";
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
  | { result: "read"; toBlock: number; complete: boolean; arrived: number; home: number; unclaimed: number }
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

  // ── Sent back to somebody the village did not know ───────────────────────
  const unclaimed = await repo.movesLocked(conn, slug, "unclaimed");
  for (const t of sentOut) {
    const i = unclaimed.findIndex((r) => r.address === t.to && r.wei === t.wei);
    if (i >= 0) await repo.claimMove(conn, unclaimed.splice(i, 1)[0].id, "unclaimed", "refunded", { note: "Sent back on Hypha" });
  }

  // ── The sum ──────────────────────────────────────────────────────────────
  const owed = await owedOnHypha(conn, slug, decimals);
  if (span.circulating > owed) {
    if (accepted) {
      throw new Refused(409, refusalWords("hypha.stillOver", "More of this token is still held on Hypha than went there from here. It can start again once the extra is destroyed or sent to the treasury there"));
    }
    throw new Stop(overHeld(span.circulating, owed));
  }

  // ── Home ─────────────────────────────────────────────────────────────────
  const rows: Array<{ t: ChainTransfer; userId: string | null; units: number; note: RefusalWords | null }> = [];
  for (const t of arrivals) {
    if (await repo.moveBySourceLocked(conn, homeKey(chainId, t))) continue;
    const wallet = await repo.walletAt(conn, t.from);
    const { units, dust } = weiOrMany(t.wei, decimals);
    const note =
      units === null ? ASIDE.tooLarge
        : dust > ZERO ? ASIDE.fraction
          : !wallet ? ASIDE.unknownWallet
            : null;
    rows.push({ t, userId: note ? null : wallet!.userId, units: units ?? 0, note });
  }
  const sum = (list: Array<{ wei: bigint }>) => list.reduce((s, r) => s + r.wei, ZERO);
  const aside = sum(unclaimed) + sum(rows.filter((r) => !r.userId).map((r) => r.t));
  // What may be given back without touching what somebody else still holds there.
  const room = owed - span.circulating - aside;
  const fits = sum(rows.filter((r) => r.userId).map((r) => r.t)) <= room;

  let home = 0;
  for (const r of rows) {
    const userId = fits ? r.userId : null;
    const note = r.note ?? (userId ? null : ASIDE.unsure);
    const id = `hmv-${randomUUID()}`;
    await repo.insertMove(conn, {
      id, direction: "home", slug, userId, address: r.t.from, units: r.units, wei: r.t.wei,
      state: userId ? "released" : "unclaimed", txHash: r.t.txHash, logIndex: r.t.logIndex, sourceKey: homeKey(chainId, r.t), note: note?.error ?? null,
    });
    if (!userId) continue;
    await giveBack(conn, { slug, userId, units: r.units, moveId: id, key: homeKey(chainId, r.t) });
    home += 1;
  }
  await repo.setScanned(conn, slug, { block: span.toBlock, supply: span.supply, treasury: span.treasury });
  if (accepted) await repo.setLinkState(conn, slug, "linked", []);
  return { result: "read", toBlock: span.toBlock, complete: true, arrived: landed.length, home, unclaimed: rows.length - home };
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
  if (chainId === null) return { result: "unknown", why: "Base did not answer" };
  if (chainId !== link.chainId) return { result: "unknown", why: otherChain().error };
  const finalized = await ctx.chain.finalizedBlock();
  if (finalized === null || finalized < link.scanBlock) return { result: "unknown", why: "Base did not answer" };
  const got = await readSpan(ctx, link, finalized);
  if (typeof got === "number") return { result: "read", toBlock: got, complete: false, arrived: 0, home: 0, unclaimed: 0 };
  return got ?? { result: "unknown", why: "Base did not answer" };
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

/**
 * Lists follow their proposals: found, or proved unable to pass. A finished list
 * is looked at once more, and for as long as a second proposal stands open that
 * would make its lines again. Answers the ones seen for the first time.
 */
export async function settleLists(ctx: BridgeCtx, slug: string): Promise<string[]> {
  const link = await repo.linkRow(ctx.pool, slug);
  if (link?.state !== "linked") return [];
  for (const batch of await repo.openBatches(ctx.pool, slug)) {
    const found = await readProposals(ctx, link, batch);
    if (!found) continue;
    if (found.chosen) {
      if (found.chosen.id !== batch.proposalId) await publish(ctx.pool, slug, batch.id, found.chosen.id);
      continue;
    }
    if (batch.state !== "published" || !batch.proposalId) continue;
    const proposal = await ctx.chain.proposal(batch.proposalId);
    if (!proposal || !isDead(proposal)) continue;
    // Another proposal still carries some of these lines. They wait for it.
    if (found.carriedBy) continue;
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
}

/**
 * Every linked token, then its lists. Runs whatever the module, the mode and the
 * pause say: what has already crossed must always be able to finish.
 */
export async function runBridge(ctx: BridgeCtx): Promise<RunReport> {
  const report: RunReport = { tokens: [], stopped: [], again: [] };
  const links = (await repo.allLinks(ctx.pool)).filter((l) => l.state !== "pending");
  for (const link of links) {
    let outcome: VerifyOutcome;
    try {
      outcome = await verifyToken(ctx, link.slug);
      if (outcome.result === "read") report.again.push(...(await settleLists(ctx, link.slug)).map((proposalId) => ({ slug: link.slug, proposalId })));
    } catch (e: any) {
      console.error(`[hypha-bridge] ${link.slug}: ${String(e?.message ?? e)}`);
      outcome = { result: "unknown", why: "the reading failed, and the log says why" };
    }
    report.tokens.push({ slug: link.slug, outcome });
    if (outcome.result === "stopped" && link.state === "linked") report.stopped.push({ slug: link.slug, reason: outcome.reason });
    // A silent chain is silent for every token, and each question waits for its own timeout.
    if (outcome.result === "unknown" && outcome.why === "Base did not answer") break;
  }
  return report;
}

/**
 * Give an arrival nobody claimed to the member it belongs to. A steward's
 * decision with a reason, never one about themselves while another steward
 * could make it, and refused when it would take what others still hold.
 */
export async function assignUnclaimed(ctx: BridgeCtx, input: { id: string; userId: unknown; reason: unknown; by: string }): Promise<Outcome<{ move: repo.MoveRow; alone: boolean }>> {
  const userId = String(input.userId ?? "").trim();
  const reason = String(input.reason ?? "").trim();
  if (!userId) return { ok: false, status: 400, ...refusalWords("hypha.assignWho", "Say whose these tokens are") };
  if (reason.length < 3) return { ok: false, status: 400, ...refusalWords("hypha.assignWhy", "Say how you know they are theirs") };
  const may = await alone(ctx, input.by, userId);
  if ("refusal" in may) return { ok: false, status: 409, ...may.refusal };
  const seen = await repo.moveById(ctx.pool, input.id);
  if (!seen || seen.state !== "unclaimed") return { ok: false, status: 404, ...refusalWords("hypha.noSuchArrival", "There is no such arrival waiting") };
  if (seen.units <= 0) return { ok: false, status: 409, ...refusalWords("hypha.arrivalTooSmall", "That arrival is smaller than the least this token counts here, so there is nothing to give") };

  // Up to date first, so the sum below is about the same moment as the ledger.
  const now = await verifyToken(ctx, seen.slug);
  if (now.result === "stopped") return { ok: false, status: 409, ...refusalWords("hypha.arrivalStopped", "This token is stopped while the stewards look into it. Start it again first") };
  const link = await repo.linkRow(ctx.pool, seen.slug);
  if (now.result !== "read" || !now.complete || !link) return { ok: false, status: 503, ...refusalWords("hypha.chainSilent", "Base did not answer, so nothing was changed. Try again in a few minutes") };

  return decide(ctx.pool, async (conn) => {
    const held = await repo.linkLocked(conn, seen.slug);
    if (!(await lockUserRowForUpdate(conn, userId)).length) throw new Refused(404, refusalWords("common.noSuchMember", "no such member"));
    const move = await repo.moveLocked(conn, seen.id);
    if (held?.state !== "linked" || held.scanBlock !== link.scanBlock || move?.state !== "unclaimed") {
      throw new Refused(409, changedJustNow());
    }
    const decimals = tokenDef(move.slug)?.decimals ?? HYPHA_DECIMALS;
    if (unitsToWei(move.units, decimals) > (await owedOnHypha(conn, move.slug, decimals)) - (held.scanSupply - held.scanTreasury)) {
      throw new Refused(409, refusalWords("hypha.arrivalNotCovered", "Giving these out would take tokens other people still hold on Hypha"));
    }
    await repo.claimMove(conn, move.id, "unclaimed", "released", { userId, note: reason });
    await giveBack(conn, { slug: move.slug, userId, units: move.units, moveId: move.id, key: move.sourceKey });
    return { move: (await repo.moveById(conn, move.id))!, alone: may.alone };
  });
}
