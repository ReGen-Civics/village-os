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
/** A transaction no block took in this long is signed again with a higher fee. */
const RAISE_AFTER_S = 180;
/** And after this long a person is told. */
const STUCK_AFTER_S = 1_800;
/** The most this village ever offers for one unit of gas: 10 gwei, many times what Base asks on a busy day. */
const MOST_FEE = BigInt("10000000000");
const MOST_GAS = BigInt(600_000);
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

/** What `PUT /api/admin/integrations/:key` asks before it saves: a value that could never sign is refused there. */
export function operatorKeyWriteRefusal(slot: string, value: string): string | null {
  if (slot !== "hypha_operator_key" || !value.trim() || KEY_SHAPE.test(value.trim())) return null;
  return "That is not a signing key. Let the Hypha module make one: nobody has to see it, and it starts with nothing in it.";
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

/** Why the key cannot be changed now, or null. A transaction that is out there may still need signing again. */
export async function keyChangeRefusal(ctx: OperatorCtx, replace: boolean): Promise<RefusalWords | null> {
  if (!ctx.moduleOn) return refusalWords("hypha.moduleOff", "Turn the Hypha module on first");
  if ((await repo.unsettledSends(ctx.pool)).length) return refusalWords("hypha.keyBusy", "A move is on its way with the key you have now. Wait until it has arrived");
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

/** Switch one token on. Everything must hold at this moment, and the admin types what they know about the contract. */
export async function armToken(ctx: OperatorCtx, input: { slug: string; words: unknown; by: string }): Promise<Outcome<object>> {
  const no = (status: number, words: RefusalWords) => ({ ok: false as const, status, ...words });
  if (!ctx.moduleOn) return no(409, refusalWords("hypha.moduleOff", "Turn the Hypha module on first"));
  const words = String(input.words ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (words !== NO_REVIEW_WORDS) {
    return no(400, refusalWords("hypha.typeNoReview", "Type {words} to say you know this contract has not been checked by anybody outside", { words: NO_REVIEW_WORDS }));
  }
  const mine = await repo.contractInUse(ctx.pool, input.slug);
  const link = await bridgeRepo.linkRow(ctx.pool, input.slug);
  if (!mine || !link?.contract) return no(409, refusalWords("hypha.noBridgeContract", "Put the contract here first"));
  const chainId = await ctx.operator.chainId();
  if (chainId !== null && chainId !== mine.chainId) return no(409, otherChain());
  const { checks } = await look(ctx, await signerOf(ctx), mine.contract, link.contract);
  if (CHECK_ORDER.some((k) => checks[k] === false)) {
    return no(409, refusalWords("hypha.checksFail", "Something on the list above is not ready, so nothing was switched on"));
  }
  if (chainId === null || !allGood(checks)) return no(503, silent());
  return decide(ctx.pool, async (conn) => {
    const now = await bridgeRepo.linkLocked(conn, input.slug);
    if (now?.state !== "linked") throw new Refused(409, refusalWords("hypha.tokenStopped", "{name} is stopped while the stewards look into it. Nothing is lost", { name: tokenDef(input.slug)?.name ?? input.slug }));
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

/** Why a token's moves are not being made. Each is a word the screen and the alert know. */
export type Trouble = "checks" | "refused" | "gas" | "stuck" | "behind" | "failed";

export interface DeliveryReport {
  made: number;
  trouble: Array<{ slug: string; why: Trouble }>;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const more = (fee: bigint): bigint => (fee * BigInt(5)) / BigInt(4) + BigInt(1);
const larger = (a: bigint, b: bigint): bigint => (a > b ? a : b);

/** The same call under the same number: the one thing that changes between two signings is the fee. */
async function signMove(signer: Signer, m: { chainId: number; contract: string; nonce: number; gas: bigint; moveNo: number; to: string; wei: bigint }, fee: Fees) {
  const { encodeFunctionData, keccak256 } = await import("viem");
  const raw = await signer.signTransaction({
    type: "eip1559", chainId: m.chainId, to: m.contract as `0x${string}`, nonce: m.nonce, gas: m.gas, value: BigInt(0),
    maxFeePerGas: fee.maxFee, maxPriorityFeePerGas: fee.tip,
    data: encodeFunctionData({ abi: BRIDGE_ABI, functionName: "mintMove", args: [BigInt(m.moveNo), m.to as `0x${string}`, m.wei] }),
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

/** Send what was signed, again, and with a higher fee once it has waited long enough. Answers what is wrong, if anything. */
async function push(ctx: OperatorCtx, signer: Signer | null, send: repo.SendRow): Promise<Trouble | null> {
  const tries = await repo.triesOf(ctx.pool, send.id);
  const last = tries.at(-1);
  if (!last) return "stuck";
  const stuck = tries[0].age >= STUCK_AFTER_S ? "stuck" as const : null;
  // While a person looks into a stopped token nothing of it is sent, even what was signed before.
  if ((await bridgeRepo.linkRow(ctx.pool, send.slug))?.state !== "linked") return stuck;
  let out = last;
  if (last.age >= RAISE_AFTER_S && signer && addressOf(signer) === send.operator) {
    const move = await bridgeRepo.moveById(ctx.pool, send.moveId);
    const asks = await ctx.operator.fees();
    if (move && asks) {
      const fee = { maxFee: larger(more(last.maxFee), asks.maxFee), tip: larger(more(last.tip), asks.tip) };
      fee.maxFee = larger(fee.maxFee, fee.tip);
      if (fee.maxFee <= MOST_FEE) {
        const signed = await signMove(signer, { ...send, gas: send.gasLimit, to: move.address, wei: move.wei }, fee);
        const kept = await inTransaction(ctx.pool, async (conn) => {
          const now = await repo.sendLocked(conn, send.id);
          if (now?.state !== "open" || (await repo.triesOf(conn, send.id)).length !== tries.length) return null;
          const next = { ...signed, sendId: send.id, tryNo: last.tryNo + 1, ...fee };
          await repo.insertTry(conn, next);
          return { ...next, age: 0 };
        });
        if (!kept) return null;
        out = kept;
      }
    }
  }
  const said = await ctx.operator.send(out.raw);
  if (said) await repo.noteSent(ctx.pool, out.txHash, said.answer);
  return stuck;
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

type Made = { result: "sent"; send: repo.SendRow } | { result: "stop"; why: Trouble | null } | { result: "skip"; why?: Trouble };

/** One waiting move: asked of the chain, taken and signed in one transaction, and sent. */
async function makeOne(ctx: OperatorCtx, signer: Signer, mine: repo.OperatorContract, moveId: string): Promise<Made> {
  const seen = await bridgeRepo.moveById(ctx.pool, moveId);
  if (!seen || seen.state !== "held") return { result: "skip" };
  const from = addressOf(signer);
  const trial = await ctx.operator.tryMove({ from, contract: mine.contract, moveNo: seen.moveNo, to: seen.address, wei: seen.wei });
  if (!trial) return { result: "stop", why: null };
  // Too much for the cap, or a number already spent. It waits for a list, and whoever is behind it does not wait with it.
  if (!trial.ok) {
    console.warn(`[hypha-operator] move ${seen.moveNo} of ${seen.slug} was refused by the contract: ${trial.why}`);
    return { result: "skip", why: "refused" };
  }
  const [asks, count, money] = await Promise.all([ctx.operator.fees(), ctx.operator.sentCount(from), ctx.operator.gasMoney(from)]);
  if (!asks || count === null || money === null) return { result: "stop", why: null };
  const gas = (trial.gas * BigInt(13)) / BigInt(10);
  const fee = { maxFee: larger(asks.maxFee, asks.tip), tip: asks.tip };
  if (gas > MOST_GAS || fee.maxFee > MOST_FEE) return { result: "stop", why: "gas" };
  if (money < gas * fee.maxFee) return { result: "stop", why: "gas" };

  const taken = await inTransaction(ctx.pool, async (conn) => {
    const link = await bridgeRepo.linkLocked(conn, seen.slug);
    const contract = await repo.contractInUse(conn, seen.slug);
    if (link?.state !== "linked" || contract?.contract !== mine.contract || contract.state !== "armed" || !mayMake(ctx)) return null;
    const next = await repo.laneLocked(conn, mine.chainId, from);
    if (await repo.openSendOf(conn, mine.chainId, from)) return null;
    const move = await bridgeRepo.moveLocked(conn, moveId);
    if (!move || move.state !== "held" || move.address !== seen.address || move.wei !== seen.wei) return null;
    if (!(await repo.giveToContract(conn, moveId))) return null;
    const nonce = Math.max(next, count);
    const signed = await signMove(signer, { chainId: mine.chainId, contract: mine.contract, nonce, gas, moveNo: move.moveNo, to: move.address, wei: move.wei }, fee);
    const send = { id: `hos-${randomUUID()}`, moveId, moveNo: move.moveNo, slug: move.slug, contract: mine.contract, chainId: mine.chainId, operator: from, nonce, gasLimit: gas };
    await repo.insertSend(conn, send);
    await repo.insertTry(conn, { ...signed, sendId: send.id, tryNo: 1, ...fee });
    await repo.laneMovesOn(conn, mine.chainId, from, nonce + 1);
    return { send: { ...send, state: "open" as const, settledBlock: null, reason: null }, ...signed };
  });
  if (!taken) return { result: "skip" };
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
  const trouble = (slug: string, why: Trouble | null) => {
    if (why && !report.trouble.some((t) => t.slug === slug && t.why === why)) report.trouble.push({ slug, why });
  };
  const until = Date.now() + RUN_MS;
  const open = await repo.unsettledSends(ctx.pool);
  const armed = mayMake(ctx) ? (await repo.allContracts(ctx.pool)).filter((c) => c.state === "armed") : [];
  const signer = open.length || armed.length ? await signerOf(ctx) : null;

  if (open.length) {
    const [chainId, finalized] = [await ctx.operator.chainId(), await ctx.operator.finalizedBlock()];
    for (const send of open) {
      if (finalized === null || send.chainId !== chainId) continue;
      const at = await follow(ctx, send, finalized);
      if (at === "failed") trouble(send.slug, "failed");
      if (at === "waiting") trouble(send.slug, await push(ctx, signer, { ...send, state: "open" }));
    }
  }
  for (const slug of await takeBackTheUnmatched(ctx)) trouble(slug, "failed");
  if (!armed.length) return report;

  for (const mine of armed) {
    const waiting = await repo.movesToSend(ctx.pool, mine.slug, MOST_IN_ONE_RUN);
    if (!waiting.length) continue;
    const link = await bridgeRepo.linkRow(ctx.pool, mine.slug);
    if (link?.state !== "linked" || !link.contract || tokenRefusal(tokenDef(mine.slug))) continue;
    const [chainId, finalized] = [await ctx.operator.chainId(), await ctx.operator.finalizedBlock()];
    if (chainId === null || finalized === null) break;
    if (chainId !== mine.chainId || chainId !== link.chainId) { trouble(mine.slug, "checks"); continue; }
    if (finalized - link.scanBlock > MOST_BEHIND) { trouble(mine.slug, "behind"); continue; }
    const { checks } = await look(ctx, signer, mine.contract, link.contract);
    if (CHECK_ORDER.some((k) => checks[k] === false)) { trouble(mine.slug, "checks"); continue; }
    if (!signer || !allGood(checks)) continue;
    for (const moveId of waiting) {
      if (report.made >= MOST_IN_ONE_RUN || Date.now() > until) return report;
      const made = await makeOne(ctx, signer, mine, moveId);
      if (made.result === "skip") { trouble(mine.slug, made.why ?? null); continue; }
      if (made.result === "stop") { trouble(mine.slug, made.why); break; }
      report.made += 1;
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

/** About forty moves' worth at Base's usual price. Under it the screen asks somebody to send more. */
const LOW_GAS = BigInt("100000000000000");

export async function adminDelivery(ctx: OperatorCtx): Promise<AdminDelivery> {
  const signer = await signerOf(ctx);
  const links = (await bridgeRepo.allLinks(ctx.pool)).filter((l) => l.state !== "pending" && l.contract);
  const contracts = await repo.allContracts(ctx.pool);
  const waiting = await repo.waitingCounts(ctx.pool);
  const money = signer && links.length ? await ctx.operator.gasMoney(addressOf(signer)) : null;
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
    gasLow: money === null ? null : money < LOW_GAS,
    tokens,
    sends: (await repo.recentSends(ctx.pool)).map((s) => ({ moveNo: s.moveNo, token: s.slug, state: s.state, tries: s.tries, txHash: s.txHash, reason: s.reason })),
  };
}
