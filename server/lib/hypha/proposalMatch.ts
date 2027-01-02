/**
 * DOES A HYPHA PROPOSAL DO EXACTLY WHAT THE VILLAGE'S LIST SAYS, and nothing
 * more?
 *
 * Stewards vote on the strength of this answer, so it has no "close enough".
 * Every action must be one mint of this token, for one line of the list, with
 * every line used once. Anything else is a difference, named in a
 * sentence that carries its code, so the page can say it in the reader's language.
 *
 * Pure. What the proposal holds is read by `bridgeChain.ts`.
 */
import { HYPHA_DECIMALS } from "../../../shared/hyphaBridge";
import { formatUnits } from "../base-reads";
import { MINT_SELECTOR, TRANSFER_SELECTOR } from "./abi";
import { refusalWords, type RefusalWords } from "../refuse";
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

/**
 * Could this proposal put any of the token into this wallet? Read as widely as
 * the bytes allow: anything in it touches the token, and anything in it names
 * the wallet, whatever the call is and however deep inside another one. With
 * `wei`, the same call has to hold that amount as well.
 */
export function couldReach(calls: readonly Call[], token: string, wallet: string, wei?: bigint): boolean {
  const holds = (c: Call, address: string) => c.target.toLowerCase() === address.toLowerCase() || c.data.toLowerCase().includes(address.slice(2).toLowerCase());
  const much = wei?.toString(16).padStart(64, "0") ?? "";
  return calls.some((c) => holds(c, token)) && calls.some((c) => holds(c, wallet) && c.data.toLowerCase().includes(much));
}

const amount = (wei: bigint): string => formatUnits(wei.toString(), HYPHA_DECIMALS);

/** What action `n` is, when it is not a plain mint of this token. Null when it is one. */
function notAMint(call: Call, token: string, n: number): RefusalWords | null {
  const target = call.target.toLowerCase();
  if (target !== token.toLowerCase()) return refusalWords("hypha.actionOtherContract", "Action {n} calls another contract, {target}.", { n, target });
  if (call.value !== BigInt(0)) return refusalWords("hypha.actionSendsEth", "Action {n} sends {amount} ETH from the treasury along with the call.", { n, amount: amount(call.value) });
  if (decodeMint(call.data)) return null;
  const c = readCall(call.data);
  if (c?.selector === TRANSFER_SELECTOR) {
    return refusalWords("hypha.actionTransfers", "Action {n} pays {amount} out of the treasury to {address}. The list needs Mint chosen on Hypha's form, and this is Transfer.", { n, amount: amount(c.wei), address: c.to });
  }
  return refusalWords("hypha.actionNotMint", "Action {n} asks the token for something other than a mint.", { n });
}

/**
 * Every way the proposal differs from the list. An empty answer means it
 * matches. An empty list matches nothing: there is nothing to vote for.
 * `arrived` are lines of it that were made already, so making one again is named
 * for what it is.
 */
export function proposalDifferences(calls: readonly Call[], token: string, expected: readonly ExpectedMint[], arrived: readonly ExpectedMint[] = []): RefusalWords[] {
  const problems: RefusalWords[] = [];
  if (expected.length === 0) problems.push(refusalWords("hypha.listEmpty", "The village's list has no lines."));
  if (calls.length !== expected.length) {
    problems.push(refusalWords("hypha.countsDiffer", "Actions in the proposal: {actions}. Lines on the village's list: {lines}.", { actions: calls.length, lines: expected.length }));
  }

  // Two lines may be identical, so each action uses up one line.
  const left = expected.map((e) => ({ address: e.address.toLowerCase(), wei: e.wei }));
  const extra: Array<ExpectedMint & { n: number }> = [];
  calls.forEach((call, i) => {
    const wrong = notAMint(call, token, i + 1);
    if (wrong) {
      problems.push(wrong);
      return;
    }
    const mint = decodeMint(call.data)!;
    const at = left.findIndex((l) => l.address === mint.address && l.wei === mint.wei);
    if (at >= 0) left.splice(at, 1);
    else extra.push({ ...mint, n: i + 1 });
  });

  // An action and a line for the same address are one mistake, so say it once.
  for (const mint of extra) {
    if (arrived.some((a) => a.address.toLowerCase() === mint.address && a.wei === mint.wei)) {
      problems.push(refusalWords("hypha.actionArrived", "Action {n} makes {amount} for {address} a second time. That line of the list has arrived already.", { n: mint.n, amount: amount(mint.wei), address: mint.address }));
      continue;
    }
    const at = left.findIndex((l) => l.address === mint.address);
    const { n, address } = mint;
    if (at >= 0) {
      problems.push(refusalWords("hypha.actionOtherAmount", "Action {n} makes {amount} for {address}. The list says {listed}.", { n, amount: amount(mint.wei), address, listed: amount(left[at].wei) }));
      left.splice(at, 1);
    } else {
      problems.push(refusalWords("hypha.actionNotListed", "Action {n} makes {amount} for {address}, which is on no line of the list.", { n, amount: amount(mint.wei), address }));
    }
  }
  for (const l of left) {
    problems.push(refusalWords("hypha.lineNotMade", "The list has {amount} for {address}, and the proposal does not make it.", { amount: amount(l.wei), address: l.address }));
  }
  return problems;
}
