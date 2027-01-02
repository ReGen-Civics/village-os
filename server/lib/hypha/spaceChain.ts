/**
 * WHAT BASE SAYS ABOUT A HYPHA SPACE: who is in it, how it votes, and whether
 * it is paid for. Shared by every part of the Hypha module that asks.
 *
 * It only reads, through the guarded client in `../base-reads.ts`, and at the
 * finalized block like `bridgeChain.ts`. Null is "no answer" and never "none":
 * an empty space and a silent node are different facts, and no caller may take
 * one for the other.
 */
import { cleanAddress } from "../../../shared/hyphaBridge";
import { baseChainClient, baseRpcUrl, rpcErrorText } from "../base-reads";

/** Where Hypha records what each space has paid for, on Base. */
export const BASE_SPACE_PAYMENTS_ADDRESS = "0x4B61250c8F19BA96C473c65022453E95176b0139";

const uint = (name: string) => ({ name, type: "uint256" }) as const;
const spaceIn = [uint("_spaceId")] as const;

export const SPACE_DETAILS_ABI = [
  {
    type: "function",
    name: "getSpaceDetails",
    stateMutability: "view",
    inputs: spaceIn,
    outputs: [
      uint("unity"),
      uint("quorum"),
      uint("votingPowerSource"),
      { name: "tokenAddresses", type: "address[]" },
      { name: "members", type: "address[]" },
      uint("exitMethod"),
      uint("joinMethod"),
      uint("createdAt"),
      { name: "creator", type: "address" },
      { name: "executor", type: "address" },
    ],
  },
] as const;

export const SPACE_PAYMENTS_ABI = [
  { type: "function", name: "isSpaceActive", stateMutability: "view", inputs: spaceIn, outputs: [{ name: "", type: "bool" }] },
  { type: "function", name: "getSpaceExpiryTime", stateMutability: "view", inputs: spaceIn, outputs: [uint("")] },
  { type: "function", name: "hasUsedFreeTrial", stateMutability: "view", inputs: spaceIn, outputs: [{ name: "", type: "bool" }] },
] as const;

export interface SpaceFacts {
  /** Lowercase wallet addresses, as the space lists them. */
  members: string[];
  /** Percent of the voting power that must vote. */
  quorum: number;
  /** Percent of the votes cast that must be yes. */
  unity: number;
  /** 2 is one member, one vote. */
  votingPowerSource: number;
  /** 2 is joining by proposal. */
  joinMethod: number;
  /** The address that acts for the space: its treasury. */
  executor: string;
  creator: string;
}

export interface SpaceSubscription {
  /** Proposals and votes work right now. */
  active: boolean;
  /** When it runs out, or ran out, as an ISO instant. Null when nothing was ever paid or tried. */
  paidUntil: string | null;
  /** The first proposal still starts Hypha's free trial. */
  trialLeft: boolean;
}

export interface SpaceChain {
  spaceFacts(spaceId: string): Promise<SpaceFacts | null>;
  subscription(spaceId: string): Promise<SpaceSubscription | null>;
}

/** Read at each use, so a changed setting needs no restart. */
export interface SpaceAddresses {
  spaceFactory: string;
  /** Blank or absent means the one on Base. */
  payments?: string;
}

export type ChainClient = NonNullable<Awaited<ReturnType<typeof baseChainClient>>>;

/** One question to the chain. Anything that goes wrong is logged and answers null. */
export async function askChain<T>(what: string, read: (client: ChainClient) => Promise<T>): Promise<T | null> {
  try {
    const client = await baseChainClient();
    return client ? await read(client) : null;
  } catch (e) {
    console.error(`[hypha] ${what} read failed: ${rpcErrorText(e, baseRpcUrl())}`);
    return null;
  }
}

/** The newest block the chain can no longer change. */
export async function settledBlock(client: ChainClient): Promise<bigint> {
  const { number } = await client.getBlock({ blockTag: "finalized" });
  if (number === null) throw new Error("the node named no finalized block");
  return number;
}

export function chainAddress(raw: string, what: string): `0x${string}` {
  const a = cleanAddress(raw);
  if (!a) throw new Error(`${what} is not an address`);
  return a as `0x${string}`;
}

/** A space or proposal number as the chain counts them. */
export function chainNumber(raw: string, what: string): bigint {
  const s = String(raw ?? "").trim();
  if (!/^[1-9][0-9]{0,29}$/.test(s)) throw new Error(`${what} is not a number`);
  return BigInt(s);
}

export function createSpaceChain(addresses: () => SpaceAddresses | Promise<SpaceAddresses>): SpaceChain {
  return {
    spaceFacts: (spaceId) =>
      askChain("space", async (client) => {
        const d = await client.readContract({
          address: chainAddress((await addresses()).spaceFactory, "hypha.space_factory_address"),
          abi: SPACE_DETAILS_ABI,
          functionName: "getSpaceDetails",
          args: [chainNumber(spaceId, "the space")],
          blockNumber: await settledBlock(client),
        });
        // A space that does not exist answers zeros, and nobody acts for it.
        const executor = cleanAddress(d[9]);
        if (!executor) throw new Error(`there is no space ${spaceId}`);
        return {
          unity: Number(d[0]),
          quorum: Number(d[1]),
          votingPowerSource: Number(d[2]),
          members: d[4].map((m) => m.toLowerCase()),
          joinMethod: Number(d[6]),
          creator: d[8].toLowerCase(),
          executor,
        };
      }),

    subscription: (spaceId) =>
      askChain("space subscription", async (client) => {
        const on = {
          address: chainAddress((await addresses()).payments || BASE_SPACE_PAYMENTS_ADDRESS, "hypha.space_payments_address"),
          abi: SPACE_PAYMENTS_ABI,
          args: [chainNumber(spaceId, "the space")],
          blockNumber: await settledBlock(client),
        } as const;
        const [active, until, trialUsed] = await Promise.all([
          client.readContract({ ...on, functionName: "isSpaceActive" }),
          client.readContract({ ...on, functionName: "getSpaceExpiryTime" }),
          client.readContract({ ...on, functionName: "hasUsedFreeTrial" }),
        ]);
        return {
          active,
          paidUntil: until === BigInt(0) ? null : new Date(Number(until) * 1000).toISOString(),
          trialLeft: !trialUsed,
        };
      }),
  };
}
