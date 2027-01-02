/**
 * THE BRIDGE'S ONE READER OF THE CHAIN (`bridgePort.ts` says what it promises).
 *
 * It dials through the guarded client in `../base-reads.ts` and only reads: no
 * key, no signature, no transaction.
 *
 * ── NULL IS "NO ANSWER" ────────────────────────────────────────────────────
 *
 * Every method that fails, for any reason, logs why and answers null. A half
 * answer is a failure too: an amount without its event, a log outside the range
 * asked for, a node that has not reached the block it is asked about.
 *
 * ── HOW A PROPOSAL IS READ ─────────────────────────────────────────────────
 *
 * Out of the proposals contract's own storage, with `getProposalCore`, which
 * returns every call the proposal will make. `ProposalCreated` carries the first
 * call only, and the transaction that created a proposal is often a smart
 * wallet's, with the real call wrapped inside, so neither is used.
 *
 * Proposals are numbered in the order they open, across every space on Hypha.
 * So the ones a space opened since a block are found by reading back from the
 * newest until one is older than that block. No gap can hide one, which a node
 * returning a short page of events could do. Age goes by the clock in the block,
 * so one opened in the very same second as that block counts as since.
 */
import { cleanAddress } from "../../../shared/hyphaBridge";
import { baseChainClient, baseRpcUrl, rpcErrorText } from "../base-reads";
import { PROPOSALS_ABI, SPACE_FACTORY_ABI, SPACE_TOKEN_ABI, TRANSFER_EVENT } from "./abi";
import type { BridgeChain, ChainTransfer, MoveMint, ProposalFacts } from "./bridgePort";
import { MOVE_MINTED_EVENT } from "./operatorAbi";
import { readTokenKind } from "./tokenKind";

/** Read at each use, so a changed setting needs no restart. */
export interface HyphaAddresses {
  proposals: string;
  spaceFactory: string;
  tokenFactory: string;
}
export type HyphaAddressesGetter = () => HyphaAddresses | Promise<HyphaAddresses>;

type Client = NonNullable<Awaited<ReturnType<typeof baseChainClient>>>;
type Hex = `0x${string}`;

/** Blocks per log request. Small enough for every provider that limits the range. */
const LOG_STEP = 500;
/** Proposals read at once, kind to a shared public node. */
const AT_ONCE = 5;
/** How far back one search goes before it gives up and says so. */
const MAX_PROPOSALS_BACK = 3_000;
/** Searches remembered: one per open list is plenty. */
const MAX_SEARCHES = 50;

function mustAddress(raw: string, what: string): Hex {
  const a = cleanAddress(raw);
  if (!a) throw new Error(`${what} is not an address`);
  return a as Hex;
}

/** A space or proposal number as the chain counts them. */
function mustId(raw: string, what: string): bigint {
  if (!/^[0-9]{1,30}$/.test(String(raw).trim())) throw new Error(`${what} is not a number`);
  return BigInt(String(raw).trim());
}

async function finalized(client: Client): Promise<number> {
  const block = await client.getBlock({ blockTag: "finalized" });
  const n = Number(block.number);
  if (block.number === null || !Number.isSafeInteger(n)) throw new Error("the node named no finalized block");
  return n;
}

/** Refuses a block the chain may still change, or this node has not reached. */
async function mustBeFinal(client: Client, block: number): Promise<bigint> {
  if (!Number.isSafeInteger(block) || block < 0) throw new Error(`not a block number: ${block}`);
  const top = await finalized(client);
  if (block > top) throw new Error(`block ${block} is past the finalized block ${top}`);
  return BigInt(block);
}

type Core = { spaceId: bigint; startTime: bigint; executed: boolean; expired: boolean; calls: ProposalFacts["calls"] };

async function readCore(client: Client, proposals: Hex, id: bigint, blockNumber: bigint): Promise<Core> {
  const r = await client.readContract({
    address: proposals, abi: PROPOSALS_ABI, functionName: "getProposalCore", args: [id], blockNumber,
  });
  return {
    spaceId: r[0],
    startTime: r[1],
    executed: r[3],
    expired: r[4],
    calls: r[9].map((t) => ({ target: t.target.toLowerCase(), value: t.value, data: t.data.toLowerCase() })),
  };
}

