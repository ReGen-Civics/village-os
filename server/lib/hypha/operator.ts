/**
 * AUTOMATIC DELIVERY: the village's own contract makes the moves that people
 * asked for, one at a time. It ships off, and a village that never chooses it
 * never runs a line of this.
 *
 * ── WHAT DECIDES ───────────────────────────────────────────────────────────
 *
 * A member pressed Move. An admin put the contract here, typed that it has had
 * no outside review, and turned the setting to automatic. The space voted to let
 * the contract make the token. This only delivers, and every limit that matters
 * is on the chain, out of reach of the key it signs with (ops/hypha/README.md).
 *
 * ── ONE MOVE, ONE TRANSACTION NUMBER ───────────────────────────────────────
 *
 * A key's transactions are numbered by the chain, and only one with a given
 * number can ever land. So a move gets one number, for good:
 *
 *   1. the chain is asked what would happen. A refusal leaves the move waiting
 *   2. in ONE database transaction the move is taken, the number is taken and
 *      the signed bytes are written down
 *   3. the bytes are sent, and sent again until the number is used. A higher fee
 *      is the same number signed again, never another one
 *
 * A server that stops anywhere in there starts again from the row. And should
 * all of that fail, the contract itself makes each move's number once.
 *
 * ── WHEN IS IT OVER ────────────────────────────────────────────────────────
 *
 * At a settled block where the key's count has passed the number, the contract
 * is asked, at that same block, whether the move was made. Yes, and the verifier
 * matches it (`bridgeVerify.ts`). No, and it can never be: nothing else can use
 * that number. Only then does the move go back to waiting, for a steward's list.
 * A receipt that could not be found is never taken as an answer.
 *
 * ── WHAT ONE TOKEN MAY DO TO ANOTHER ───────────────────────────────────────
 *
 * Nothing. One key signs for every token, so a number nobody uses holds them all
 * up. When a token is stopped with a signed move that is in no block yet, its
 * number is used by an empty transaction from the key to itself.
 *
 * ── ON, OFF, AND WHEN THE CHAIN KNOWS MORE THAN THE BOOKS ──────────────────
 *
 * The books can be put back to an earlier day, and a key can be in somebody
 * else's hands. Either way the chain holds something that is not written here:
 * a transaction of the key, or a move the contract made. A token is always in
 * one of four states:
 *
 *   OFF       nothing new is signed for it. A person switches it on.
 *   ON        its waiting moves are made, one after another.
 *   STOPPED   its reading found what no move here explains (`bridgeVerify.ts`).
 *             Nothing is signed for it. A steward settles it with the people and
 *             starts the token again, and then it is on or off as it was.
 *   RETIRED   another contract took this one's place. What it made is still read.
 *
 *   on to off      a person, or this file for EVERY token at once, the moment any
 *                  of them meets something newer than its own reading that is not
 *                  written here. Whoever meets it first, a run or a person's own
 *                  press, switches all of them off and the admins are told.
 *   off to on      a person's typed words, and the token has read for itself every
 *                  block that holds something not written here. What another token
 *                  read is no proof for this one. Moves written here never count
 *                  against it, so a busy village can always switch one on.
 *
 * So a token that is on has read whatever was made for its people, and whoever
 * already has their tokens on Hypha is found before anything is signed again.
 *
 * A MOVE'S NUMBER SPENT ON SOMETHING ELSE is one of two things. In a block its
 * token has not read, it is news, and everything goes off. In a block it has
 * read, it is settled: that one move is passed by, for a steward's list or its
 * member's cancel, every token stays on, and the numbers the reading saw spent
 * are not given to anybody (`passSpentNumbers`).
 *
 * WHY NO STATE IS A TRAP. Everything newer than a reading is in some block, every
 * block settles, and the reading goes on to the newest settled one by itself. A
 * transaction that is undone is no longer in the count, and nothing here
 * remembers it. A stopped token holds back itself and no other.
 *
 * WHY NOTHING IS MADE TWICE. Each move has one transaction at most. The contract
 * makes a number once. And what these books forgot has been read before the
 * token is on.
 */
import { randomBytes, randomUUID } from "crypto";
import type { Pool } from "mysql2/promise";
import { cleanAddress } from "../../../shared/hyphaBridge";
import {
  CHECK_ORDER,
  DELIVERY_MODES,
  NO_REVIEW_WORDS,
  allGood,
  type AdminDelivery,
  type DeliveryChecks,
  type DeliveryMode,
  type DeliveryToken,
} from "../../../shared/hyphaOperator";
import * as bridgeRepo from "../../repos/hyphaBridge";
import * as repo from "../../repos/hyphaOperator";
import { formatUnits } from "../base-reads";
import { tokenDef } from "../ledger";
import { refusalWords, type RefusalWords } from "../refuse";
import { stringVar } from "../variables";
import { Refused, decide, doorRefusal, inTransaction, otherChain, tokenRefusal, type BridgeCtx, type Outcome } from "./bridge";
import { BRIDGE_ABI } from "./operatorAbi";
import type { BridgeLimits, Fees, OperatorChain } from "./operatorPort";

