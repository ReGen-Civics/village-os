/**
 * WHAT THE DAILY LOOK ASKS BASE about a linked token: the settings a link was
 * checked against, the code it runs, and who may make more of it.
 *
 * Reads only, at a finalized block, through the one guarded client. Null is "no
 * answer", and the look then changes nothing. The space's own facts come from
 * `spaceChain.ts`.
 *
 * WHO MAY MAKE MORE. The contract answers yes or no for one address and has no
 * list. So the addresses asked about are the ones a grant was ever announced
 * for, the ones seen before, the space's members, and whoever keeps the contract.
 * One of these not being found proves nothing, which is why the verifier still
 * matches every single mint to a line.
 */
import { createSpaceChain, askChain, chainAddress, settledBlock, type SpaceAddresses, type SpaceChain } from "./spaceChain";
import { readTokenKind, refusedByContract, type TokenKind } from "./tokenKind";

const bool = [{ name: "", type: "bool" }] as const;
const address = [{ name: "", type: "address" }] as const;
const view = { type: "function", stateMutability: "view", inputs: [] } as const;

export const TOKEN_WATCH_ABI = [
  { ...view, name: "transferable", outputs: bool },
  { ...view, name: "useTransferWhitelist", outputs: bool },
  { ...view, name: "archived", outputs: bool },
  { ...view, name: "autoMinting", outputs: bool },
  { ...view, name: "executor", outputs: address },
  { ...view, name: "owner", outputs: address },
  { ...view, name: "transferHelper", outputs: address },
  { type: "function", name: "isAuthorizedMinter", stateMutability: "view", inputs: address, outputs: bool },
] as const;

export const MINTER_EVENT = {
  type: "event",
  name: "AuthorizedMinterUpdated",
  inputs: [{ name: "account", type: "address", indexed: true }, { name: "allowed", type: "bool", indexed: false }],
} as const;

/** Where a replaceable contract keeps the address of its code (EIP-1967). */
const CODE_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const NOBODY = `0x${"0".repeat(40)}` as const;
const LOG_STEP = 500;
/** Steps in one look: more than two days of Base. A longer gap is read over several looks. */
const MAX_STEPS = 200;

export interface TokenWatchFacts extends TokenKind {
  transferable: boolean;
  sendList: boolean;
  archived: boolean;
  autoMinting: boolean;
  executor: string;
  owner: string;
  /** The one address the contract lets move anybody's tokens without asking them. Empty when it has none. Absent from a look taken before this was read. */
  helper?: string;
  /** The code it runs. Empty when it is not a replaceable contract. */
  code: string;
  /** Everybody asked about who may make more of it. */
  minters: string[];
  /** Everybody a grant was ever announced for, to ask about next time. */
  announced: string[];
  /** The last block read for announcements. */
  toBlock: number;
}

export interface WatchChain extends SpaceChain {
  token(contract: string, ask: { fromBlock: number; people: readonly string[] }): Promise<TokenWatchFacts | null>;
}

/** Read at each use, so a changed setting needs no restart. */
export type WatchAddresses = SpaceAddresses & { tokenFactory: string };

export function createWatchChain(addresses: () => WatchAddresses | Promise<WatchAddresses>): WatchChain {
  return {
    ...createSpaceChain(addresses),

    token: (contract, { fromBlock, people }) =>
      askChain("token watch", async (client) => {
        const at = chainAddress(contract, "the token contract");
        const blockNumber = await settledBlock(client);
        // An older answer than the last one would read a change as undone, or as made again.
        if (Number(blockNumber) < fromBlock - 1) throw new Error("the node is behind the last look");
        const on = { address: at, abi: TOKEN_WATCH_ABI, blockNumber } as const;
        const factory = chainAddress((await addresses()).tokenFactory, "hypha.token_factory_address");
        const [kind, transferable, sendList, archived, autoMinting, executor, owner, helper, slot] = await Promise.all([
          readTokenKind(client, at, factory, blockNumber),
          client.readContract({ ...on, functionName: "transferable" }),
          client.readContract({ ...on, functionName: "useTransferWhitelist" }),
          client.readContract({ ...on, functionName: "archived" }),
          client.readContract({ ...on, functionName: "autoMinting" }),
          client.readContract({ ...on, functionName: "executor" }),
          client.readContract({ ...on, functionName: "owner" }),
          // An older token has no such right at all.
          client.readContract({ ...on, functionName: "transferHelper" }).catch((e) => { if (refusedByContract(e)) return NOBODY; throw e; }),
          client.getStorageAt({ address: at, slot: CODE_SLOT, blockNumber }),
        ]);

        // A day of blocks before the first look, and everything since the last one after that.
        const top = Number(blockNumber);
        let reached = fromBlock > 0 ? fromBlock - 1 : Math.max(0, top - 50_000);
        const announced = new Set<string>();
        for (let i = 0; i < MAX_STEPS && reached < top; i++) {
          const to = Math.min(reached + LOG_STEP, top);
          const logs = await client.getLogs({ address: at, event: MINTER_EVENT, fromBlock: BigInt(reached + 1), toBlock: BigInt(to), strict: false });
          for (const l of logs) {
            if (!l.args.account) throw new Error("a minter announcement came back unreadable");
            announced.add(l.args.account.toLowerCase());
          }
          reached = to;
        }

        const ask = Array.from(new Set([...people.map((p) => p.toLowerCase()), ...Array.from(announced), owner.toLowerCase()])).filter((a) => a !== NOBODY);
        const minters: string[] = [];
        try {
          for (const a of ask) {
            if (await client.readContract({ ...on, functionName: "isAuthorizedMinter", args: [chainAddress(a, "a minter")] })) minters.push(a);
          }
        } catch (e) {
          // An older token has no such right at all.
          if (!refusedByContract(e)) throw e;
        }
        const code = slot && !/^0x0*$/.test(slot) ? `0x${slot.slice(-40).toLowerCase()}` : "";
        return {
          ...kind,
          transferable, sendList, archived, autoMinting, executor: executor.toLowerCase(), owner: owner.toLowerCase(), helper: helper === NOBODY ? "" : helper.toLowerCase(), code,
          minters: minters.sort(), announced: Array.from(announced).sort(), toBlock: reached,
        };
      }),
  };
}
