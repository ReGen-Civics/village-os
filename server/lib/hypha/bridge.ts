/**
 * THE HYPHA BRIDGE: moving a village token to Hypha, and letting it come home.
 *
 * The village's ledger stays the truth about the village. A token that crosses
 * leaves the member's balance and sits in `sys:hypha-bridge` until it is back,
 * and that account can never go below zero, so more can never come home than
 * went out. The rules, in the order value meets them:
 *
 *   OUT   the member presses Move. Their balance goes down at once, and the
 *         move waits. They may cancel until a steward puts it on a list.
 *   LIST  a steward makes a list, publishes it on Hypha and the stewards vote
 *         there. Nothing here signs anything or holds a key.
 *   MINT  the verifier (bridgeVerify.ts) reads the chain and matches what was
 *         made there, line for line.
 *   HOME  a member sends the token to the space's treasury on Hypha, and the
 *         verifier gives it back here.
 *
 * ONE TRANSACTION PER CHANGE. The row and its posting commit together
 * (`postTransferOn`), so there is no gap between them to fall into.
 *
 * ONE LOCK. Everything that changes one token's crossings first locks that
 * token's row in `hypha_links`. A cancel and a steward's list, or two presses of
 * the same button, therefore happen one after the other.
 *
 * A CHAIN THAT DOES NOT ANSWER CHANGES NOTHING. Every read answers null for
 * that, and null is never a zero.
 */
import { createHash, randomUUID } from "crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import {
  BRIDGE_MODES,
  HYPHA_BRIDGE_ACCOUNT,
  HYPHA_DECIMALS,
  MAX_BATCH_LINES,
  batchCsv,
  cleanAddress,
  unitsToText,
  unitsToWei,
  type BridgeMode,
  type PreparedToken,
  type ProposalCheck,
} from "../../../shared/hyphaBridge";
import { retryLostRace } from "../../db/concurrency";
import * as repo from "../../repos/hyphaBridge";
import { dropWaitingFor, forgetHyphaPersonFor } from "../../repos/hyphaPeople";
import { lockUserRowForUpdate } from "../../repos/users";
import { lockLedgerAccounts, memberAccount, postTransferOn, tokenDef, type TokenDef } from "../ledger";
import { refusalWords, type RefusalWords } from "../refuse";
import { MODULE_VOUCHERS } from "../spending";
import { readGameStart } from "../gameStart";
import { boolVar, stringVar } from "../variables";
import { hyphaAddresses } from "./addresses";
import { createBridgeChain } from "./bridgeChain";
import type { BridgeChain, ProposalFacts } from "./bridgePort";
import { forgetHoldsOf, keepHere } from "../../repos/hyphaHomes";
import { isTokenHome, type TokenHome } from "../../../shared/hyphaHomes";
import { homeForNewTokens, loadTokenHomes, noticeDays } from "./homes";
import { couldReach, decodeMint, proposalDifferences, touchesToken } from "./proposalMatch";

export interface BridgeCtx {
  pool: Pool;
  chain: BridgeChain;
  /** Whether the Hypha module is on for the person asking. */
  moduleOn: boolean;
  /** Everybody who could do a steward's part, for what nobody does for themselves alone. Absent, and nobody does. */
  stewards?: () => Promise<string[]>;
}

export type Refusal = { ok: false; status: number } & RefusalWords;
export type Outcome<T> = ({ ok: true } & T) | Refusal;

/** A refusal found inside a transaction. Throwing it is what rolls the transaction back. */
export class Refused extends Error {
  constructor(readonly status: number, readonly words: RefusalWords) {
    super(words.error);
  }
}

/** One transaction, run again when it lost a race for a lock. Any throw rolls all of it back. */
export async function inTransaction<T>(pool: Pool, run: (conn: PoolConnection) => Promise<T>): Promise<T> {
  return retryLostRace(async () => {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const out = await run(conn);
      await conn.commit();
      return out;
    } catch (e) {
      try { await conn.rollback(); } catch { /* the connection is already gone */ }
      throw e;
    } finally {
      conn.release();
    }
  });
}

/** `inTransaction`, with a `Refused` handed back as an outcome. */
export async function decide<T extends object>(pool: Pool, run: (conn: PoolConnection) => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, ...(await inTransaction(pool, run)) };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, status: e.status, ...e.words };
    throw e;
  }
}

const no = (status: number, words: RefusalWords): Refusal => ({ ok: false, status, ...words });

/**
 * The member's row, locked. The id has to be the row's own, letter for letter:
 * the database finds a row whatever the case of what was typed, and the ledger,
 * and the rule that nobody acts for themselves, go by the exact id.
 */
export async function lockMember(conn: PoolConnection, userId: string): Promise<void> {
  const [row] = await lockUserRowForUpdate(conn, userId);
  if (!row || String(row.id) !== userId) throw new Refused(404, refusalWords("common.noSuchMember", "no such member"));
}

/**
 * What a steward does for themselves waits for another steward. In a village
 * with one there is nobody else to ask, so that one person may, and whoever
 * calls this writes down that they were alone.
 */
export async function alone(ctx: Pick<BridgeCtx, "stewards">, by: string, forUserId: string): Promise<{ alone: boolean } | { refusal: RefusalWords }> {
  if (by !== forUserId) return { alone: false };
  if (ctx.stewards && (await ctx.stewards()).every((id) => id === by)) return { alone: true };
  return { refusal: refusalWords("hypha.notForYourself", "This one is about you, so another steward does it") };
}

// ── The dials ───────────────────────────────────────────────────────────────

/** A value this build does not know is off. */
export function bridgeMode(): BridgeMode {
  const v = stringVar("hypha.bridge_mode");
  return (BRIDGE_MODES as readonly string[]).includes(v) ? (v as BridgeMode) : "off";
}
export const bridgePaused = (): boolean => boolVar("hypha.bridge_paused");

// ── Which tokens ────────────────────────────────────────────────────────────

