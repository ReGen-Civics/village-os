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
 *
 * A LONG WALK IS FINISHED OVER SEVERAL RUNS. How many proposals other spaces open
 * is nobody's here to decide. So each number is read once and kept, whoever asks
 * and from whichever block, and a walk too long for one call goes on from where
 * it was at the next.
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
/** New numbers looked at in one call. The next call goes on from there. */
const MOST_NUMBERS = 3_000;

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

/** The newest block this node has, never one it remembers. */
const newest = async (client: Client): Promise<number> => Number(await client.getBlockNumber({ cacheTime: 0 }));

/** Refuses a block this node has not reached. */
async function mustBeReached(client: Client, block: number): Promise<void> {
  const top = await newest(client);
  if (!Number.isSafeInteger(block) || block > top) throw new Error(`block ${block} is past the newest block ${top}`);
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

const ONE = BigInt(1);

/**
 * The proposals of one contract as far as they were read: every number from
 * `bottom` to `top`, with none missing between them, each at a settled block. A
 * proposal's space and the second it opened never change, so they are kept. Its
 * state does, so that is read again every time.
 *
 * `hash` is the settled block this was last read at. Another chain, or a local one
 * that was started again, has another block there, and then nothing is kept.
 */
interface Book {
  proposals: Hex;
  block: bigint;
  hash: string;
  top: bigint;
  bottom: bigint;
  /** When the proposal numbered `bottom` opened. Null while none was read. */
  bottomTime: bigint | null;
  opened: Map<bigint, { space: bigint; time: bigint }>;
}

/** Read these numbers, a few at once, and hand each group over as it arrives. */
async function readNumbers(client: Client, proposals: Hex, ids: readonly bigint[], at: bigint, keep: (got: Array<{ id: bigint; core: Core }>) => void): Promise<void> {
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    const some = ids.slice(i, i + AT_ONCE);
    const cores = await Promise.all(some.map((id) => readCore(client, proposals, id, at)));
    keep(some.map((id, n) => ({ id, core: cores[n] })));
  }
}

export function createBridgeChain(addresses: HyphaAddressesGetter): BridgeChain {
  let book: Book | null = null;
  /** One reading of the book at a time, or two would leave a gap between what each of them found. */
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
    const mine = turn.then(run);
    turn = mine.catch(() => undefined);
    return mine;
  };

  const countAt = (client: Client, proposals: Hex, blockNumber: bigint) =>
    client.readContract({ address: proposals, abi: PROPOSALS_ABI, functionName: "proposalCounter", blockNumber });

  /** Bring the book up to this settled block, and back to this second. Throws when there is more to read, and keeps what was read. */
  async function readBook(client: Client, proposals: Hex, settled: bigint, since: bigint): Promise<Book> {
    const same = book && book.proposals === proposals && (await client.getBlock({ blockNumber: book.block })).hash === book.hash;
    const { hash } = await client.getBlock({ blockNumber: settled });
    const counter = await countAt(client, proposals, settled);
    const b: Book = same && book ? book : { proposals, block: settled, hash: hash!, top: counter, bottom: counter + ONE, bottomTime: null, opened: new Map() };
    book = b;
    if (settled > b.block) Object.assign(b, { block: settled, hash });
    let left = MOST_NUMBERS;
    const tooMany = () => new Error(`more than ${MOST_NUMBERS} proposals to look at, so the rest is read next time`);
    const note = (got: Array<{ id: bigint; core: Core }>) => {
      for (const { id, core } of got) b.opened.set(id, { space: core.spaceId, time: core.startTime });
      left -= got.length;
    };

    while (b.top < counter) {
      if (left <= 0) throw tooMany();
      const ids: bigint[] = [];
      for (let id = b.top + ONE; id <= counter && ids.length < AT_ONCE; id += ONE) ids.push(id);
      await readNumbers(client, proposals, ids, settled, note);
      b.top = ids[ids.length - 1];
    }
    while (b.bottom > ONE && (b.bottomTime === null || b.bottomTime >= since)) {
      if (left <= 0) throw tooMany();
      const ids: bigint[] = [];
      for (let id = b.bottom - ONE; id > BigInt(0) && ids.length < AT_ONCE; id -= ONE) ids.push(id);
      await readNumbers(client, proposals, ids, settled, note);
      b.bottom = ids[ids.length - 1];
      b.bottomTime = b.opened.get(b.bottom)!.time;
    }
    return b;
  }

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
    latestBlock: () => ask("newest block", newest),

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

    transfers: (contract, fromBlock, toBlock, unsettled = false) =>
      ask("transfers", async (client) => {
        const address = mustAddress(contract, "the token contract");
        if (!Number.isSafeInteger(fromBlock) || fromBlock < 0) throw new Error(`not a block number: ${fromBlock}`);
        // A node that is behind answers "no events" for blocks it has not seen.
        await (unsettled ? mustBeReached : mustBeFinal)(client, toBlock);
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

    proposalsSince: (spaceId, fromBlock, unsettled = false) =>
      ask("proposals", async (client) => {
        const space = mustId(spaceId, "the space");
        const proposals = await proposalsAddress();
        await mustBeFinal(client, fromBlock);
        const settled = BigInt(await finalized(client));
        const since = (await client.getBlock({ blockNumber: BigInt(fromBlock) })).timestamp;
        const read = await inTurn(() => readBook(client, proposals, settled, since));
        const mine = Array.from(read.opened).filter(([, p]) => p.space === space && p.time >= since).map(([id]) => id);

        // What is not settled is looked at again every time, and never kept.
        const at = unsettled ? BigInt(await newest(client)) : settled;
        if (unsettled) {
          const top = await countAt(client, proposals, at);
          if (top - read.top > BigInt(MOST_NUMBERS)) throw new Error("too many proposals in the newest blocks to look at");
          const fresh: bigint[] = [];
          for (let id = read.top + ONE; id <= top; id += ONE) fresh.push(id);
          await readNumbers(client, proposals, fresh, at, (got) => mine.push(...got.filter((g) => g.core.spaceId === space && g.core.startTime >= since).map((g) => g.id)));
        }

        mine.sort((x, y) => (x < y ? -1 : 1));
        const out: ProposalFacts[] = [];
        for (let i = 0; i < mine.length; i += AT_ONCE) {
          out.push(...(await Promise.all(mine.slice(i, i + AT_ONCE).map((id) => readProposal(client, proposals, id, at)))));
        }
        return out;
      }),

    proposal: (id) =>
      ask("proposal", async (client) =>
        readProposal(client, await proposalsAddress(), mustId(id, "the proposal"), BigInt(await finalized(client))),
      ),
  };
}
