/**
 * WHAT THE BRIDGE'S SCREENS READ: a member's own, and the stewards'.
 *
 * Every figure off the chain may be missing, and then it is null and the screen
 * says so. A page never waits long for one: a silent node costs these screens a
 * few seconds once, and the answer "no answer" is remembered for a moment.
 */
import type { Pool } from "mysql2/promise";
import {
  HYPHA_BRIDGE_ACCOUNT,
  HYPHA_DECIMALS,
  batchCsv,
  unitsToText,
  unitsToWei,
  weiToUnits,
  type AdminBridge,
  type AdminBridgeBatch,
  type BridgeMoveView,
  type MyBridge,
} from "../../../shared/hyphaBridge";
import * as repo from "../../repos/hyphaBridge";
import { exportHyphaPersonFor } from "../../repos/hyphaPeople";
import { exportHoldsOf, keptSlugsOf } from "../../repos/hyphaHomes";
import { goesFrom, isOnlyThere, livesOnlyOnHypha } from "./homes";
import { balanceOf, memberAccount, tokenDef } from "../ledger";
import { bridgeMode, bridgePaused, leaveRefusal, type BridgeCtx } from "./bridge";
import type { BridgeChain } from "./bridgePort";
import { arrivalsShort, asideWords, takesTwo } from "./bridgeVerify";
import { formatUnits } from "../base-reads";
import { readGameStart } from "../gameStart";
import { stringVar } from "../variables";
import { deliveryMode } from "./operator";
import { allContracts, notForTheContract } from "../../repos/hyphaOperator";
import { refusalWords } from "../refuse";

const WAIT_MS = 4_000;
const KEEP_MS = 30_000;
const MOST_KEPT = 2_000;

/** One chain reader's answers, kept for half a minute. Keyed by the reader, so a test's fake never meets another's. */
const kept = new WeakMap<BridgeChain, Map<string, { at: number; value: Promise<any> }>>();

/** The answer, or null when it takes too long to be worth waiting for. */
function soon<T>(asked: Promise<T | null>): Promise<T | null> {
  let timer: NodeJS.Timeout;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), WAIT_MS); });
  return Promise.race([asked.catch(() => null), late]).finally(() => clearTimeout(timer));
}

function keep<T>(chain: BridgeChain, key: string, read: () => Promise<T | null>): Promise<T | null> {
  const mine = kept.get(chain) ?? new Map<string, { at: number; value: Promise<any> }>();
  kept.set(chain, mine);
  const had = mine.get(key);
  if (had && Date.now() - had.at < KEEP_MS) return had.value;
  if (mine.size >= MOST_KEPT) mine.clear();
  const value = soon(read());
  mine.set(key, { at: Date.now(), value });
  return value;
}

/** Where the chain is now: null for both when it did not say. */
async function head(chain: BridgeChain): Promise<{ chainId: number | null; finalized: number | null }> {
  const chainId = await keep(chain, "id", () => chain.chainId());
  const finalized = chainId === null ? null : await keep(chain, "head", () => chain.finalizedBlock());
  return { chainId, finalized };
}

/** How far back a figure may be asked for. An ordinary node forgets older balances. */
const RECENT = 1_000;

/**
 * The block a token's figures are read at: the one the village's own books have
 * reached. Read anywhere later, a token that came home a minute ago would count
 * in both places, and the page would say the books disagree when they do not.
 */
function blockFor(link: repo.LinkRow, at: { chainId: number | null; finalized: number | null }): number | null {
  if (at.finalized === null || at.chainId !== link.chainId) return null;
  return link.state === "linked" && at.finalized - link.scanBlock <= RECENT ? link.scanBlock : at.finalized;
}

const moveView = (m: repo.MoveRow, contractNext = false): BridgeMoveView => ({
  id: m.id, moveNo: m.moveNo, direction: m.direction, token: m.slug, units: m.units, state: m.state, createdAt: m.createdAt, txHash: m.txHash,
  ...(m.state === "listed" && !m.batchId ? { byContract: true } : {}),
  ...(m.state === "held" && contractNext ? { contractNext } : {}),
});

/**
 * One member's bridge: their wallet, their tokens in both places, their moves.
 * What they hold there is asked of every wallet they ever had here. One they
 * stopped using is still theirs, and so is what is in it.
 */