/** Why this token can never cross, or null when it can. */
export function tokenRefusal(def: TokenDef | undefined): RefusalWords | null {
  if (!def) return refusalWords("hypha.noSuchToken", "There is no such token here");
  const name = def.name;
  if (def.governance !== "platform") return refusalWords("hypha.tokenLivesThere", "{name} already lives on Hypha and is only read here", { name });
  if (def.isExample) return refusalWords("hypha.tokenExample", "{name} is an example. Create your own token first", { name });
  if (def.kind === "recognition") return refusalWords("hypha.tokenRecognition", "{name} is recognition. It stays with the person it was given to", { name });
  if (def.kind !== "credit") return refusalWords("hypha.tokenKind", "Only a credit token can go to Hypha and come home. {name} is not one", { name });
  if (MODULE_VOUCHERS.has(def.slug)) return refusalWords("hypha.tokenVoucher", "{name} buys one thing from the village and stays here", { name });
  if (def.expiryPolicy) return refusalWords("hypha.tokenExpires", "{name} expires, so it stays here", { name });
  if (!def.active) return refusalWords("hypha.tokenInactive", "{name} is not in circulation right now", { name });
  if (!def.transferable) return refusalWords("hypha.tokenStaysPut", "{name} cannot be sent between members. Open sending in the token list first", { name });
  return null;
}

/** Hypha's own limits: a symbol of 2 to 10 capital letters, and a cap its records can hold. */
const SYMBOL = /^[A-Z]{2,10}$/;
const MOST_SUPPLY = 2_147_483_647;
const USUAL_SUPPLY = 1_000_000;

/** A symbol made out of the name, for a token created by something that did not ask for one. */
function symbolFrom(name: string, slug: string): string {
  const letters = `${name}${slug}`.normalize("NFD").toUpperCase().replace(/[^A-Z]/g, "");
  return letters.length >= 2 ? letters.slice(0, 5) : "TOKEN";
}

/**
 * What to choose on Hypha for a token being created here. Null when it stays in
 * the village: the module is off, its kind cannot cross, or that is the choice.
 * The choice is the person's, and the village's dial where they made none.
 */
export function preparedFor(
  body: { home?: unknown; villageOnly?: unknown; symbol?: unknown; maxSupply?: unknown } | undefined,
  token: { slug: string; name: string; kind: string },
  moduleOn: boolean,
): { prepared: PreparedToken | null; home: TokenHome } | RefusalWords {
  const dial = homeForNewTokens();
  const home = isTokenHome(body?.home) ? body.home : body?.villageOnly === true ? "village" : body?.villageOnly === false && dial === "village" ? "both" : dial;
  if (!moduleOn || home === "village" || token.kind !== "credit") return { prepared: null, home: "village" };
  const symbol = String(body?.symbol ?? "").trim() || symbolFrom(token.name, token.slug);
  const maxSupply = body?.maxSupply == null || body.maxSupply === "" ? USUAL_SUPPLY : Number(body.maxSupply);
  if (!SYMBOL.test(symbol)) return refusalWords("hypha.symbolShape", "A symbol on Hypha is 2 to 10 capital letters");
  if (!Number.isInteger(maxSupply) || maxSupply < 1 || maxSupply > MOST_SUPPLY) {
    return refusalWords("hypha.supplyShape", "The most that may exist on Hypha is a whole number from 1 to 2147483647. Hypha reads 0 as no limit");
  }
  return { prepared: { name: token.name, symbol, maxSupply }, home };
}

/** Record that a token made here is also to be made on Hypha. */
export const planOnHypha = (pool: Pool, slug: string, prepared: PreparedToken, home: TokenHome = "both"): Promise<void> => repo.savePendingLink(pool, slug, prepared, home);

// ── Out ─────────────────────────────────────────────────────────────────────

/** Why nobody can start a move right now, before any token or person is named. */
export function doorRefusal(moduleOn: boolean): RefusalWords | null {
  if (!moduleOn || bridgeMode() === "off") return refusalWords("hypha.bridgeClosed", "Moving to Hypha is closed in this village just now");
  if (bridgePaused()) return refusalWords("hypha.bridgePaused", "New moves to Hypha are paused");
  if (bridgeMode() !== "live") return refusalWords("hypha.bridgeShadow", "The stewards are still testing the bridge, so nothing moves yet");
  return null;
}

/** Why this token cannot leave right now, or null when it can. */
export function leaveRefusal(ctx: Pick<BridgeCtx, "moduleOn">, link: repo.LinkRow | null, def: TokenDef | undefined): RefusalWords | null {
  const door = doorRefusal(ctx.moduleOn);
  if (door) return door;
  const name = def?.name ?? link?.slug ?? "";
  if (!link || link.state === "pending" || !link.contract || !link.bridgeAddress) return refusalWords("hypha.notLinked", "{name} is not on Hypha yet", { name });
  if (link.state === "quarantined") return refusalWords("hypha.tokenStopped", "{name} is stopped while the stewards look into it. Nothing is lost", { name });
  const token = tokenRefusal(def);
  if (token) return token;
  if (!link.canMove) return refusalWords("hypha.movesNotOpen", "The stewards have not opened {name} for moving", { name });
  return null;
}

const NONCE = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Press Move. The same ask pressed twice, or arriving twice at once, is one
 * move: the nonce makes one `source_key`, and the second finds the first's row.
 * Sending their own tokens to a wallet says that it is theirs, as pressing so does.
 */
