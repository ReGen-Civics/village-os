/**
 * WHICH NODE ANSWERS FOR BASE. Every reading of Hypha goes through one address (`baseRpcUrl` in ../base-reads.ts), so
 * it says what was decided there and what was made there. After launch that address changes only with a second admin or
 * after the cooling-off (`TRUST_SLOTS` in ../plantingRequests.ts), and the new node has to be reading the same chain as
 * the one in use or as the public one: the same chain id, the same block, and no further back than an hour.
 *
 * WHAT THIS CHECK DOES NOT SAY. Agreeing about a block shows that the node follows the same chain. It cannot show that
 * the node will answer every later question truly, which is why a second person agrees first as well.
 */
import { PUBLIC_BASE_RPC_URL, baseChainClientAt, baseRpcUrl } from "../base-reads";
import { refusalWords, type RefusalWords } from "../refuse";

const MOST_BEHIND_S = 60 * 60;

type Client = NonNullable<Awaited<ReturnType<typeof baseChainClientAt>>>;
interface Settled { client: Client; chainId: number; number: bigint; at: number }

/** Where a node has settled to. Null when it did not answer, or the address is not one this server may dial. */
async function settledAt(url: string): Promise<Settled | null> {
  try {
    const client = await baseChainClientAt(url);
    if (!client) return null;
    const [chainId, block] = await Promise.all([client.getChainId(), client.getBlock({ blockTag: "finalized" })]);
    return { client, chainId: Number(chainId), number: block.number, at: Number(block.timestamp) };
  } catch {
    return null;
  }
}

/** Do both name the same settled block? Null when one of them did not answer. */
async function agree(a: Settled, b: Settled): Promise<boolean | null> {
  if (a.chainId !== b.chainId || b.at - a.at > MOST_BEHIND_S) return false;
  const blockNumber = a.number < b.number ? a.number : b.number;
  try {
    const [mine, theirs] = await Promise.all([a.client.getBlock({ blockNumber }), b.client.getBlock({ blockNumber })]);
    return !!mine.hash && mine.hash === theirs.hash;
  } catch {
    return null;
  }
}

/** Why this address may not answer for Base here, or null. Blank means going back to what the server falls back on. */
export async function baseNodeRefusal(value: string, env: NodeJS.ProcessEnv = process.env): Promise<RefusalWords | null> {
  const next = value.trim() || String(env.BASE_RPC_URL ?? "").trim() || PUBLIC_BASE_RPC_URL;
  const now = baseRpcUrl(env);
  if (next === PUBLIC_BASE_RPC_URL || next === now) return null;
  const candidate = await settledAt(next);
  if (!candidate) return refusalWords("hypha.nodeSilent", "That node did not answer for Base, so nothing was changed");
  let differs = false;
  for (const url of Array.from(new Set([now, PUBLIC_BASE_RPC_URL]))) {
    const known = await settledAt(url);
    const same = known && (await agree(candidate, known));
    if (same) return null;
    if (same === false) differs = true;
  }
  return differs
    ? refusalWords("hypha.nodeDiffers", "That node does not read the same chain as the one in use or the public one, so nothing was changed. Ask its provider for a Base Mainnet address")
    : refusalWords("hypha.nodeUnchecked", "Neither the node in use nor the public one answered, so the new one could not be checked and nothing was changed. Try again in a few minutes");
}