export async function myBridge(ctx: BridgeCtx, userId: string): Promise<MyBridge> {
  const { pool, chain } = ctx;
  const wallets = await repo.walletsOf(pool, userId);
  const wallet = wallets.find((w) => w.active) ?? null;
  const moves = await repo.movesOfMember(pool, userId);
  const links = (await repo.allLinks(pool)).filter((l) => l.state !== "pending");
  const kept = await keptSlugsOf(pool, userId);
  const armed = deliveryMode() === "automatic" ? (await allContracts(pool)).filter((c) => c.state === "armed").map((c) => c.slug) : [];
  const delivered = new Set(links.filter((l) => l.state === "linked" && armed.includes(l.slug)).map((l) => l.slug));
  const forAList = await notForTheContract(pool, moves.filter((m) => m.state === "held" && delivered.has(m.slug)).map((m) => m.id));
  const at = links.length && wallets.length ? await head(chain) : { chainId: null, finalized: null };
  const tokens = await Promise.all(
    links.flatMap((link) => {
      const def = tokenDef(link.slug);
      if (!def) return [];
      return [(async () => {
        const open = moves.some((m) => m.slug === link.slug && (m.state === "held" || m.state === "listed"));
        const refusal = leaveRefusal(ctx, link, def);
        const reason = refusal
          ?? (!wallet ? refusalWords("hypha.noWallet", "Ask a steward to link your Hypha wallet first")
            : open ? refusalWords("hypha.moveOpen", "You already have a move of {name} on its way. Wait for it, or cancel it first", { name: def.name }) : null);
        const block = blockFor(link, at);
        const inWallets = (await Promise.all(wallets.map(async (w) => {
          const wei = link.contract && block !== null ? await keep(chain, `${link.contract}:${w.address}:${block}`, () => chain.balance(link.contract!, w.address, block)) : null;
          return { address: w.address, linked: w.active, units: wei === null ? null : unitsOf(wei, def.decimals) };
        }))).filter((w) => w.linked || (w.units ?? 0) > 0 || (w.units === null && moves.some((m) => m.slug === link.slug && m.state === "confirmed" && m.address === w.address)));
        const onlyThere = isOnlyThere(link);
        const from = goesFrom(userId);
        return {
          slug: link.slug,
          name: def.name,
          decimals: def.decimals,
          balance: await balanceOf(pool, memberAccount(userId), link.slug),
          canMove: reason === null,
          reason,
          onHypha: !inWallets.length || inWallets.some((w) => w.units === null) ? null : inWallets.reduce((s, w) => s + w.units!, 0),
          inWallets,
          stopped: link.state === "quarantined",
          contract: link.contract,
          // While a token is stopped nobody is told to send it anywhere.
          homeAddress: link.state === "linked" ? link.bridgeAddress : null,
          byContract: delivered.has(link.slug),
          onlyThere,
          worksHere: onlyThere && !livesOnlyOnHypha(link.slug, userId),
          goesFrom: from && from.getTime() > Date.now() ? from.toISOString() : null,
          keptHere: kept.has(link.slug),
        };
      })()];
    }),
  );
  return {
    mode: bridgeMode(),
    paused: bridgePaused(),
    moduleOn: ctx.moduleOn,
    wallet: wallet ? { address: wallet.address, proof: wallet.proof, spoken: wallet.spoken } : null,
    tokens,
    moves: moves.map((m) => moveView(m, delivered.has(m.slug) && !forAList.has(m.id))),
  };
}

function unitsOf(wei: bigint, decimals: number): number | null {
  try {
    return weiToUnits(wei, decimals).units;
  } catch {
    return null;
  }
}