export async function requestMove(
  ctx: BridgeCtx,
  input: { userId: string; slug: string; units: unknown; nonce: unknown },
): Promise<Outcome<{ move: repo.MoveRow; again: boolean }>> {
  const units = typeof input.units === "number" ? input.units : Number.NaN;
  const nonce = String(input.nonce ?? "");
  if (!Number.isSafeInteger(units) || units <= 0) return no(400, refusalWords("hypha.moveAmount", "Say how much to move, as an amount above zero"));
  if (!NONCE.test(nonce)) return no(400, refusalWords("hypha.moveNonce", "This move came without its own number, so nothing was done. Load the page again"));
  const slug = input.slug;
  const def = tokenDef(slug);
  const name = def?.name ?? slug;
  const sourceKey = `out:${input.userId}:${nonce}`;
  const account = memberAccount(input.userId);

  let spoke = false;
  const out = await decide(ctx.pool, async (conn) => {
    const link = await repo.linkLocked(conn, slug);
    const before = await repo.moveBySourceLocked(conn, sourceKey);
    if (before) {
      if (before.sourceKey !== sourceKey || before.slug !== slug || before.units !== units) {
        throw new Refused(409, refusalWords("hypha.moveNonceUsed", "That ask was already used for another move. Load the page again"));
      }
      return { move: before, again: true };
    }
    const closed = leaveRefusal(ctx, link, def);
    if (closed || !link || !def) throw new Refused(409, closed ?? refusalWords("hypha.noSuchToken", "There is no such token here"));

    // The person's row next: a change of wallet waits on the same one.
    await lockMember(conn, input.userId);
    await lockLedgerAccounts(conn, account, HYPHA_BRIDGE_ACCOUNT);
    const wallet = await repo.activeWallet(conn, input.userId);
    if (!wallet) throw new Refused(409, refusalWords("hypha.noWallet", "Ask a steward to link your Hypha wallet first"));
    if (wallet.address === link.bridgeAddress) throw new Refused(409, refusalWords("hypha.walletIsTreasury", "That address is the village's own on Hypha"));
    if (await repo.openOutCount(conn, input.userId, slug)) {
      throw new Refused(409, refusalWords("hypha.moveOpen", "You already have a move of {name} on its way. Wait for it, or cancel it first", { name }));
    }

    const id = await takeOut(conn, { def, userId: input.userId, address: wallet.address, units, sourceKey, note: null });
    // The ledger's own sentence names accounts by their internal ids, so a member reads this one.
    if (!id) throw new Refused(409, refusalWords("hypha.notEnough", "You do not hold that much {name} free to move", { name }));
    spoke = !wallet.spoken;
    if (spoke) await repo.speakForWallet(conn, wallet.id);
    return { move: (await repo.moveById(conn, id))!, again: false };
  });
  if (out.ok && spoke) await loadTokenHomes(ctx.pool);
  return out;
}

/**
 * The row and its posting, for a member's press and for the job that sends on
 * what lives on Hypha. Null when the ledger said no: throw, so the row goes too.
 */
export async function takeOut(
  conn: PoolConnection,
  m: { def: TokenDef; userId: string; address: string; units: number; sourceKey: string; note: string | null },
): Promise<string | null> {
  const id = `hmv-${randomUUID()}`;
  await repo.insertMove(conn, {
    id, direction: "out", slug: m.def.slug, userId: m.userId, address: m.address, units: m.units,
    wei: unitsToWei(m.units, m.def.decimals), state: "held", txHash: null, logIndex: null, sourceKey: m.sourceKey, note: m.note,
  });
  const posted = await postTransferOn(conn, {
    from: memberAccount(m.userId),
    to: HYPHA_BRIDGE_ACCOUNT,
    tokenType: m.def.slug,
    // ALREADY MINOR: the wire, the row and the ledger all count in the token's smallest unit.
    amount: m.units,
    source: "hypha_out",
    sourceRef: id,
    description: "Moved to Hypha",
    idempotencyKey: `hypha_out:${id}`,
  });
  return posted.ok ? id : null;
}

/** Give a waiting move back: the opposite posting, in the transaction that moved the row. */
async function refundHeld(conn: PoolConnection, move: repo.MoveRow, note: string): Promise<boolean> {
  if (!(await repo.claimMove(conn, move.id, "held", "refunded", { note }))) return false;
  const back = await postTransferOn(conn, {
    from: HYPHA_BRIDGE_ACCOUNT,
    to: memberAccount(String(move.userId)),
    tokenType: move.slug,
    // ALREADY MINOR, off the row the move wrote.
    amount: move.units,
    source: "hypha_out_refund",
    sourceRef: move.id,
    description: "Move to Hypha cancelled, tokens back",
    idempotencyKey: `hypha_out_refund:${move.id}`,
  });
  if (!back.ok) throw new Error(`hypha bridge: ${move.id} could not be given back: ${back.error}`);
  return true;
}

/** How long giving a move back waits for the chain. */
const LOOK_MS = 4_000;

/**
 * Whether Hypha shows this member's wallet was given any of this token since
 * the village last read it, or still can be by a proposal that is open. Asked
 * before a move is given back, so nobody has the same tokens in both places.
 *
 * READ UP TO THE NEWEST BLOCK, settled or not. Saying "wait" over a block that is
 * undone later costs a minute, and a balance given back over one that settles
 * costs everybody the token. Any amount counts, made new or paid out of the
 * treasury: nothing was listed for a move that still waits here.
 *
 *   made     something is there
 *   carried  nothing is, and an open proposal names the token and the wallet
 *   clear    the whole stretch was read, and neither is so
 *   unread   the chain is answering, and not with the whole of it
 *   silent   the chain says nothing at all. That alone keeps nobody's tokens from them
 */
type Look = { found: "made" | "clear" | "unread" | "silent" } | { found: "carried"; id: string };
async function lookForMade(chain: BridgeChain, link: repo.LinkRow | null, address: string): Promise<Look> {
  if (link?.state !== "linked" || !link.contract) return { found: "clear" };
  const { contract, spaceId } = link;
  let heard = false;
  const hear = async <T>(ask: () => Promise<T | null>): Promise<T | null> => {
    try {
      const said = await ask();
      if (said !== null) heard = true;
      return said;
    } catch {
      return null;
    }
  };
  const short = (): Look => ({ found: heard ? "unread" : "silent" });
  const look = async (): Promise<Look> => {
    const [chainId, top] = [await hear(() => chain.chainId()), await hear(() => chain.latestBlock())];
    if (chainId !== link.chainId || top === null || top < link.scanBlock) return short();
    for (let at = link.scanBlock; at < top; at += 2_000) {
      const got = await hear(() => chain.transfers(contract, at + 1, Math.min(at + 2_000, top), true));
      if (!got) return short();
      if (got.some((t) => t.to === address && t.wei > BigInt(0) && (BigInt(t.from) === BigInt(0) || t.from === link.bridgeAddress))) return { found: "made" };
    }
    const open = spaceId === null ? [] : await hear(() => chain.proposalsSince(spaceId, longestBefore(link.scanBlock), true));
    if (!open) return short();
    const carrier = open.find((p) => !p.executed && !isDead(p) && couldReach(p.calls, contract, address));
    return carrier ? { found: "carried", id: carrier.id } : { found: "clear" };
  };
  let timer: NodeJS.Timeout;
  const late = new Promise<Look>((resolve) => { timer = setTimeout(() => resolve(short()), LOOK_MS); });
  return Promise.race([look(), late]).finally(() => clearTimeout(timer));
}

