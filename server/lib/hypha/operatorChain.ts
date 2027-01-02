/**
 * AUTOMATIC DELIVERY'S ONE READER AND SENDER (`operatorPort.ts` says what it
 * promises). It dials through the guarded client in `../base-reads.ts`.
 *
 * It holds no key: what it sends was signed by `operator.ts`, and every refusal
 * a node gives is passed on as words. A method that fails for any reason logs
 * why and answers null.
 */
import { cleanAddress } from "../../../shared/hyphaBridge";
import { baseChainClient, baseRpcUrl, rpcErrorText } from "../base-reads";
import { BRIDGE_ABI, BRIDGE_CODE_HASH, BRIDGE_CREATION_BYTES, BRIDGE_CREATION_HASH, MINTER_ABI, MOVE_MINTED_EVENT } from "./operatorAbi";
import type { OperatorChain } from "./operatorPort";
import { refusedByContract } from "./tokenKind";

type Client = NonNullable<Awaited<ReturnType<typeof baseChainClient>>>;
type Hex = `0x${string}`;

/** Blocks per log request, like the verifier's reader, and the longest stretch one question may cover. */
const LOG_STEP = 500;
const MOST_BLOCKS = 10_000;

const at = (raw: string, what: string): Hex => {
  const a = cleanAddress(raw);
  if (!a) throw new Error(`${what} is not an address`);
  return a as Hex;
};

async function settled(client: Client): Promise<number> {
  const block = await client.getBlock({ blockTag: "finalized" });
  const n = Number(block.number);
  if (block.number === null || !Number.isSafeInteger(n)) throw new Error("the node named no finalized block");
  return n;
}

/** A refusal that came with no name and no words. */
const UNNAMED = "refused";

/** The contract's own name for a refusal, or the token's words, out of whatever viem wrapped it in. Null for a node's own fault. */
function refusalOf(e: any): string | null {
  if (!refusedByContract(e)) return null;
  for (let x = e; x; x = x.cause) {
    if (x.name !== "ContractFunctionRevertedError") continue;
    const words = String(x.data?.errorName || x.reason || x.signature || "").slice(0, 120);
    return /^(execution reverted)?\.?$/i.test(words) ? UNNAMED : words;
  }
  return UNNAMED;
}