export interface OperatorCtx extends BridgeCtx {
  operator: OperatorChain;
  /** The village's signing key, or "" when it has none. Read at each use, never kept, never logged. */
  key: () => string;
  /** How long to wait for one transaction to be in a block before leaving it to the next run. */
  patienceMs?: number;
}

/** Moves made in one run, and how long a run may take. What is left waits five minutes. */
const MOST_IN_ONE_RUN = 25;
const RUN_MS = 90_000;
const PATIENCE_MS = 20_000;
const LOOK_EVERY_MS = 1_000;
/** Waiting moves looked at for one token in one run. Those the contract refused go behind the others. */
const MOST_LOOKED_AT = 200;
/** A transaction no block took in this long is signed again with a higher fee, if its price is what holds it up. */
const RAISE_AFTER_S = 180;
/** And after this long a person is told. */
const STUCK_AFTER_S = 1_800;
/** The most this village ever offers for one unit of gas: 10 gwei, many times what Base asks on a busy day. */
const MOST_FEE = BigInt("10000000000");
const MOST_GAS = BigInt(600_000);
/** What a transaction that does nothing takes. */
const EMPTY_GAS = BigInt(21_000);
/** With the village's own reading this far behind, nobody would notice a mistake, so nothing new is made. */
const MOST_BEHIND = 1_000;

// ── The dial and the key ────────────────────────────────────────────────────

/** A value this build does not know is the quiet one. */
export function deliveryMode(): DeliveryMode {
  const v = stringVar("hypha.delivery");
  return (DELIVERY_MODES as readonly string[]).includes(v) ? (v as DeliveryMode) : "people";
}

/** Why the setting cannot be turned to automatic yet, or null. `writeDial` asks this before it saves. */
export async function deliveryDialRefusal(pool: Pool, value: string): Promise<RefusalWords | null> {
  if (value.trim() !== "automatic" || (await repo.anyArmed(pool))) return null;
  return refusalWords("hypha.nothingArmed", "Nothing is ready for automatic delivery. Set it up under Automatic delivery in the Hypha module first");
}

const KEY_SHAPE = /^(0x)?[0-9a-fA-F]{64}$/;

/**
 * Every other way the key is written or cleared asks this first: `PUT /api/admin/integrations/:key`, and a
 * co-signed or cooled-off key as it lands (server/lib/plantingRequests.ts).
 */
export async function operatorKeyWriteRefusal(pool: Pool, slot: string, value: string): Promise<{ error: string } | null> {
  if (slot !== "hypha_operator_key") return null;
  if (value.trim() && !KEY_SHAPE.test(value.trim())) {
    return { error: "That is not a signing key. Let the Hypha module make one: nobody has to see it, and it starts with nothing in it." };
  }
  return keyBusy(pool);
}

/** The key stays while a transaction it signed is out there: that one may need signing again, and only this key can. */
async function keyBusy(pool: Pool): Promise<RefusalWords | null> {
  return (await repo.unsettledSends(pool)).length ? refusalWords("hypha.keyBusy", "A move is on its way with the key you have now. Wait until it has arrived") : null;
}

type Signer = Awaited<ReturnType<typeof signerFrom>>;
async function signerFrom(key: string) {
  const { privateKeyToAccount } = await import("viem/accounts");
  const bare = key.trim().replace(/^0x/i, "");
  return privateKeyToAccount(`0x${bare}`);
}
async function signerOf(ctx: Pick<OperatorCtx, "key">): Promise<Signer | null> {
  const key = ctx.key();
  if (!KEY_SHAPE.test(key.trim())) return null;
  try {
    return await signerFrom(key);
  } catch {
    return null; // 64 digits that are no key on this curve
  }
}
const addressOf = (s: Signer): string => s.address.toLowerCase();

/** A key nobody has seen. The caller seals it, and only its address is ever shown. */
export async function newOperatorKey(): Promise<{ key: string; address: string }> {
  for (;;) {
    const key = `0x${randomBytes(32).toString("hex")}`;
    const signer = await signerOf({ key: () => key });
    if (signer) return { key, address: addressOf(signer) };
  }
}

/** Why the key cannot be changed now, or null. */
export async function keyChangeRefusal(ctx: OperatorCtx, replace: boolean): Promise<RefusalWords | null> {
  if (!ctx.moduleOn) return refusalWords("hypha.moduleOff", "Turn the Hypha module on first");
  const busy = await keyBusy(ctx.pool);
  if (busy) return busy;
  if (ctx.key().trim() && !replace) return refusalWords("hypha.keyThere", "This village already has a key. Making another one stops every contract that knows the old one");
  return null;
}

// ── What must hold ──────────────────────────────────────────────────────────

const NOTHING_KNOWN: DeliveryChecks = { key: false, code: null, token: null, operator: null, minter: null, cap: null, running: null };