/**
 * Cancel a move that no steward has listed. Open whatever the module, the mode
 * or the pause says: it only gives back. It gives nothing back while the token
 * is stopped, or once Hypha shows the tokens were made there, or while an open
 * proposal there can still make them, or while the chain answers and has not said:
 * until somebody knows, nobody can say they are not in both places.
 */
export async function cancelMove(ctx: BridgeCtx, input: { userId: string; id: string }): Promise<Outcome<{ move: repo.MoveRow }>> {
  const seen = await repo.moveById(ctx.pool, input.id);
  if (!seen || seen.direction !== "out" || seen.userId !== input.userId) return no(404, refusalWords("hypha.noSuchMove", "You have no such move"));
  const look: Look = seen.state === "held" ? await lookForMade(ctx.chain, await repo.linkRow(ctx.pool, seen.slug), seen.address) : { found: "clear" };
  if (look.found === "made") return no(409, cancelWaits());
  if (look.found === "carried") {
    return no(409, refusalWords("hypha.cancelCarried", "Proposal {id} on Hypha can still bring these tokens to your wallet there, so this move cannot be cancelled yet. Once that proposal is withdrawn or has run out, you can cancel", { id: look.id }));
  }
  if (look.found === "unread") return no(409, refusalWords("hypha.cancelAgain", "The village has not read all of Hypha yet, so it cannot say whether these tokens were made there. Nothing is lost. Try again in a few minutes"));
  return decide(ctx.pool, async (conn) => {
    const link = await repo.linkLocked(conn, seen.slug);
    const move = await repo.moveLocked(conn, seen.id);
    if (move?.state === "listed" && !move.batchId) {
      throw new Refused(409, refusalWords("hypha.moveBeingMade", "The village's own contract is making that move on Hypha now, so it can no longer be cancelled"));
    }
    if (!move || move.state !== "held") {
      throw new Refused(409, refusalWords("hypha.moveTooLate", "That move can no longer be cancelled. It is on a list, or already finished"));
    }
    // A stopped token may be stopped because of this very line, listed or not, so it waits for the stewards.
    if (link?.state === "quarantined") throw new Refused(409, cancelWaits());
    await refundHeld(conn, move, "Cancelled by the member");
    // A token that lives on Hypha would be sent on again at once. They said no, so it stays until they say otherwise.
    if (link?.home === "hypha") await keepHere(conn, input.userId, seen.slug, "cancelled");
    return { move: (await repo.moveById(conn, move.id))! };
  });
}

const cancelWaits = () => refusalWords("hypha.cancelWaits", "The stewards have to look at that token on Hypha before this move can be cancelled. Nothing is lost");

// ── A member leaves ─────────────────────────────────────────────────────────

/** Moves that have left here and not arrived there. They must land or come back before a balance is settled. */
export const openMovesOf = (pool: Pool, userId: string): Promise<number> => repo.openOutCount(pool, userId);

/**
 * Waiting moves go back, then the member's addresses go. Safe to run again.
 *
 * A move stays where it is for every reason `cancelMove` gives: its token is
 * stopped, Hypha shows that it was made there or an open proposal still can, or
 * the chain answers and has not said. Everything else about them is forgotten all the same. Answers those
 * tokens: while there is one the erasure is not finished, and asks again later.
 */
export async function forgetHyphaBridgeFor(pool: Pool, userId: string, chain: BridgeChain = createBridgeChain(hyphaAddresses)): Promise<string[]> {
  const waits = new Set<string>();
  for (const held of await repo.heldMovesOf(pool, userId)) {
    if (["made", "carried", "unread"].includes((await lookForMade(chain, await repo.linkRow(pool, held.slug), held.address)).found)) {
      waits.add(held.slug);
      continue;
    }
    await inTransaction(pool, async (conn) => {
      const link = await repo.linkLocked(conn, held.slug);
      const move = await repo.moveLocked(conn, held.id);
      if (move?.state !== "held") return;
      if (link?.state === "quarantined") waits.add(held.slug);
      else await refundHeld(conn, move, "Given back when the member left");
    });
  }
  await repo.forgetAddressesOf(pool, userId);
  await forgetHoldsOf(pool, userId);
  await forgetHyphaPersonFor(pool, userId);
  await loadTokenHomes(pool);
  return Array.from(waits);
}

/** What the module switch asks: nothing may be between the two places when it goes off. */
export async function hyphaBridgeOpenState(pool: Pool): Promise<{ count: number; description: string }> {
  const n = (await repo.openOutRows(pool)).reduce((sum, r) => sum + r.n, 0);
  return { count: n, description: `${n} move(s) to Hypha still on the way. Each is cancelled by the member, or arrives there` };
}

// ── Lists ───────────────────────────────────────────────────────────────────

const shortId = (prefix: string) => `${prefix}-${randomUUID()}`;
const noAnswer = () => refusalWords("hypha.chainSilent", "Base did not answer, so nothing was changed. Try again in a few minutes");