async function readProposal(client: Client, proposals: Hex, id: bigint, blockNumber: bigint): Promise<ProposalFacts> {
  const [core, withdrawn] = await Promise.all([
    readCore(client, proposals, id, blockNumber),
    client.readContract({ address: proposals, abi: PROPOSALS_ABI, functionName: "isProposalWithdrawn", args: [id], blockNumber }),
  ]);
  // The contract answers an unknown number with zeros. That is no proposal.
  if (core.startTime === BigInt(0)) throw new Error(`no finalized proposal ${id}`);
  return {
    id: id.toString(),
    spaceId: core.spaceId.toString(),
    executed: core.executed,
    expired: core.expired,
    withdrawn,
    calls: core.calls,
  };
}

export function createBridgeChain(addresses: HyphaAddressesGetter): BridgeChain {
  /**
   * What an earlier search already settled, so the next one reads only what is
   * new. Keyed by the starting block's HASH: another chain, or a restarted local
   * one, never shares an entry. A proposal's space never changes; its state does,
   * so that is read again every time.
   */
  const searches = new Map<string, { upTo: bigint; mine: bigint[] }>();

  async function ask<T>(what: string, read: (client: Client) => Promise<T>): Promise<T | null> {
    try {
      const client = await baseChainClient();
      if (!client) return null;
      return await read(client);
    } catch (e) {
      console.error(`[hypha-bridge] ${what} read failed: ${rpcErrorText(e, baseRpcUrl())}`);
      return null;
    }
  }

  const proposalsAddress = async (): Promise<Hex> => mustAddress((await addresses()).proposals, "hypha.proposals_address");

  return {
    chainId: () => ask("chain id", (client) => client.getChainId()),

    finalizedBlock: () => ask("finalized block", finalized),

    tokenFacts: (contract) =>
      ask("token", async (client) => {
        const address = mustAddress(contract, "the token contract");
        const blockNumber = BigInt(await finalized(client));
        const on = { address, abi: SPACE_TOKEN_ABI, blockNumber } as const;
        const factory = mustAddress((await addresses()).tokenFactory, "hypha.token_factory_address");
        const [kind, name, symbol, decimals, totalSupply, transferable, sendList, archived, autoMinting, executor, spaceId] = await Promise.all([
          readTokenKind(client, address, factory, blockNumber),
          client.readContract({ ...on, functionName: "name" }),
          client.readContract({ ...on, functionName: "symbol" }),
          client.readContract({ ...on, functionName: "decimals" }),
          client.readContract({ ...on, functionName: "totalSupply" }),
          client.readContract({ ...on, functionName: "transferable" }),
          client.readContract({ ...on, functionName: "useTransferWhitelist" }),
          client.readContract({ ...on, functionName: "archived" }),
          client.readContract({ ...on, functionName: "autoMinting" }),
          client.readContract({ ...on, functionName: "executor" }),
          client.readContract({ ...on, functionName: "spaceId" }),
        ]);
        return {
          ...kind,
          name,
          symbol,
          decimals,
          totalSupply,
          // The question is whether any holder can send it home. A send list or an
          // archived token stops them with the transferable setting still on.
          transferable: transferable && !sendList && !archived,
          autoMinting,
          executor: mustAddress(executor, "the token's executor"),
          spaceId: spaceId.toString(),
        };
      }),

    spaceExecutor: (spaceId) =>
      ask("space", async (client) => {
        const factory = mustAddress((await addresses()).spaceFactory, "hypha.space_factory_address");
        const executor = await client.readContract({
          address: factory,
          abi: SPACE_FACTORY_ABI,
          functionName: "getSpaceExecutor",
          args: [mustId(spaceId, "the space")],
          blockNumber: BigInt(await finalized(client)),
        });
        // A space that does not exist answers the zero address, which is nobody's treasury.
        const treasury = cleanAddress(executor);
        if (!treasury) throw new Error(`space ${spaceId} has no treasury`);
        return treasury;
      }),

    supply: (contract, atBlock) =>
      ask("supply", async (client) =>
        client.readContract({
          address: mustAddress(contract, "the token contract"),
          abi: SPACE_TOKEN_ABI,
          functionName: "totalSupply",
          blockNumber: await mustBeFinal(client, atBlock),
        }),
      ),

    balance: (contract, holder, atBlock) =>
      ask("balance", async (client) =>
        client.readContract({
          address: mustAddress(contract, "the token contract"),
          abi: SPACE_TOKEN_ABI,
          functionName: "balanceOf",
          args: [mustAddress(holder, "the holder")],
          blockNumber: await mustBeFinal(client, atBlock),
        }),
      ),

    transfers: (contract, fromBlock, toBlock) =>
      ask("transfers", async (client) => {
        const address = mustAddress(contract, "the token contract");
        if (!Number.isSafeInteger(fromBlock) || fromBlock < 0) throw new Error(`not a block number: ${fromBlock}`);
        // A node that is behind answers "no events" for blocks it has not seen.
        await mustBeFinal(client, toBlock);
        const out: ChainTransfer[] = [];
        for (let start = fromBlock; start <= toBlock; start += LOG_STEP) {
          const end = Math.min(start + LOG_STEP - 1, toBlock);
          const logs = await client.getLogs({
            address, event: TRANSFER_EVENT, fromBlock: BigInt(start), toBlock: BigInt(end), strict: false,
          });
          for (const log of logs) {
            const { from, to, value } = log.args;
            const block = Number(log.blockNumber);
            if (
              log.removed || log.address.toLowerCase() !== address || block < start || block > end ||
              log.transactionHash === null || log.logIndex === null ||
              from === undefined || to === undefined || value === undefined
            ) {
              throw new Error(`a transfer between blocks ${start} and ${end} came back unreadable`);
            }
            out.push({
              from: from.toLowerCase(),
              to: to.toLowerCase(),
              wei: value,
              txHash: log.transactionHash.toLowerCase(),
              logIndex: log.logIndex,
              block,
            });
          }
        }
        return out.sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
      }),

    moveMints: (contract, fromBlock, toBlock) =>
      ask("moves made by the bridge contract", async (client) => {
        const address = mustAddress(contract, "the bridge contract");
        await mustBeFinal(client, toBlock);
        const out: MoveMint[] = [];
        for (let start = fromBlock; start <= toBlock; start += LOG_STEP) {
          const end = Math.min(start + LOG_STEP - 1, toBlock);
          const logs = await client.getLogs({ address, event: MOVE_MINTED_EVENT, fromBlock: BigInt(start), toBlock: BigInt(end), strict: false });
          for (const log of logs) {
            const { moveNo, to, amount } = log.args;
            if (log.removed || log.address.toLowerCase() !== address || log.transactionHash === null || log.logIndex === null || moveNo === undefined || to === undefined || amount === undefined) {
              throw new Error(`a move between blocks ${start} and ${end} came back unreadable`);
            }
            out.push({ moveNo, to: to.toLowerCase(), wei: amount, txHash: log.transactionHash.toLowerCase(), logIndex: log.logIndex });
          }
        }
        return out;
      }),

    proposalsSince: (spaceId, fromBlock) =>
      ask("proposals", async (client) => {
        const space = mustId(spaceId, "the space");
        const proposals = await proposalsAddress();
        await mustBeFinal(client, fromBlock);
        const at = BigInt(await finalized(client));
        const since = await client.getBlock({ blockNumber: BigInt(fromBlock) });
        const counter = await client.readContract({
          address: proposals, abi: PROPOSALS_ABI, functionName: "proposalCounter", blockNumber: at,
        });

        const key = `${proposals}:${space}:${since.hash}`;
        const known = searches.get(key);
        const floor = known?.upTo ?? BigInt(0);
        const fresh: bigint[] = [];
        let read = 0;
        for (let id = counter; id > floor; ) {
          if (read >= MAX_PROPOSALS_BACK) throw new Error(`more than ${MAX_PROPOSALS_BACK} proposals since block ${fromBlock}`);
          const ids: bigint[] = [];
          for (; id > floor && ids.length < AT_ONCE; id -= BigInt(1)) ids.push(id);
          const cores = await Promise.all(ids.map((i) => readCore(client, proposals, i, at)));
          read += ids.length;
          cores.forEach((c, i) => {
            if (c.startTime >= since.timestamp && c.spaceId === space) fresh.push(ids[i]);
          });
          if (cores[cores.length - 1].startTime < since.timestamp) break;
        }
        const mine = [...(known?.mine ?? []), ...fresh.reverse()];
        // A counter below what was settled is a node that is behind: keep what we know.
        searches.delete(key);
        searches.set(key, { upTo: counter > floor ? counter : floor, mine });
        if (searches.size > MAX_SEARCHES) searches.delete(searches.keys().next().value as string);

        const out: ProposalFacts[] = [];
        for (const id of mine) out.push(await readProposal(client, proposals, id, at));
        return out;
      }),

    proposal: (id) =>
      ask("proposal", async (client) =>
        readProposal(client, await proposalsAddress(), mustId(id, "the proposal"), BigInt(await finalized(client))),
      ),
  };
}