/** The stewards' page, whole. */
export async function adminBridge(ctx: BridgeCtx, nameOf: (userId: string) => Promise<string | null>, viewer: string | null = null): Promise<AdminBridge> {
  const { pool, chain } = ctx;
  const links = await repo.allLinks(pool);
  const network = links.length ? await head(chain) : { chainId: null, finalized: null };
  const waiting = new Map((await repo.openOutRows(pool)).map((r) => [r.slug, r.units]));
  const unclaimed = await repo.unclaimedMoves(pool);
  const again = await repo.finishedToWatch(pool);
  const names = new Map<string, string>();
  const named = async (userId: string | null): Promise<string> => {
    if (!userId) return "";
    if (!names.has(userId)) names.set(userId, (await nameOf(userId)) ?? "A departed member");
    return names.get(userId)!;
  };

  const linkViews = await Promise.all(links.map(async (l) => {
    const def = tokenDef(l.slug);
    const decimals = def?.decimals ?? 0;
    const out = await balanceOf(pool, HYPHA_BRIDGE_ACCOUNT, l.slug);
    const block = blockFor(l, network);
    const readable = l.contract && l.bridgeAddress && block !== null;
    const supply = readable ? await keep(chain, `${l.contract}:supply:${block}`, () => chain.supply(l.contract!, block)) : null;
    const treasury = supply !== null ? await keep(chain, `${l.contract}:${l.bridgeAddress}:${block}`, () => chain.balance(l.contract!, l.bridgeAddress!, block!)) : null;
    const circulating = supply === null || treasury === null ? null : supply - treasury;
    const short = l.state === "linked" ? await arrivalsShort(pool, l, decimals, unclaimed, waiting.get(l.slug) ?? 0) : null;
    return {
      slug: l.slug,
      name: def?.name ?? l.slug,
      state: l.state,
      reasons: l.reasons,
      contract: l.contract,
      spaceId: l.spaceId,
      bridgeAddress: l.bridgeAddress,
      canMove: l.canMove,
      prepared: l.prepared,
      home: l.home,
      out,
      inFlight: waiting.get(l.slug) ?? 0,
      supply: supply === null ? null : unitsOf(supply, decimals),
      circulating: circulating === null ? null : unitsOf(circulating, decimals),
      agree: circulating === null ? null : circulating <= unitsToWei(Math.max(0, out), decimals),
      unclaimed: unclaimed.reduce((s, m) => s + (m.slug === l.slug ? m.units : 0), 0),
      short: short ? formatUnits(short.toString(), HYPHA_DECIMALS) : null,
      alsoOpen: Array.from(new Set(again.flatMap((b) => (b.slug === l.slug ? b.alsoOpen ?? [] : [])))),
    };
  }));

  const batches: AdminBridgeBatch[] = [];
  for (const b of [...(await repo.openBatches(pool)), ...(await repo.closedBatches(pool))]) {
    const decimals = tokenDef(b.slug)?.decimals ?? 0;
    const lines: AdminBridgeBatch["lines"] = [];
    for (const m of await repo.movesOfBatch(pool, b.id)) {
      lines.push({ moveNo: m.moveNo, name: await named(m.userId), address: m.address, amount: unitsToText(m.units, decimals), arrived: m.state === "confirmed" });
    }
    // The file of an open list holds what still waits. A line that has arrived would be made a second time.
    const file = b.state === "listed" || b.state === "published" ? lines.filter((l) => !l.arrived) : lines;
    batches.push({ id: b.id, token: b.slug, state: b.state, lines, csv: batchCsv(file), proposalId: b.proposalId, check: b.lastCheck });
  }

  const wallets: AdminBridge["wallets"] = [];
  for (const w of await repo.allWallets(pool)) {
    wallets.push({ userId: w.userId, name: await named(w.userId), address: w.address, proof: w.proof, active: w.active, spoken: w.spoken });
  }

  const arrivals: AdminBridge["unclaimed"] = [];
  for (const m of unclaimed) {
    arrivals.push({
      id: m.id, token: m.slug, units: m.units, wei: m.wei.toString(), address: m.address, txHash: m.txHash, note: asideWords(m.note),
      takesTwo: await takesTwo(pool, m),
      asked: m.asked && { by: await named(m.asked.by), mine: m.asked.by === viewer, userId: m.asked.userId, person: await named(m.asked.userId), why: m.asked.why },
    });
  }

  return {
    mode: bridgeMode(),
    paused: bridgePaused(),
    moduleOn: ctx.moduleOn,
    network,
    space: { id: stringVar("hypha.space_id").trim(), fixed: (await readGameStart(pool)).started },
    links: linkViews,
    batches,
    wallets,
    unclaimed: arrivals,
  };
}

/** Everything the bridge's tables hold about one member, for their own download. */
export const exportHyphaBridge = async (pool: Pool, userId: string) => ({ ...(await repo.exportHyphaBridgeFor(pool, userId)), keptHere: await exportHoldsOf(pool, userId), ...(await exportHyphaPersonFor(pool, userId)) });