/** Up to fifty waiting moves, oldest first, on one list. One open list per token. */
export async function makeList(ctx: BridgeCtx, input: { slug: string; by: string }): Promise<Outcome<{ id: string }>> {
  const def = tokenDef(input.slug);
  const door = doorRefusal(ctx.moduleOn);
  if (door) return no(409, door);
  const [chainId, block] = [await ctx.chain.chainId(), await ctx.chain.finalizedBlock()];
  if (chainId === null || block === null || !def) return no(503, noAnswer());
  const name = def.name;

  return decide(ctx.pool, async (conn) => {
    const link = await repo.linkLocked(conn, input.slug);
    if (!link || link.state === "pending") throw new Refused(409, refusalWords("hypha.notLinked", "{name} is not on Hypha yet", { name }));
    if (link.state !== "linked") throw new Refused(409, refusalWords("hypha.tokenStopped", "{name} is stopped while the stewards look into it. Nothing is lost", { name }));
    if (link.chainId !== chainId) throw new Refused(409, otherChain());
    if ((await repo.openBatches(conn, link.slug)).length) {
      throw new Refused(409, refusalWords("hypha.listOpen", "There is already an open list for {name}. Finish that one first", { name }));
    }
    const rows = await repo.movesLocked(conn, link.slug, "held", MAX_BATCH_LINES);
    if (!rows.length) throw new Refused(409, refusalWords("hypha.nothingWaiting", "Nobody is waiting to move {name}", { name }));
    const id = shortId("hbt");
    const csv = batchCsv(rows.map((r) => ({ address: r.address, amount: unitsToText(r.units, def.decimals) })));
    await repo.insertBatch(
      conn,
      {
        id, slug: link.slug, fromBlock: block, lineCount: rows.length, totalUnits: rows.reduce((s, r) => s + r.units, 0),
        digest: createHash("sha256").update(csv).digest("hex"), madeBy: input.by,
      },
      rows.map((r) => r.id),
    );
    return { id };
  });
}

/** Nothing can come of a proposal any more. `executed` always wins: Hypha can mark one that has run as expired. */
export const isDead = (p: ProposalFacts): boolean => !p.executed && (p.expired || p.withdrawn);

/** No proposal on Hypha can be voted on for longer than this, so an older one can never pass: thirty days of Base. */
const LONGEST_VOTE = 30 * 24 * 60 * 30;
const longestBefore = (block: number): number => Math.max(0, block - LONGEST_VOTE);

/** The mints of this token that a proposal would make. */
const mintsIn = (p: ProposalFacts, contract: string) => p.calls.filter((c) => c.target.toLowerCase() === contract).flatMap((c) => decodeMint(c.data) ?? []);

/**
 * What the space's proposals say about one list. Null when the chain did not answer.
 *
 * ONLY WHAT STILL WAITS IS COMPARED. Once a line has arrived, a proposal that
 * makes it again is a difference, though it is the list as it was first made. And
 * every open proposal that could bring one of the waiting lines is named beside
 * the answer, however long before this list it was opened.
 */
export async function readProposals(ctx: BridgeCtx, link: repo.LinkRow, batch: repo.BatchRow): Promise<{ chosen: ProposalFacts | null; check: ProposalCheck } | null> {
  if (!link.contract || !link.spaceId) return null;
  const long = await ctx.chain.proposalsSince(link.spaceId, longestBefore(batch.fromBlock));
  const facts = long && (await ctx.chain.proposalsSince(link.spaceId, batch.fromBlock));
  if (!long || !facts) return null;
  const others = await repo.proposalsOfOtherBatches(ctx.pool, batch.slug, batch.id);
  const moves = await repo.movesOfBatch(ctx.pool, batch.id);
  const waiting = moves.filter((m) => m.state === "listed");
  const arrived = moves.filter((m) => m.state === "confirmed");
  const contract = link.contract;
  const alive = facts
    .filter((p) => !others.has(p.id) && !isDead(p) && touchesToken(p.calls, contract))
    .map((p) => ({ p, problems: proposalDifferences(p.calls, contract, waiting, arrived) }));

  const same = alive.filter((a) => a.problems.length === 0);
  const chosen = same.find((a) => a.p.executed) ?? same.at(-1) ?? null;
  const open = alive.filter((a) => !a.p.executed && a !== chosen);
  const differs = chosen ? null : (open.at(-1) ?? null);
  const warnings = open
    .filter((a) => a !== differs)
    .map((a) =>
      a.problems.length === 0
        ? refusalWords("hypha.proposalTwice", "Proposal {id} makes this same list again. Vote for one of them only, or the tokens are made twice.", { id: a.p.id })
        : refusalWords("hypha.proposalAlsoOpen", "Proposal {id} on Hypha is open and also uses this token. Read it before you vote.", { id: a.p.id }),
    );
  const named = new Set(facts.map((p) => p.id));
  for (const p of long) {
    if (named.has(p.id) || p.executed || isDead(p) || !waiting.some((m) => couldReach(p.calls, contract, m.address))) continue;
    warnings.push(refusalWords("hypha.proposalOlderOpen", "Proposal {id} on Hypha was opened before this list and is still open. It can bring this token to somebody on the list as well, so withdraw it there or let it run out before you vote for this one.", { id: p.id }));
  }
  if (chosen) return { chosen: chosen.p, check: { result: "matches", proposalId: chosen.p.id, warnings } };
  if (differs) return { chosen: null, check: { result: "differs", proposalId: differs.p.id, problems: differs.problems, warnings } };
  return { chosen: null, check: { result: "not_found", warnings } };
}

/**
 * The proposal that can still put some of this token into the wallet of a line
 * that waits on this list. Null when the chain did not answer.
 *
 * A line may not go back to waiting while there is one. What kind of call it is
 * makes no difference, and neither does the list it was made for, or whether it
 * was opened before this list was: while it can pass and names the wallet, the
 * line stays. Read up to the newest block, because this is only a reason to hold
 * the line. One that has run and made exactly the line counts too, until the
 * village has read it.
 */
export async function carrierOf(ctx: BridgeCtx, link: repo.LinkRow, batch: repo.BatchRow): Promise<{ id: string | null } | null> {
  if (!link.contract || !link.spaceId) return null;
  const contract = link.contract;
  const open = await ctx.chain.proposalsSince(link.spaceId, longestBefore(batch.fromBlock), true);
  const since = open && (await ctx.chain.proposalsSince(link.spaceId, batch.fromBlock));
  if (!open || !since) return null;
  const others = await repo.proposalsOfOtherBatches(ctx.pool, batch.slug, batch.id);
  const waiting = (await repo.movesOfBatch(ctx.pool, batch.id)).filter((m) => m.state === "listed");
  const can = open.find((p) => !p.executed && !isDead(p) && waiting.some((m) => couldReach(p.calls, contract, m.address)));
  const has = since.find((p) => p.executed && !others.has(p.id) && mintsIn(p, contract).some((c) => waiting.some((m) => m.address === c.address && m.wei === c.wei)));
  return { id: (can ?? has)?.id ?? null };
}

