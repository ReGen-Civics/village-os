/**
 * DOES A HYPHA PROPOSAL DO EXACTLY WHAT THE VILLAGE'S LIST SAYS, and nothing
 * more?
 *
 * Stewards vote on the strength of this answer, so it has no "close enough".
 * Every action must be one mint of this token, for one line of the list, with
 * every line used once. Anything else is a difference, named in a sentence.
 *
 * Pure. What the proposal holds is read by `bridgeChain.ts`.
 */
import { HYPHA_DECIMALS } from "../../../shared/hyphaBridge";
import { formatUnits } from "../base-reads";
import { MINT_SELECTOR, TRANSFER_SELECTOR } from "./abi";
import type { ProposalFacts } from "./bridgePort";

export interface ExpectedMint {
  address: string;
  wei: bigint;
}

type Call = ProposalFacts["calls"][number];

/** An (address, uint256) call and nothing after it: selector, two words, in hex. */
const ADDRESS_AMOUNT = /^(0x[0-9a-f]{8})0{24}([0-9a-f]{40})([0-9a-f]{64})$/;

function readCall(data: string): { selector: string; to: string; wei: bigint } | null {
  const m = ADDRESS_AMOUNT.exec(data.toLowerCase());
  return m ? { selector: m[1], to: `0x${m[2]}`, wei: BigInt(`0x${m[3]}`) } : null;
}

/** `mint(address,uint256)` read out of a call, or null when the call is anything else. */
export function decodeMint(data: string): ExpectedMint | null {
  const c = readCall(data);
  return c && c.selector === MINT_SELECTOR ? { address: c.to, wei: c.wei } : null;
}

/** Does any action of this proposal call the token? */
export function touchesToken(calls: readonly Call[], token: string): boolean {
  return calls.some((c) => c.target.toLowerCase() === token.toLowerCase());
}

const amount = (wei: bigint): string => formatUnits(wei.toString(), HYPHA_DECIMALS);
const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** What one action is, when it is not a plain mint of this token. Null when it is one. */
function notAMint(call: Call, token: string): string | null {
  if (call.target.toLowerCase() !== token.toLowerCase()) return `calls another contract, ${call.target.toLowerCase()}`;
  if (call.value !== BigInt(0)) return `sends ${amount(call.value)} ETH from the treasury along with the call`;
  if (decodeMint(call.data)) return null;
  const c = readCall(call.data);
  if (c?.selector === TRANSFER_SELECTOR) {
    return `pays ${amount(c.wei)} out of the treasury to ${c.to}. The list needs Mint chosen on Hypha's form, and this is Transfer`;
  }
  return "asks the token for something other than a mint";
}

/**
 * Every way the proposal differs from the list. An empty answer means it
 * matches. An empty list matches nothing: there is nothing to vote for.
 */
export function proposalDifferences(calls: readonly Call[], token: string, expected: readonly ExpectedMint[]): string[] {
  const problems: string[] = [];
  if (expected.length === 0) problems.push("The village's list has no lines.");
  if (calls.length !== expected.length) {
    problems.push(
      `The proposal has ${count(calls.length, "action", "actions")} and the village's list has ${count(expected.length, "line", "lines")}.`,
    );
  }

  // Two lines may be identical, so each action uses up one line.
  const left = expected.map((e) => ({ address: e.address.toLowerCase(), wei: e.wei }));
  const extra: Array<ExpectedMint & { n: number }> = [];
  calls.forEach((call, i) => {
    const wrong = notAMint(call, token);
    if (wrong) {
      problems.push(`Action ${i + 1} ${wrong}.`);
      return;
    }
    const mint = decodeMint(call.data)!;
    const at = left.findIndex((l) => l.address === mint.address && l.wei === mint.wei);
    if (at >= 0) left.splice(at, 1);
    else extra.push({ ...mint, n: i + 1 });
  });

  // An action and a line for the same address are one mistake, so say it once.
  for (const mint of extra) {
    const at = left.findIndex((l) => l.address === mint.address);
    if (at >= 0) {
      problems.push(`Action ${mint.n} makes ${amount(mint.wei)} for ${mint.address}. The list says ${amount(left[at].wei)}.`);
      left.splice(at, 1);
    } else {
      problems.push(`Action ${mint.n} makes ${amount(mint.wei)} for ${mint.address}, which is on no line of the list.`);
    }
  }
  for (const l of left) problems.push(`The list has ${amount(l.wei)} for ${l.address}, and the proposal does not make it.`);
  return problems;
}