async function look(ctx: OperatorCtx, signer: Signer | null, contract: string, tokenContract: string): Promise<{ checks: DeliveryChecks; limits: BridgeLimits | null }> {
  const [code, limits, minter] = await Promise.all([ctx.operator.codeIsOurs(contract), ctx.operator.limits(contract), ctx.operator.mayMint(tokenContract, contract)]);
  return {
    limits,
    checks: {
      key: !!signer,
      code,
      minter,
      token: limits && limits.token === tokenContract,
      operator: limits && (signer ? limits.operator === addressOf(signer) : null),
      cap: limits && limits.cap > BigInt(0),
      running: limits && !limits.paused,
    },
  };
}

const silent = () => refusalWords("hypha.chainSilent", "Base did not answer, so nothing was changed. Try again in a few minutes");

// ── Setting it up ───────────────────────────────────────────────────────────

/**
 * Put a contract here for one token. Two things are proved about it: the code is
 * the code we publish, and it was deployed out of our own bytes, so what its
 * constructor wrote is what its stewards, cap and operator say.
 */
export async function addContract(ctx: OperatorCtx, input: { slug: string; contract: unknown; deployTx: unknown; by: string }): Promise<Outcome<{ contract: string }>> {
  const no = (status: number, words: RefusalWords) => ({ ok: false as const, status, ...words });
  if (!ctx.moduleOn) return no(409, refusalWords("hypha.moduleOff", "Turn the Hypha module on first"));
  const contract = cleanAddress(input.contract);
  if (!contract) return no(400, refusalWords("hypha.contractShape", "That is not a contract address. It is 0x and 40 letters and numbers"));
  const deployTx = String(input.deployTx ?? "").trim().toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(deployTx)) return no(400, refusalWords("hypha.deployShape", "Give the transaction that deployed it. It is 0x and 64 letters and numbers"));
  const signer = await signerOf(ctx);
  if (!signer) return no(409, refusalWords("hypha.noKey", "Make this village's key first"));
  const name = tokenDef(input.slug)?.name ?? input.slug;
  const link = await bridgeRepo.linkRow(ctx.pool, input.slug);
  if (!link?.contract || link.state === "pending") return no(409, refusalWords("hypha.notLinked", "{name} is not on Hypha yet", { name }));

  const chainId = await ctx.operator.chainId();
  if (chainId === null) return no(503, silent());
  if (chainId !== link.chainId) return no(409, otherChain());
  const [code, deployed, limits] = await Promise.all([ctx.operator.codeIsOurs(contract), ctx.operator.deployIsOurs(contract, deployTx), ctx.operator.limits(contract)]);
  if (code === false || deployed === false) {
    return no(409, refusalWords("hypha.contractNotOurs", "That is not the bridge contract this village publishes, or not the transaction that deployed it. Nothing was saved"));
  }
  if (code === null || deployed === null || !limits) return no(503, silent());
  if (limits.token !== link.contract) return no(409, refusalWords("hypha.contractOtherToken", "That contract was made for another token than {name}", { name }));
  if (limits.operator !== addressOf(signer)) return no(409, refusalWords("hypha.contractOtherKey", "That contract takes its moves from another key than this village's"));

  return decide(ctx.pool, async (conn) => {
    const now = await bridgeRepo.linkLocked(conn, input.slug);
    if (now?.contract !== link.contract) throw new Refused(409, refusalWords("hypha.changedJustNow", "Something changed a moment ago. Look again, then decide"));
    if ((await repo.unsettledSends(conn, input.slug)).length) {
      throw new Refused(409, refusalWords("hypha.contractBusy", "A move of {name} is on its way through the contract you have now. Wait until it has arrived", { name }));
    }
    await repo.saveContract(conn, { contract, slug: input.slug, chainId, deployTx, by: input.by });
    return { contract };
  });
}

/** The key's count, beside what these books and this token's own reading explain of it. */
interface Newer { sent: number; unexplained: boolean }

/**
 * Whether the chain holds something newer than this token's own reading that is
 * not written here: a transaction of the key, or a move one of its contracts
 * made. Null when the chain did not say.
 *
 * The chain is asked first and the books after it. Every number is written down
 * before it is sent, so what another server sends meanwhile is always found here.
 */
async function newerThanRead(ctx: OperatorCtx, from: string, chainId: number, link: bridgeRepo.LinkRow): Promise<Newer | null> {
  const contracts = await repo.contractsOf(ctx.pool, link.slug);
  const [sent, read, ...made] = await Promise.all([
    ctx.operator.sentCount(from),
    ctx.operator.sentCount(from, link.scanBlock),
    ...contracts.map((c) => ctx.operator.madeSince(c.contract, link.scanBlock + 1)),
  ]);
  if (sent === null || read === null) return null;
  // The node may be a block behind another one. What was ever taken as sent here still counts.
  const end = Math.max(sent, await repo.laneNext(ctx.pool, chainId, from));
  let unexplained = end > read && (await repo.numbersWrittenHere(ctx.pool, chainId, from, read, end)) < end - read;
  for (let i = 0; i < contracts.length; i++) {
    const [numbers, c] = [made[i], contracts[i]];
    if (numbers === null) return null;
    if (!numbers.length) continue;
    const ours = await repo.movesGivenTo(ctx.pool, c.contract);
    unexplained ||= numbers.some((n) => !ours.has(n));
  }
  return { sent, unexplained };
}