/**
 * Proposals still open that would bring a line of this finished list once more,
 * made new or paid out of the treasury. Null when the chain did not answer. One
 * that another list of ours is, is that list's own business. This list's own
 * proposal counts while it is open: then something else made the line.
 */
export async function stillOpenFor(ctx: BridgeCtx, link: repo.LinkRow, batch: repo.BatchRow): Promise<string[] | null> {
  if (!link.contract || !link.spaceId) return null;
  const facts = await ctx.chain.proposalsSince(link.spaceId, longestBefore(batch.fromBlock));
  if (!facts) return null;
  const others = await repo.proposalsOfOtherBatches(ctx.pool, batch.slug, batch.id);
  const made = await repo.movesOfBatch(ctx.pool, batch.id);
  return facts
    .filter((p) => !others.has(p.id) && !p.executed && !isDead(p))
    .filter((p) => made.some((m) => m.address && couldReach(p.calls, link.contract!, m.address, m.wei)))
    .map((p) => p.id);
}

export const otherChain = () => refusalWords("hypha.otherChain", "The Base address this village reads from answers for another chain. Nothing was changed");

/** Look at Hypha for one list, and keep what was found. */
export async function checkList(ctx: BridgeCtx, id: string): Promise<Outcome<{ check: ProposalCheck }>> {
  const batch = await repo.batchById(ctx.pool, id);
  const link = batch && (await repo.linkRow(ctx.pool, batch.slug));
  if (!batch || !link) return no(404, refusalWords("hypha.noSuchList", "There is no such list"));
  if (batch.state !== "listed" && batch.state !== "published") return no(409, refusalWords("hypha.listFinished", "That list is already finished"));
  if ((await ctx.chain.chainId()) !== link.chainId) return { ok: true, check: { result: "unknown" } };
  const found = await readProposals(ctx, link, batch);
  if (!found) return { ok: true, check: { result: "unknown" } };
  if (found.chosen) await publish(ctx.pool, batch.slug, batch.id, found.chosen.id);
  await repo.saveBatchCheck(ctx.pool, id, found.check);
  return { ok: true, check: found.check };
}

export const publish = (pool: Pool, slug: string, batchId: string, proposalId: string): Promise<void> =>
  inTransaction(pool, async (conn) => {
    await repo.linkLocked(conn, slug);
    await repo.setBatchPublished(conn, batchId, proposalId);
  });

/**
 * Close a list nobody published. The chain is asked first, and a silent chain
 * closes nothing: lines go back to people only when no open proposal can reach the
 * wallet of any of them (`carrierOf`).
 */
export async function closeList(ctx: BridgeCtx, input: { id: string; confirm: unknown }): Promise<Outcome<{ returned: number }>> {
  if (String(input.confirm ?? "").trim().toLowerCase() !== "close") {
    return no(400, refusalWords("hypha.typeClose", "Type close to say this list was never published on Hypha"));
  }
  const batch = await repo.batchById(ctx.pool, input.id);
  const link = batch && (await repo.linkRow(ctx.pool, batch.slug));
  if (!batch || !link) return no(404, refusalWords("hypha.noSuchList", "There is no such list"));
  if (batch.state !== "listed") {
    return no(409, batch.state === "published" ? onHypha(batch.proposalId ?? "") : refusalWords("hypha.listFinished", "That list is already finished"));
  }
  const chainId = await ctx.chain.chainId();
  if (chainId === null) return no(503, noAnswer());
  if (chainId !== link.chainId) return no(409, otherChain());
  const found = await readProposals(ctx, link, batch);
  if (!found) return no(503, noAnswer());
  if (found.chosen) {
    await publish(ctx.pool, batch.slug, batch.id, found.chosen.id);
    return no(409, onHypha(found.chosen.id));
  }
  const carrier = await carrierOf(ctx, link, batch);
  if (!carrier) return no(503, noAnswer());
  if (carrier.id) {
    return no(409, refusalWords("hypha.listCarried", "Proposal {id} on Hypha can still make or pay tokens to somebody on this list. Withdraw it there, or let it run out, and then close the list", { id: carrier.id }));
  }
  return decide(ctx.pool, async (conn) => {
    const now = await repo.linkLocked(conn, batch.slug);
    const row = await repo.batchLocked(conn, batch.id);
    if (now?.state !== "linked") {
      throw new Refused(409, refusalWords("hypha.listStopped", "This token is stopped while the stewards look into it, so its list stays as it is"));
    }
    if (row?.state !== "listed") throw new Refused(409, refusalWords("hypha.listMoved", "That list changed a moment ago. Look at it again"));
    return { returned: await repo.killBatch(conn, batch.id, "Closed by a steward: never published on Hypha") };
  });
}

const onHypha = (id: string) =>
  refusalWords("hypha.listPublished", "This list is on Hypha as proposal {id}. It ends when that proposal passes, runs out or is withdrawn", { id });

// ── Linking a token ─────────────────────────────────────────────────────────

/**
 * Tie a village token to its contract on Hypha. Everything about the contract is
 * read from the chain, and the address tokens come home to is the space's own
 * treasury, read from both the contract and the space. Nobody types it.
 *
 * AFTER THE START, ONLY THE VILLAGE'S OWN SPACE. Who votes in the space decides
 * what is made there, so which one it is is the village's vote
 * (`hypha.space_id`, closed to admins in ../launchDoors.ts), and no link names
 * another.
 */
