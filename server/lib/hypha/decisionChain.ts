/**
 * WHAT BASE SAYS ABOUT A DECISION ON HYPHA.
 *
 * It only reads, at the finalized block, and null is "no answer"
 * (`spaceChain.ts` says the same of itself and holds the shared helpers).
 *
 * A plain agreement on Hypha is a proposal that makes exactly one call:
 * `acceptAgreement(space, this proposal)` on Hypha's agreements contract. Its
 * words are not on the chain, only on Hypha, so the chain can prove that a
 * proposal is an agreement of this space and what became of it, and a person
 * has to read whether it says what the village decided.
 */
import type { ChainSeen } from "../../../shared/hyphaDecisions";
import { PROPOSALS_ABI } from "./abi";
import { askChain, chainAddress, chainNumber, settledBlock, type ChainClient } from "./spaceChain";

/** Hypha's agreements contract on Base, and the one function of it this platform recognises. */
export const BASE_AGREEMENTS_ADDRESS = "0x83B5d4F555A68126bB302685e67767Bb7a2985F0";
export const ACCEPT_AGREEMENT_SELECTOR = "0x00176ed7"; // acceptAgreement(uint256,uint256)

export interface DecisionProposal {
  id: string;
  spaceId: string;
  /** Milliseconds, from the chain's own clock. */
  openedAt: number;
  /** When its time to vote ends, the same way. 0 when it names none. */
  endsAt: number;
  executed: boolean;
  /** Marked expired on the chain. Its end time having passed is not this. */
  expired: boolean;
  withdrawn: boolean;
  calls: Array<{ target: string; value: bigint; data: string }>;
}

export interface DecisionChain {
  chainId(): Promise<number | null>;
  /** `"none"` when Base has settled no proposal with that number. */
  proposal(id: string): Promise<DecisionProposal | "none" | null>;
  /** Every proposal the space opened from a moment on, newest first. */
  openedSince(spaceId: string, sinceMs: number): Promise<DecisionProposal[] | null>;
}

/** Proposals read at once, kind to a shared public node. */
const AT_ONCE = 5;
/** How far back one search goes, across every space on Hypha, before it says it cannot tell. */
const MAX_BACK = 3_000;
const ONE = BigInt(1);

async function read(client: ChainClient, proposals: `0x${string}`, id: bigint, blockNumber: bigint): Promise<DecisionProposal | null> {
  const on = { address: proposals, abi: PROPOSALS_ABI, args: [id], blockNumber } as const;
  const [core, withdrawn] = await Promise.all([
    client.readContract({ ...on, functionName: "getProposalCore" }),
    client.readContract({ ...on, functionName: "isProposalWithdrawn" }),
  ]);
  // The contract answers a number nobody has used with zeros.
  if (core[1] === BigInt(0)) return null;
  return {
    id: id.toString(),
    spaceId: core[0].toString(),
    openedAt: Number(core[1]) * 1000,
    endsAt: Number(core[2]) * 1000,
    executed: core[3],
    expired: core[4],
    withdrawn,
    calls: core[9].map((t) => ({ target: t.target.toLowerCase(), value: t.value, data: t.data.toLowerCase() })),
  };
}

export function createDecisionChain(proposalsAddress: () => string): DecisionChain {
  const at = () => chainAddress(proposalsAddress(), "hypha.proposals_address");
  return {
    chainId: () => askChain("chain id", (client) => client.getChainId()),

    proposal: (id) =>
      askChain("decision", async (client) => (await read(client, at(), chainNumber(id, "the proposal"), await settledBlock(client))) ?? "none"),

    openedSince: (spaceId, sinceMs) =>
      askChain("decisions", async (client) => {
        const space = chainNumber(spaceId, "the space").toString();
        const blockNumber = await settledBlock(client);
        const counter = await client.readContract({ address: at(), abi: PROPOSALS_ABI, functionName: "proposalCounter", blockNumber });
        const mine: DecisionProposal[] = [];
        // Proposals are numbered in the order they open, so reading back until one is older misses none.
        for (let id = counter, seen = 0; id > BigInt(0); ) {
          if (seen >= MAX_BACK) throw new Error(`more than ${MAX_BACK} proposals since then`);
          const ids: bigint[] = [];
          for (; id > BigInt(0) && ids.length < AT_ONCE; id -= ONE) ids.push(id);
          const found = await Promise.all(ids.map((i) => read(client, at(), i, blockNumber)));
          if (found.some((p) => p === null)) throw new Error("a numbered proposal came back empty");
          seen += ids.length;
          const page = found as DecisionProposal[];
          mine.push(...page.filter((p) => p.spaceId === space && p.openedAt >= sinceMs));
          if (page[page.length - 1].openedAt < sinceMs) break;
        }
        return mine;
      }),
  };
}

// ── What a proposal must be to carry a record ───────────────────────────────

/** Two words after the selector and nothing else. */
const ACCEPT = new RegExp(`^${ACCEPT_AGREEMENT_SELECTOR}([0-9a-f]{64})([0-9a-f]{64})$`);
/** The village's clock and the chain's may differ by this much. */
const CLOCKS_MS = 2 * 60 * 1000;

export type BindingFault = "other_space" | "too_early" | "does_more" | "not_agreement" | "wrong_number";

/**
 * Why this proposal cannot carry a record, or null when it can. Every part is
 * checked: the space, the age, that it makes one call and sends no value, that
 * the call goes to Hypha's agreements contract, and both numbers inside it.
 */
export function bindingFault(
  p: DecisionProposal,
  want: { spaceId: string; agreements: string; madeAt: number },
): BindingFault | null {
  if (p.spaceId !== want.spaceId) return "other_space";
  if (p.openedAt < want.madeAt - CLOCKS_MS) return "too_early";
  if (p.calls.length !== 1) return "does_more";
  const [call] = p.calls;
  const m = ACCEPT.exec(call.data.toLowerCase());
  if (!m || call.target.toLowerCase() !== want.agreements.toLowerCase() || call.value !== BigInt(0)) return "not_agreement";
  const [space, number] = [BigInt(`0x${m[1]}`).toString(), BigInt(`0x${m[2]}`).toString()];
  return space === want.spaceId && number === p.id ? null : "wrong_number";
}

/** A settled block is this far behind, so a vote at the last minute is seen before its time is called over. */
const SETTLING_MS = 60 * 60 * 1000;

/**
 * What became of it. `executed` always wins, because Hypha can mark one that has
 * run as expired. An end time that has passed ends nothing: one whose votes
 * sufficed still passes when somebody asks Hypha to settle it.
 */
export function seenOn(p: Pick<DecisionProposal, "executed" | "expired" | "withdrawn" | "endsAt">, now: number = Date.now()): ChainSeen {
  if (p.executed) return "passed";
  if (p.expired || p.withdrawn) return "ended";
  return p.endsAt > 0 && now > p.endsAt + SETTLING_MS ? "over" : "open";
}