const booksBehind = () => refusalWords("hypha.booksBehindKey", "This village's key has sent more on Base than is written here. Wait until the village has read those blocks, about twenty minutes, then look at what it found");

/** Switch every token off, whichever of them found out. True when one was on. */
const allOff = (ctx: OperatorCtx): Promise<boolean> => inTransaction(ctx.pool, async (conn) => (await repo.disarmAll(conn)) > 0);

/**
 * Switch one token on. Everything must hold at this moment, and the admin types
 * what they know about the contract. `switchedOff` says that this press was the
 * first to see that the chain knows more, so the admins are told.
 */
export async function armToken(ctx: OperatorCtx, input: { slug: string; words: unknown; by: string }): Promise<Outcome<object> & { switchedOff?: boolean }> {
  const no = (status: number, words: RefusalWords) => ({ ok: false as const, status, ...words });
  if (!ctx.moduleOn) return no(409, refusalWords("hypha.moduleOff", "Turn the Hypha module on first"));
  const words = String(input.words ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (words !== NO_REVIEW_WORDS) {
    return no(400, refusalWords("hypha.typeNoReview", "Type {words} to say you know this contract has not been checked by anybody outside", { words: NO_REVIEW_WORDS }));
  }
  const mine = await repo.contractInUse(ctx.pool, input.slug);
  const link = await bridgeRepo.linkRow(ctx.pool, input.slug);
  if (!mine || !link?.contract) return no(409, refusalWords("hypha.noBridgeContract", "Put the contract here first"));
  const stopped = () => refusalWords("hypha.tokenStopped", "{name} is stopped while the stewards look into it. Nothing is lost", { name: tokenDef(input.slug)?.name ?? input.slug });
  if (link.state !== "linked") return no(409, stopped());
  const chainId = await ctx.operator.chainId();
  if (chainId !== null && chainId !== mine.chainId) return no(409, otherChain());
  const signer = await signerOf(ctx);
  const { checks } = await look(ctx, signer, mine.contract, link.contract);
  if (!signer || CHECK_ORDER.some((k) => checks[k] === false)) {
    return no(409, refusalWords("hypha.checksFail", "Something on the list above is not ready, so nothing was switched on"));
  }
  if (chainId === null || !allGood(checks)) return no(503, silent());
  const from = addressOf(signer);
  const finalized = await ctx.operator.finalizedBlock();
  if (finalized === null) return no(503, silent());
  if (finalized - link.scanBlock > MOST_BEHIND) {
    return no(409, refusalWords("hypha.readingBehind", "The village has not read the newest blocks on Base yet. It reads on by itself every five minutes, so press this again a little later"));
  }
  const newer = await newerThanRead(ctx, from, chainId, link);
  if (!newer) return no(503, silent());
  const { sent } = newer;
  if (sent > (await repo.laneNext(ctx.pool, chainId, from)) && (await allOff(ctx))) return { ...no(409, booksBehind()), switchedOff: true };
  if (newer.unexplained) return no(409, booksBehind());
  return decide(ctx.pool, async (conn) => {
    const now = await bridgeRepo.linkLocked(conn, input.slug);
    if (now?.state !== "linked") throw new Refused(409, stopped());
    // Every number below this one is written here or in a settled block this token has read.
    if (sent > (await repo.laneLocked(conn, chainId, from))) await repo.laneMovesOn(conn, chainId, from, sent);
    if (!(await repo.setArmed(conn, mine.contract, input.by, words))) throw new Refused(409, refusalWords("hypha.changedJustNow", "Something changed a moment ago. Look again, then decide"));
    return {};
  });
}

/** Switch one token off. Always open. A transaction already signed is still followed to its end. */
export async function disarmToken(ctx: OperatorCtx, input: { slug: string; by: string }): Promise<Outcome<object>> {
  return decide(ctx.pool, async (conn) => {
    await bridgeRepo.linkLocked(conn, input.slug);
    const mine = await repo.contractInUse(conn, input.slug);
    if (!mine) throw new Refused(409, refusalWords("hypha.noBridgeContract", "Put the contract here first"));
    await repo.setArmed(conn, mine.contract, input.by, null);
    return {};
  });
}

// ── Following what was signed ───────────────────────────────────────────────

/** Why a token's moves are not being made. `older`: the chain knows more about the key than these books do. */
export type Trouble = "checks" | "refused" | "gas" | "stuck" | "behind" | "failed" | "older";
/** One of them. `need` is the ether the key has to hold, when that is what is missing. */
export interface Problem { why: Trouble; need?: string }

export interface DeliveryReport {
  made: number;
  trouble: Array<{ slug: string } & Problem>;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const more = (fee: bigint): bigint => (fee * BigInt(5)) / BigInt(4) + BigInt(1);
const larger = (a: bigint, b: bigint): bigint => (a > b ? a : b);

/** An amount of ether a person can send: six decimals, rounded up. */
const etherUp = (wei: bigint): string => {
  const step = BigInt("1000000000000");
  return formatUnits((((wei + step - BigInt(1)) / step) * step).toString(), 18);
};
const gasFor = (wei: bigint): Problem => ({ why: "gas", need: etherUp(wei) });

/** The same call under the same number: the one thing that changes between two signings is the fee. */
async function signMove(signer: Signer, m: { chainId: number; contract: string; nonce: number; gas: bigint; moveNo: number; to: string; wei: bigint }, fee: Fees) {
  const { encodeFunctionData } = await import("viem");
  const data = encodeFunctionData({ abi: BRIDGE_ABI, functionName: "mintMove", args: [BigInt(m.moveNo), m.to as `0x${string}`, m.wei] });
  return sign(signer, { ...m, to: m.contract, data }, fee);
}

/** Nothing, from the key to itself: it uses the number up and that is all it does. */
const signEmpty = (signer: Signer, m: { chainId: number; nonce: number }, fee: Fees) => sign(signer, { chainId: m.chainId, nonce: m.nonce, gas: EMPTY_GAS, to: addressOf(signer) }, fee);

async function sign(signer: Signer, t: { chainId: number; nonce: number; gas: bigint; to: string; data?: `0x${string}` }, fee: Fees) {
  const { keccak256 } = await import("viem");
  const raw = await signer.signTransaction({
    type: "eip1559", chainId: t.chainId, to: t.to as `0x${string}`, nonce: t.nonce, gas: t.gas, value: BigInt(0), data: t.data,
    maxFeePerGas: fee.maxFee, maxPriorityFeePerGas: fee.tip,
  });
  return { raw, txHash: keccak256(raw) };
}

async function giveUp(ctx: OperatorCtx, send: repo.SendRow, block: number, reason: "not-made" | "number-spent"): Promise<void> {
  await inTransaction(ctx.pool, async (conn) => {
    await bridgeRepo.linkLocked(conn, send.slug);
    const now = await repo.sendLocked(conn, send.id);
    if (!now || now.state !== send.state) return;
    await repo.claimSend(conn, send.id, now.state, "failed", { block, reason });
    await repo.takeBackFromContract(conn, send.moveId);
  });
}

/** Where one signed move stands. `null` when the chain did not say, and then nothing changed. */
async function follow(ctx: OperatorCtx, send: repo.SendRow, finalized: number): Promise<"waiting" | "mined" | "done" | "failed" | null> {
  const settled = await ctx.operator.sentCount(send.operator, finalized);
  if (settled === null) return null;
  if (settled > send.nonce) {
    // The number is used, for good. Only the contract can say by whom, and at the same settled block.
    const made = await ctx.operator.moveDone(send.contract, send.moveNo, finalized);
    if (made === null) return null;
    if (!made) {
      await giveUp(ctx, send, finalized, "not-made");
      return "failed";
    }
    await inTransaction(ctx.pool, (conn) => repo.claimSend(conn, send.id, send.state, "done", { block: finalized }));
    return "done";
  }
  const now = await ctx.operator.sentCount(send.operator);
  if (now === null) return null;
  if (now > send.nonce) {
    if (send.state === "open") await inTransaction(ctx.pool, (conn) => repo.claimSend(conn, send.id, "open", "mined"));
    return "mined";
  }
  // A block that held it was undone: it has to be sent again.
  if (send.state === "mined") await inTransaction(ctx.pool, (conn) => repo.claimSend(conn, send.id, "mined", "open"));
  return "waiting";
}

const TOO_CHEAP = /underpriced|max fee per gas less than|fee cap/i;

/**
 * Send what was signed, again. Answers what is wrong, if anything.
 *
 * It is signed again with a higher fee only when the price is what holds it up:
 * the chain asks for more than was offered, or the node said so. An endpoint that
 * was down is no reason to pay more, and the key never offers more than it holds.
 * Every signature of one number is the same move, so when the newest is refused
 * the ones before it are sent too. Whichever lands, the others never can.
 */
async function push(ctx: OperatorCtx, signer: Signer | null, send: repo.SendRow): Promise<Problem | null> {
  const tries = await repo.triesOf(ctx.pool, send.id);
  const last = tries.at(-1);
  if (!last) return { why: "stuck" };
  // While a person looks into a stopped token nothing of it is made, even what was signed before. Once its number
  // was given to an empty transaction that is for good: the move goes back to waiting for a list.
  const empty = last.empty || (await bridgeRepo.linkRow(ctx.pool, send.slug))?.state !== "linked";
  const gas = empty ? EMPTY_GAS : send.gasLimit;
  const first = empty !== last.empty;
  const out = tries.filter((t) => t.empty === empty);
  let short: bigint | null = null;
  if ((first || last.age >= RAISE_AFTER_S) && signer && addressOf(signer) === send.operator) {
    const [move, asks, money] = await Promise.all([bridgeRepo.moveById(ctx.pool, send.moveId), ctx.operator.fees(), ctx.operator.gasMoney(send.operator)]);
    const wanted = asks && (first || asks.maxFee > last.maxFee || asks.tip > last.tip || TOO_CHEAP.test(last.answer));
    if (move && asks && wanted && money !== null) {
      const fee = { maxFee: larger(more(last.maxFee), asks.maxFee), tip: larger(more(last.tip), asks.tip) };
      fee.maxFee = larger(fee.maxFee, fee.tip);
      const fits = fee.maxFee <= (empty ? MOST_FEE * BigInt(2) : MOST_FEE);
      if (fits && gas * fee.maxFee > money) short = gas * fee.maxFee;
      else if (fits) {
        const signed = empty ? await signEmpty(signer, send, fee) : await signMove(signer, { ...send, gas, to: move.address, wei: move.wei }, fee);
        const kept = await inTransaction(ctx.pool, async (conn) => {
          const now = await repo.sendLocked(conn, send.id);
          if (now?.state !== "open" || (await repo.triesOf(conn, send.id)).length !== tries.length) return null;
          const next = { ...signed, sendId: send.id, tryNo: last.tryNo + 1, ...fee, empty };
          await repo.insertTry(conn, next);
          return { ...next, age: 0, answer: "" };
        });
        if (!kept) return null;
        out.push(kept);
      }
    }
  }
  let refused = out.length > 0;
  for (const t of [...out].reverse()) {
    const said = await ctx.operator.send(t.raw);
    if (said) await repo.noteSent(ctx.pool, t.txHash, said.answer);
    refused = said?.taken === false;
    if (!refused) break;
  }
  if (refused && short === null) {
    const money = await ctx.operator.gasMoney(send.operator);
    const least = gas * out[0].maxFee;
    if (money !== null && money < least) short = least;
  }
  if (short !== null) return gasFor(short);
  return tries[0].age >= STUCK_AFTER_S ? { why: "stuck" } : null;
}

/** Done on the chain, read past by the verifier, and matched to nothing: that number was spent on something else. */
async function takeBackTheUnmatched(ctx: OperatorCtx): Promise<string[]> {
  const slugs: string[] = [];
  for (const send of await repo.doneButWaiting(ctx.pool)) {
    const link = await bridgeRepo.linkRow(ctx.pool, send.slug);
    if (link?.state !== "linked" || send.settledBlock === null || link.scanBlock < send.settledBlock) continue;
    await giveUp(ctx, send, send.settledBlock, "number-spent");
    slugs.push(send.slug);
  }
  return slugs;
}

// ── Making a move ───────────────────────────────────────────────────────────

type Made = { result: "sent"; send: repo.SendRow } | { result: "stop"; why: Problem | null } | { result: "skip"; why?: Trouble };

/** The contract would not take it. It waits for a list, and whoever is behind it does not wait with it. */
async function passBy(ctx: OperatorCtx, moveId: string, why: string): Promise<Made> {
  await repo.noteRefusal(ctx.pool, moveId, why);
  return { result: "skip", why: "refused" };
}

/**
 * Its number is spent on the chain and it was never sent from here. In a block
 * this token has read, the reading matched that to something else, so this one
 * move is passed by. In a newer one nobody here knows yet what it was, so every
 * token goes off, unless another server had the move meanwhile.
 */
async function numberSpent(ctx: OperatorCtx, mine: repo.OperatorContract, move: bridgeRepo.MoveRow): Promise<Made> {
  const link = await bridgeRepo.linkRow(ctx.pool, mine.slug);
  const read = link && (await ctx.operator.moveDone(mine.contract, move.moveNo, link.scanBlock));
  if (read === null) return { result: "stop", why: null };
  if (read) return passBy(ctx, move.id, "MoveAlreadyMade");
  const news = await inTransaction(ctx.pool, async (conn) => {
    await bridgeRepo.linkLocked(conn, move.slug);
    if ((await bridgeRepo.moveLocked(conn, move.id))?.state !== "held" || (await repo.wasGiven(conn, move.id))) return false;
    await repo.disarmAll(conn);
    return true;
  });
  return news ? { result: "stop", why: { why: "older" } } : { result: "skip" };
}

/** One waiting move: asked of the chain, taken and signed in one transaction, and sent. */
async function makeOne(ctx: OperatorCtx, signer: Signer, mine: repo.OperatorContract, moveId: string): Promise<Made> {
  const seen = await bridgeRepo.moveById(ctx.pool, moveId);
  if (!seen || seen.state !== "held") return { result: "skip" };
  const from = addressOf(signer);
  const trial = await ctx.operator.tryMove({ from, contract: mine.contract, moveNo: seen.moveNo, to: seen.address, wei: seen.wei });
  if (!trial) return { result: "stop", why: null };
  if (!trial.ok) {
    console.warn(`[hypha-operator] move ${seen.moveNo} of ${seen.slug} was refused by the contract: ${trial.why}`);
    return trial.why === "MoveAlreadyMade" ? numberSpent(ctx, mine, seen) : passBy(ctx, moveId, trial.why);
  }
  const [asks, count, money] = await Promise.all([ctx.operator.fees(), ctx.operator.sentCount(from), ctx.operator.gasMoney(from)]);
  if (!asks || count === null || money === null) return { result: "stop", why: null };
  const gas = (trial.gas * BigInt(13)) / BigInt(10);
  const fee = { maxFee: larger(asks.maxFee, asks.tip), tip: asks.tip };
  if (gas > MOST_GAS || fee.maxFee > MOST_FEE) return { result: "stop", why: { why: "gas" } };
  if (money < gas * fee.maxFee) return { result: "stop", why: gasFor(gas * fee.maxFee) };

  const taken = await inTransaction(ctx.pool, async (conn) => {
    const link = await bridgeRepo.linkLocked(conn, seen.slug);
    const contract = await repo.contractInUse(conn, seen.slug);
    if (link?.state !== "linked" || contract?.contract !== mine.contract || contract.state !== "armed" || !mayMake(ctx)) return null;
    const next = await repo.laneLocked(conn, mine.chainId, from);
    // Every number this key ever used was written down here before it was sent.
    if (count > next) {
      await repo.disarmAll(conn);
      return "older" as const;
    }
    if (await repo.openSendOf(conn, mine.chainId, from)) return null;
    const move = await bridgeRepo.moveLocked(conn, moveId);
    if (!move || move.state !== "held" || move.address !== seen.address || move.wei !== seen.wei) return null;
    if (!(await repo.giveToContract(conn, moveId))) return null;
    const signed = await signMove(signer, { chainId: mine.chainId, contract: mine.contract, nonce: next, gas, moveNo: move.moveNo, to: move.address, wei: move.wei }, fee);
    const send = { id: `hos-${randomUUID()}`, moveId, moveNo: move.moveNo, slug: move.slug, contract: mine.contract, chainId: mine.chainId, operator: from, nonce: next, gasLimit: gas };
    await repo.insertSend(conn, send);
    await repo.insertTry(conn, { ...signed, sendId: send.id, tryNo: 1, ...fee, empty: false });
    await repo.laneMovesOn(conn, mine.chainId, from, next + 1);
    return { send: { ...send, state: "open" as const, settledBlock: null, reason: null }, ...signed };
  });
  if (!taken) return { result: "skip" };
  if (taken === "older") return { result: "stop", why: { why: "older" } };
  // From here on the bytes may be out there, whatever happens to this process.
  const said = await ctx.operator.send(taken.raw);
  if (said) await repo.noteSent(ctx.pool, taken.txHash, said.answer);
  return { result: "sent", send: taken.send };
}

/** Whether anything new may be made at all. The pause, the mode and the module close this like every other way out. */
const mayMake = (ctx: Pick<OperatorCtx, "moduleOn">): boolean => deliveryMode() === "automatic" && doorRefusal(ctx.moduleOn) === null;

let running: Promise<DeliveryReport> | null = null;

/** Follow everything that was signed, then make what is waiting. Two calls at once are one run. */
export function runDelivery(ctx: OperatorCtx): Promise<DeliveryReport> {
  running ??= deliverOnce(ctx).finally(() => { running = null; });
  return running;
}

/** One run. Another server may be in the middle of one too: the rows and their locks keep the two apart. */
export async function deliverOnce(ctx: OperatorCtx): Promise<DeliveryReport> {
  const report: DeliveryReport = { made: 0, trouble: [] };
  const trouble = (slug: string, p: Problem | null) => {
    if (p && !report.trouble.some((t) => t.slug === slug && t.why === p.why)) report.trouble.push({ slug, ...p });
  };
  const end = Date.now() + RUN_MS;
  const open = await repo.unsettledSends(ctx.pool);
  const armed = mayMake(ctx) ? (await repo.allContracts(ctx.pool)).filter((c) => c.state === "armed") : [];
  const signer = open.length || armed.length ? await signerOf(ctx) : null;

  // What is wrong with the one transaction that everything else waits behind.
  let held = false;
  let ahead: Problem | null = null;
  if (open.length) {
    const [chainId, finalized] = [await ctx.operator.chainId(), await ctx.operator.finalizedBlock()];
    for (const send of open) {
      if (finalized === null || send.chainId !== chainId) continue;
      const at = await follow(ctx, send, finalized);
      if (at === "failed") trouble(send.slug, { why: "failed" });
      if (at !== "waiting") continue;
      const wrong = await push(ctx, signer, { ...send, state: "open" });
      trouble(send.slug, wrong);
      held = true;
      ahead ??= wrong;
    }
  }
  for (const slug of await takeBackTheUnmatched(ctx)) trouble(slug, { why: "failed" });
  if (!armed.length) return report;

  for (let i = 0; i < armed.length; i++) {
    const mine = armed[i];
    const waiting = await repo.movesToSend(ctx.pool, mine.slug, MOST_LOOKED_AT);
    if (!waiting.length) continue;
    const link = await bridgeRepo.linkRow(ctx.pool, mine.slug);
    if (link?.state !== "linked" || !link.contract || tokenRefusal(tokenDef(mine.slug))) continue;
    if (held) { trouble(mine.slug, ahead); continue; }
    const [chainId, finalized] = [await ctx.operator.chainId(), await ctx.operator.finalizedBlock()];
    if (chainId === null || finalized === null) break;
    if (chainId !== mine.chainId || chainId !== link.chainId) { trouble(mine.slug, { why: "checks" }); continue; }
    if (finalized - link.scanBlock > MOST_BEHIND) { trouble(mine.slug, { why: "behind" }); continue; }
    const { checks, limits } = await look(ctx, signer, mine.contract, link.contract);
    if (CHECK_ORDER.some((k) => checks[k] === false)) { trouble(mine.slug, { why: "checks" }); continue; }
    if (!signer || !allGood(checks) || !limits) continue;
    const newer = await newerThanRead(ctx, addressOf(signer), chainId, link);
    if (!newer) continue;
    if (newer.unexplained) {
      await allOff(ctx);
      trouble(mine.slug, { why: "older" });
      return report;
    }
    // Its share of the time that is left, so a token with a long line leaves some for the next.
    const until = Date.now() + (end - Date.now()) / (armed.length - i);
    let left = limits.left;
    for (const move of waiting) {
      if (report.made >= MOST_IN_ONE_RUN) return report;
      if (Date.now() > until) break;
      const made = move.wei > left ? await passBy(ctx, move.id, "OverCap") : await makeOne(ctx, signer, mine, move.id);
      if (made.result === "skip") { trouble(mine.slug, made.why ? { why: made.why } : null); continue; }
      if (made.result === "stop") {
        trouble(mine.slug, made.why);
        if (made.why?.why === "older") return report; // the books are one: nothing more is signed for any token
        break;
      }
      report.made += 1;
      left -= move.wei;
      if (!(await landed(ctx, made.send))) return report; // the next number waits for this one
    }
  }
  return report;
}

/** Wait a little for a block to take it. The next run carries on from wherever this leaves it. */
async function landed(ctx: OperatorCtx, send: repo.SendRow): Promise<boolean> {
  const until = Date.now() + (ctx.patienceMs ?? PATIENCE_MS);
  for (;;) {
    const count = await ctx.operator.sentCount(send.operator);
    if (count !== null && count > send.nonce) {
      await inTransaction(ctx.pool, (conn) => repo.claimSend(conn, send.id, "open", "mined"));
      return true;
    }
    if (Date.now() >= until) return false;
    await sleep(Math.min(LOOK_EVERY_MS, Math.max(1, until - Date.now())));
  }
}

// ── The screen ──────────────────────────────────────────────────────────────

/** About forty moves' worth at Base's usual price. Under it, or under what one move costs now, the screen asks for more. */
const LOW_GAS = BigInt("100000000000000");
const ONE_MOVE_GAS = BigInt(210_000);

/** What the key should hold: enough for one more move, and for the one that is on its way. */
async function gasNeeded(ctx: OperatorCtx): Promise<bigint> {
  const asks = (await ctx.operator.fees())?.maxFee ?? BigInt(0);
  let need = larger(LOW_GAS, ONE_MOVE_GAS * asks);
  for (const send of await repo.unsettledSends(ctx.pool)) {
    const [first] = send.state === "open" ? await repo.triesOf(ctx.pool, send.id) : [];
    if (first) need = larger(need, send.gasLimit * larger(first.maxFee, asks));
  }
  return need;
}

export async function adminDelivery(ctx: OperatorCtx): Promise<AdminDelivery> {
  const signer = await signerOf(ctx);
  const links = (await bridgeRepo.allLinks(ctx.pool)).filter((l) => l.state !== "pending" && l.contract);
  const contracts = await repo.allContracts(ctx.pool);
  const waiting = await repo.waitingCounts(ctx.pool);
  const money = signer && links.length ? await ctx.operator.gasMoney(addressOf(signer)) : null;
  const need = money === null ? null : await gasNeeded(ctx);
  const tokens = await Promise.all(links.map(async (l): Promise<DeliveryToken> => {
    const mine = contracts.find((c) => c.slug === l.slug && c.state !== "retired") ?? null;
    const seen = mine ? await look(ctx, signer, mine.contract, l.contract!) : null;
    const lim = seen?.limits ?? null;
    return {
      slug: l.slug,
      name: tokenDef(l.slug)?.name ?? l.slug,
      tokenContract: l.contract!,
      contract: mine?.contract ?? null,
      armed: mine?.state === "armed",
      checks: mine ? (seen?.checks ?? NOTHING_KNOWN) : null,
      limits: lim && {
        cap: formatUnits(lim.cap.toString(), 18), left: formatUnits(lim.left.toString(), 18),
        hours: Math.round(lim.periodSeconds / 3600), threshold: lim.threshold, stewards: lim.stewards,
      },
      waiting: waiting.get(l.slug) ?? 0,
    };
  }));
  return {
    delivery: deliveryMode(),
    key: { set: !!ctx.key().trim(), address: signer ? addressOf(signer) : null },
    gas: money === null ? null : formatUnits(money.toString(), 18),
    gasLow: money === null || need === null ? null : money < need,
    gasNeeded: need === null ? null : etherUp(need),
    tokens,
    sends: (await repo.recentSends(ctx.pool)).map((s) => ({ moveNo: s.moveNo, token: s.slug, state: s.state, tries: s.tries, txHash: s.txHash, reason: s.reason })),
  };
}