export async function linkToken(ctx: BridgeCtx, input: { slug: string; contract: unknown; spaceId: unknown; by: string }): Promise<Outcome<{ slug: string }>> {
  if (!ctx.moduleOn) return no(409, refusalWords("hypha.moduleOff", "Turn the Hypha module on first"));
  const def = tokenDef(input.slug);
  const refused = tokenRefusal(def);
  if (refused || !def) return no(409, refused ?? refusalWords("hypha.noSuchToken", "There is no such token here"));
  const name = def.name;
  const contract = cleanAddress(input.contract);
  if (!contract) return no(400, refusalWords("hypha.contractShape", "That is not a contract address. It is 0x and 40 letters and numbers"));
  const ours = stringVar("hypha.space_id").trim();
  const typed = String(input.spaceId ?? "").trim();
  if ((await readGameStart(ctx.pool)).started) {
    if (!ours) return no(409, refusalWords("hypha.spaceNotChosen", "This village has not said which space on Hypha is its own. Since the Game started, its vote says so. Then link the token"));
    if (typed && typed !== ours) return no(409, refusalWords("hypha.spaceIsTheVillages", "Since the Game started, a token is linked only to the village's own space on Hypha, number {spaceId}. Another space takes the village's vote", { spaceId: ours }));
  }
  const spaceId = typed || ours;
  if (!/^[1-9][0-9]{0,29}$/.test(spaceId)) return no(400, refusalWords("hypha.spaceShape", "Give your space's number on Hypha, in digits"));

  const chainId = await ctx.chain.chainId();
  const block = chainId === null ? null : await ctx.chain.finalizedBlock();
  const facts = block === null ? null : await ctx.chain.tokenFacts(contract);
  const treasury = facts === null ? null : cleanAddress(await ctx.chain.spaceExecutor(spaceId));
  const supply = treasury === null || block === null ? null : await ctx.chain.supply(contract, block);
  if (chainId === null || block === null || !facts || !treasury || supply === null) {
    return no(503, refusalWords("hypha.contractSilent", "Base did not answer for that contract and space, so nothing was linked. Check both, and try again in a few minutes"));
  }
  if (facts.spaceId !== spaceId || cleanAddress(facts.executor) !== treasury) {
    return no(409, refusalWords("hypha.contractOtherSpace", "That contract does not belong to space {spaceId}", { spaceId }));
  }
  // The kind first: the others say they can be sent, and mean something else by it.
  if (!facts.regular) {
    return no(409, refusalWords("hypha.contractOtherKind", "That is not one of Hypha's ordinary tokens, so it could not come home whole. Make it there as Community Currency and give that address"));
  }
  if (facts.decimals !== HYPHA_DECIMALS) return no(409, refusalWords("hypha.contractDecimals", "That contract does not count the way Hypha's tokens do"));
  if (!facts.transferable) {
    return no(409, refusalWords("hypha.contractNotTransferable", "On Hypha, turn Transferable on and Advanced Transfer Controls off for this token. Holders could not send it home"));
  }
  if (facts.autoMinting) {
    return no(409, refusalWords("hypha.contractAutoMints", "On Hypha, turn Proposal Auto-Minting off for this token. It can make tokens nobody listed here"));
  }
  if (facts.credit) {
    return no(409, refusalWords("hypha.contractCredit", "On Hypha, turn Mutual Credit off for this token. It can make tokens nobody listed here"));
  }
  if (facts.selling) {
    return no(409, refusalWords("hypha.contractSelling", "On Hypha, end the sale of this token. A sale makes tokens nobody listed here"));
  }
  if (facts.totalSupply !== BigInt(0) || supply !== BigInt(0)) {
    return no(409, refusalWords("hypha.contractHasSupply", "Some of that token already exists on Hypha. Only a new one that nobody holds can be linked"));
  }

  const out = await decide(ctx.pool, async (conn) => {
    await repo.ensureLinkRow(conn, def.slug);
    const link = await repo.linkLocked(conn, def.slug);
    if (link && link.state !== "pending" && (await repo.countMovesOf(conn, def.slug))) {
      throw new Refused(409, refusalWords("hypha.linkInUse", "{name} has already crossed with the contract it has. That contract stays", { name }));
    }
    const taken = (await repo.allLinks(conn)).find((l) => l.contract === contract && l.slug !== def.slug);
    if (taken) throw new Refused(409, refusalWords("hypha.contractTaken", "Another token here already uses that contract"));
    if (await repo.walletAt(conn, treasury)) {
      throw new Refused(409, refusalWords("hypha.treasuryIsWallet", "A member's wallet is recorded at that space's own address. Put that right first"));
    }
    await repo.saveLinked(conn, {
      slug: def.slug, contract, chainId, spaceId, bridgeAddress: treasury, decimals: facts.decimals, scanBlock: block, by: input.by,
    });
    return { slug: def.slug };
  });
  if (out.ok) await loadTokenHomes(ctx.pool);
  return out;
}

/** Open or close members' moves of one token. What is already on its way, and on its way home, is untouched. */
export async function allowMoves(ctx: BridgeCtx, input: { slug: string; canMove: boolean }): Promise<Outcome<{ canMove: boolean }>> {
  if (input.canMove && !ctx.moduleOn) return no(409, refusalWords("hypha.moduleOff", "Turn the Hypha module on first"));
  const refused = input.canMove ? tokenRefusal(tokenDef(input.slug)) : null;
  if (refused) return no(409, refused);
  return decide(ctx.pool, async (conn) => {
    const link = await repo.linkLocked(conn, input.slug);
    if (!link || link.state === "pending") throw new Refused(409, refusalWords("hypha.linkFirst", "Link that token to its contract on Hypha first"));
    // Opening this on a token that lives on Hypha would start every balance moving, and closing it would leave them nowhere to go.
    const name = tokenDef(input.slug)?.name ?? input.slug;
    if (link.home === "hypha") throw new Refused(409, refusalWords("hypha.homeDecides", "{name} lives on Hypha, so its moves follow that choice. Change where it lives, or pause the bridge", { name }));
    if (link.home === "village" && input.canMove) throw new Refused(409, refusalWords("hypha.homeIsVillage", "{name} lives in the village only. Choose both places for it first", { name }));
    await repo.setCanMove(conn, link.slug, input.canMove);
    return { canMove: input.canMove };
  });
}

// ── Whose wallet ────────────────────────────────────────────────────────────

/**
 * Record a member's address. An address belongs to one member for good, so an
 * earlier wallet of theirs still brings tokens home to them, and nobody else can
 * ever be given it.
 *
 * A STEWARD FILLS AN EMPTY PLACE AND NOTHING MORE. Where a member's tokens go is
 * the member's to say. Until they have said the wallet is theirs, nothing goes to
 * it by itself and nothing from it is paid out by itself. Once they have a wallet,
 * only they change it or stop using it, on their own profile, whatever anybody was
 * told. `freeWallet` is the one way out for a link that was wrong.
 */