export function createOperatorChain(): OperatorChain {
  async function ask<T>(what: string, read: (client: Client) => Promise<T>): Promise<T | null> {
    try {
      const client = await baseChainClient();
      return client ? await read(client) : null;
    } catch (e) {
      console.error(`[hypha-operator] ${what} failed: ${rpcErrorText(e, baseRpcUrl())}`);
      return null;
    }
  }

  return {
    chainId: () => ask("chain id", (c) => c.getChainId()),
    finalizedBlock: () => ask("finalized block", settled),

    codeIsOurs: (contract) =>
      ask("bridge code", async (c) => {
        const { keccak256 } = await import("viem");
        const address = at(contract, "the bridge");
        const code = await c.getCode({ address, blockNumber: BigInt(await settled(c)) });
        if (code && code !== "0x") return keccak256(code) === BRIDGE_CODE_HASH;
        // Deployed minutes ago: not ours yet, and not somebody else's either.
        const now = await c.getCode({ address });
        if (now && now !== "0x") throw new Error("the contract is not settled yet");
        return false;
      }),

    deployIsOurs: (contract, txHash) =>
      ask("bridge deployment", async (c) => {
        const { keccak256 } = await import("viem");
        const hash = txHash as Hex;
        const [tx, receipt, top] = await Promise.all([c.getTransaction({ hash }), c.getTransactionReceipt({ hash }), settled(c)]);
        if (receipt.blockNumber > BigInt(top)) throw new Error("the deployment is not settled yet");
        // No `to` is what makes a transaction a deployment. A bridge made by another contract is not one we can read this way.
        if (tx.to || receipt.status !== "success" || receipt.contractAddress?.toLowerCase() !== at(contract, "the bridge")) return false;
        const end = 2 + BRIDGE_CREATION_BYTES * 2;
        return tx.input.length > end && keccak256(tx.input.slice(0, end) as Hex) === BRIDGE_CREATION_HASH;
      }),

    limits: (contract) =>
      ask("bridge limits", async (c) => {
        const on = { address: at(contract, "the bridge"), abi: BRIDGE_ABI, blockNumber: await c.getBlockNumber({ cacheTime: 0 }) } as const;
        const [token, operator, paused, cap, left, period, threshold, stewards] = await Promise.all([
          c.readContract({ ...on, functionName: "token" }),
          c.readContract({ ...on, functionName: "operator" }),
          c.readContract({ ...on, functionName: "paused" }),
          c.readContract({ ...on, functionName: "mintCapPerPeriod" }),
          c.readContract({ ...on, functionName: "capLeft" }),
          c.readContract({ ...on, functionName: "period" }),
          c.readContract({ ...on, functionName: "threshold" }),
          c.readContract({ ...on, functionName: "stewards" }),
        ]);
        return {
          token: token.toLowerCase(), operator: operator.toLowerCase(), paused, cap, left,
          periodSeconds: Number(period), threshold: Number(threshold), stewards: stewards.map((s) => s.toLowerCase()),
        };
      }),

    mayMint: (token, contract) =>
      ask("the right to mint", (c) =>
        c.readContract({ address: at(token, "the token"), abi: MINTER_ABI, functionName: "isAuthorizedMinter", args: [at(contract, "the bridge")] }),
      ),

    tryMove: (m) =>
      ask("a trial of the move", async (c) => {
        const call = {
          address: at(m.contract, "the bridge"), abi: BRIDGE_ABI, functionName: "mintMove",
          args: [BigInt(m.moveNo), at(m.to, "the wallet"), m.wei], account: at(m.from, "the key"),
        } as const;
        try {
          await c.simulateContract(call);
          return { ok: true as const, gas: await c.estimateContractGas(call) };
        } catch (e) {
          const why = refusalOf(e);
          if (why === null) throw e;
          // Not every node passes the name on. A number that is already spent is told apart from the rest, because its move may never go on a list.
          const spent = why === UNNAMED && (await c.readContract({ address: call.address, abi: BRIDGE_ABI, functionName: "moveDone", args: [call.args[0]] }));
          return { ok: false as const, why: spent ? "MoveAlreadyMade" : why };
        }
      }),

    sentCount: (address, atBlock) =>
      ask("the key's count", (c) =>
        c.getTransactionCount(atBlock === undefined ? { address: at(address, "the key"), blockTag: "latest" } : { address: at(address, "the key"), blockNumber: BigInt(atBlock) }),
      ),

    moveDone: (contract, moveNo, atBlock) =>
      ask("a move's number", (c) =>
        c.readContract({ address: at(contract, "the bridge"), abi: BRIDGE_ABI, functionName: "moveDone", args: [BigInt(moveNo)], blockNumber: BigInt(atBlock) }),
      ),

    madeSince: (contract, fromBlock) =>
      ask("the moves it made", async (c) => {
        const address = at(contract, "the bridge");
        const top = Number(await c.getBlockNumber({ cacheTime: 0 }));
        if (top < fromBlock - 1 || top - fromBlock >= MOST_BLOCKS) throw new Error(`blocks ${fromBlock} to ${top} cannot be read at once`);
        const out: bigint[] = [];
        for (let start = fromBlock; start <= top; start += LOG_STEP) {
          const logs = await c.getLogs({ address, event: MOVE_MINTED_EVENT, fromBlock: BigInt(start), toBlock: BigInt(Math.min(start + LOG_STEP - 1, top)), strict: false });
          for (const log of logs) {
            if (log.address.toLowerCase() !== address || log.args.moveNo === undefined) throw new Error("a move came back unreadable");
            if (!log.removed) out.push(log.args.moveNo);
          }
        }
        return out;
      }),

    gasMoney: (address) => ask("the key's balance", (c) => c.getBalance({ address: at(address, "the key") })),

    fees: () =>
      ask("fees", async (c) => {
        const f = await c.estimateFeesPerGas();
        return { maxFee: f.maxFeePerGas, tip: f.maxPriorityFeePerGas };
      }),

    send: (raw) =>
      ask("sending", async (c) => {
        try {
          await c.sendRawTransaction({ serializedTransaction: raw as Hex });
          return { taken: true, answer: "taken" };
        } catch (e: any) {
          // A node that answered "no" is an answer, in its own words. A node that did not answer is silence.
          for (let x = e; x; x = x.cause) {
            if (typeof x.code !== "number" || x.code >= 0) continue;
            const answer = rpcErrorText({ message: String(x.details || x.message) }, baseRpcUrl());
            if (/already known|known transaction|already imported/i.test(answer)) return { taken: true, answer: "already there" };
            return { taken: false, answer: answer.slice(0, 200) };
          }
          throw e;
        }
      }),
  };
}
