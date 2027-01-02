/**
 * WHAT KIND OF TOKEN A CONTRACT ON HYPHA IS, asked of the chain and never
 * guessed from a setting.
 *
 * Hypha makes several kinds, and they look alike: every kind can say that it may
 * be sent. Only the ordinary one keeps the promise this bridge makes, that what
 * went there can come back whole, sent by whoever holds it. So the village asks
 * the contract that makes ordinary tokens, and no other kind, whether it made
 * this one. A contract's code can be replaced where it stands, so what only the
 * other kinds answer to is asked as well.
 *
 * Asked on the day a token is linked and on every daily look, by the same words.
 */
import { SPACE_TOKEN_ABI, TOKEN_FACTORY_ABI } from "./abi";
import type { ChainClient } from "./spaceChain";

type Hex = `0x${string}`;

export interface TokenKind {
  /** Hypha's ordinary token, which its holders can send home whole. */
  regular: boolean;
  /** Mutual credit is on: a holder can send more than they hold, and the rest is made. */
  credit: boolean;
  /** It is for sale: a buyer's payment makes it. */
  selling: boolean;
}

/**
 * The contract itself said no, which is an answer. A node that failed is not one.
 *
 * Nodes say it in different ways: with the code kept for it, or with a general
 * one and only the word for it. The library's own name for the error follows the
 * code, so a node's fault under a general code could pass for a refusal, and a
 * plain refusal for a fault. The code and the node's own words decide.
 */
export function refusedByContract(e: any): boolean {
  for (let x = e; x; x = x.cause) {
    if (x.name === "ContractFunctionZeroDataError" || x.code === 3) return true;
    if (/\brevert(ed)?\b/i.test(`${x.details ?? ""} ${typeof x.data === "string" ? x.data : ""}`)) return true;
  }
  return false;
}

const OTHER_KINDS = ["decayPercentage", "ownershipSpacesContract"] as const;

/** Throws when the node did not answer, and the caller then knows nothing. */
export async function readTokenKind(client: ChainClient, token: Hex, factory: Hex, blockNumber: bigint): Promise<TokenKind> {
  const made = await client.readContract({ address: factory, abi: TOKEN_FACTORY_ABI, functionName: "isTokenDeployedByFactory", args: [token], blockNumber });
  if (!made) return { regular: false, credit: false, selling: false };
  const on = { address: token, abi: SPACE_TOKEN_ABI, blockNumber } as const;
  for (const functionName of OTHER_KINDS) {
    try {
      await client.readContract({ ...on, functionName });
      return { regular: false, credit: false, selling: false };
    } catch (e) {
      if (!refusedByContract(e)) throw e;
    }
  }
  const [limit, forSale] = await Promise.all([
    client.readContract({ ...on, functionName: "defaultCreditLimit" }),
    client.readContract({ ...on, functionName: "tokensForSale" }),
  ]);
  return { regular: true, credit: limit > BigInt(0), selling: forSale > BigInt(0) };
}