export async function linkWallet(
  ctx: BridgeCtx,
  input: { userId: string; address: unknown; confirmAddress: unknown; by: string },
): Promise<Outcome<{ address: string; alone: boolean; changed: boolean }>> {
  const address = cleanAddress(input.address);
  if (!address) return no(400, refusalWords("hypha.walletShape", "That is not a wallet address. It is 0x and 40 letters and numbers"));
  if (cleanAddress(input.confirmAddress) !== address) return no(400, refusalWords("hypha.walletTwice", "The two addresses differ. Type the same one twice"));
  const may = await alone(ctx, input.by, input.userId);
  if ("refusal" in may) return no(409, may.refusal);
  const out = await decide(ctx.pool, async (conn) => {
    await lockMember(conn, input.userId);
    const has = await repo.activeWallet(conn, input.userId);
    if (has && has.address !== address) {
      throw new Refused(409, refusalWords("hypha.walletTheirs", "They already have a wallet linked, and only they can change it. They do that on their own profile"));
    }
    const changed = await recordWallet(conn, { userId: input.userId, address, by: input.by, word: "steward" });
    return { address, alone: may.alone, changed };
  });
  if (out.ok) await loadTokenHomes(ctx.pool);
  return out;
}

/** Who says this wallet is the member's: a steward alone, the member with a steward's yes, or Hypha when they signed in there. */
export type WalletWord = "steward" | "member" | "hypha";

/**
 * The same, inside a caller's own transaction (people.ts: the member asked and a steward confirmed, or the member
 * signed in to Hypha), which is the member's own word, so it may take the place of the wallet they had. True when
 * something changed. Throws `Refused`.
 *
 * AN ADDRESS THAT SENT SOMETHING HOME BEFORE ANYBODY LINKED IT is given to nobody while that waits, or to somebody
 * else than whoever it was given to. Whose those tokens are is settled first, by as many stewards as the amount
 * takes, and the address follows. Only Hypha's own answer stands without that.
 */
export async function recordWallet(conn: PoolConnection, w: { userId: string; address: string; by: string; word: WalletWord }): Promise<boolean> {
  const taken = () => new Refused(409, refusalWords("hypha.walletTaken", "That address belongs to another member here, and an address never changes hands"));
  await lockMember(conn, w.userId);
  if ((await repo.allLinks(conn)).some((l) => l.bridgeAddress === w.address || l.contract === w.address)) {
    throw new Refused(409, refusalWords("hypha.walletIsTreasury", "That address is the village's own on Hypha"));
  }
  const known = await repo.walletAt(conn, w.address);
  if (known && known.userId !== w.userId) throw taken();
  if (!known && w.word !== "hypha") {
    const came = await repo.arrivalsFrom(conn, w.address, w.userId);
    if (came.waiting) throw new Refused(409, refusalWords("hypha.walletHasArrivals", "Tokens that came home from that address still wait for a steward to say whose they are. Settle those first, and then link it"));
    if (came.elsewhere) throw new Refused(409, refusalWords("hypha.walletWasSomebodys", "Tokens that came home from that address were given to another member, so it cannot be this one's"));
  }
  await dropWaitingFor(conn, w.userId, w.address);
  const use = { addedBy: w.by, spoken: w.word !== "steward", days: noticeDays() };
  if (known?.active) {
    if (use.spoken) await repo.speakForWallet(conn, known.id);
    return false;
  }
  await refuseWhileMoving(conn, w.userId);
  await repo.retireWallets(conn, w.userId);
  if (known) {
    await repo.reviveWallet(conn, known.id, use);
    return true;
  }
  try {
    await repo.insertWallet(conn, { id: shortId("hwl"), userId: w.userId, address: w.address, proof: "steward-checked", ...use });
  } catch (e) {
    // Two people given one address in the same moment: the address's own key let one of them through.
    if ((e as { code?: string })?.code === "ER_DUP_ENTRY") throw taken();
    throw e;
  }
  return true;
}

/** The link was wrong, and nothing has crossed through the address or is on its way to it: it is nobody's again. */
export async function undoWallet(conn: PoolConnection, wallet: repo.WalletRow): Promise<boolean> {
  if (wallet.proof === "hypha-signin" || (await repo.crossedThrough(conn, wallet.address))) return false;
  await repo.deleteWallet(conn, wallet.id);
  return true;
}

/**
 * Take a wrong link away, so the address is free for whoever it belongs to. Another steward than the one who made it
 * does this, where there is one, and only while nothing has crossed through it. It gives the address to nobody. One
 * that Hypha itself confirmed stays.
 */
export async function freeWallet(ctx: BridgeCtx, input: { address: unknown; by: string }): Promise<Outcome<{ userId: string; alone: boolean }>> {
  const address = cleanAddress(input.address);
  const seen = address ? await repo.walletAt(ctx.pool, address) : null;
  if (!seen) return no(404, refusalWords("hypha.noSuchWallet", "No member here has that wallet"));
  const may = await alone(ctx, input.by, seen.addedBy);
  if ("refusal" in may) return no(409, refusalWords("hypha.freeTakesAnother", "You linked this one, so another steward takes the link away"));
  const out = await decide(ctx.pool, async (conn) => {
    await lockMember(conn, seen.userId);
    const now = await repo.walletAt(conn, seen.address);
    if (!now || now.id !== seen.id || !(await undoWallet(conn, now))) {
      throw new Refused(409, refusalWords("hypha.walletInUse", "Tokens have crossed through that wallet, or Hypha confirmed it, so this link stays. Only its member can stop using it"));
    }
    return { userId: now.userId, alone: may.alone };
  });
  if (out.ok) await loadTokenHomes(ctx.pool);
  return out;
}

async function refuseWhileMoving(conn: PoolConnection, userId: string): Promise<void> {
  if (await repo.openOutCount(conn, userId)) {
    throw new Refused(409, refusalWords("hypha.walletBusy", "They have a move on its way to the wallet they have now. Wait for it, or ask them to cancel it"));
  }
}
