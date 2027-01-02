#!/usr/bin/env node
/**
 * DEPLOY A VILLAGE'S OWN BRIDGE CONTRACT (ops/hypha/VillageBridge.sol).
 *
 * For the engineer a village's stewards ask. It runs on your machine with your
 * own key, which pays for the deployment and has no power over the contract
 * afterwards, so it may not be a steward's too. Village OS never asks for it,
 * and it is read from the environment so it stays out of your shell's history.
 * Read ops/hypha/README.md first: the contract has had no outside review.
 *
 *   DEPLOYER_KEY=0x... BASE_RPC_URL=https://... node scripts/hypha-deploy-bridge.mjs \
 *     --token 0x...            the token's contract on Hypha
 *     --operator 0x...         the address the Hypha module shows after Make a key
 *     --stewards 0x..,0x..,0x..
 *     --threshold 2            how many stewards a change takes
 *     --cap 500                the most it may make in any one period, in whole tokens
 *     --period-hours 168
 *     [--chain 8453]           refuses to run against any other chain
 *     [--yes]                  without it, everything is checked and nothing is sent
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, encodeDeployData, formatEther, getAddress, http, isAddress, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const bridge = JSON.parse(fs.readFileSync(path.join(HERE, "../ops/hypha/VillageBridge.json"), "utf8"));

const stop = (why) => {
  console.error(`\n${why}\nNothing was sent.`);
  process.exit(1);
};
const args = process.argv.slice(2);
const value = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  const v = i >= 0 ? args[i + 1] : undefined;
  if (v && !v.startsWith("--")) return v;
  return fallback !== undefined ? fallback : stop(`--${name} is missing. The top of this file says what each one is.`);
};
const address = (raw, what) => (isAddress(raw.trim(), { strict: false }) ? getAddress(raw.trim().toLowerCase()) : stop(`${what} is not an address: ${raw}`));
const whole = (raw, what) => (/^[0-9]+$/.test(raw) ? Number(raw) : stop(`${what} must be a whole number, and it is ${raw}`));

const token = address(value("token"), "--token");
const operator = address(value("operator"), "--operator");
const stewards = value("stewards").split(",").map((s) => address(s, "A steward"));
const threshold = whole(value("threshold"), "--threshold");
const hours = whole(value("period-hours"), "--period-hours");
const wantChain = whole(value("chain", "8453"), "--chain");
const capText = value("cap");
if (!/^[0-9]+(\.[0-9]{1,18})?$/.test(capText)) stop("--cap is an amount in whole tokens, like 500");
const cap = parseUnits(capText, 18);
const rpc = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const key = (process.env.DEPLOYER_KEY ?? "").trim();
if (!/^0x[0-9a-fA-F]{64}$/.test(key)) stop("Put your own key in DEPLOYER_KEY for this one command. It is 0x and 64 letters and numbers.");

if (new Set(stewards).size !== stewards.length) stop("A steward is listed twice.");
if (stewards.includes(operator)) stop("The operator cannot be a steward: a stolen operator key would then have a steward's say.");
if (threshold < 1 || threshold > stewards.length) stop(`--threshold must be from 1 to ${stewards.length}.`);
if (hours < 1 || hours > 366 * 24) stop("--period-hours must be from 1 to 8784.");

const account = privateKeyToAccount(key);
if (stewards.includes(account.address)) stop("Your own key is one of the stewards. Deploy with a key that is nobody's in this village: whoever deploys keeps no power over the contract.");
if (account.address === operator) stop("Use your own key to deploy, never the village's.");
const probe = createPublicClient({ transport: http(rpc) });
const chainId = await probe.getChainId().catch(() => stop("The chain did not answer at BASE_RPC_URL."));
if (chainId !== wantChain) stop(`That endpoint is chain ${chainId}, and this was asked to deploy on ${wantChain}.`);
const chain = defineChain({ id: chainId, name: `chain ${chainId}`, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
const reader = createPublicClient({ chain, transport: http(rpc) });

const view = (name, outputs, inputs = []) => ({ type: "function", stateMutability: "view", name, inputs, outputs: [{ name: "", type: outputs }] });
const ask = (name, type) => reader.readContract({ address: token, abi: [view(name, type)], functionName: name }).catch(() => stop(`The token did not answer ${name}(). Is that address a token made on Hypha?`));
const [name, symbol, decimals, spaceId] = await Promise.all([ask("name", "string"), ask("symbol", "string"), ask("decimals", "uint8"), ask("spaceId", "uint256")]);
if (Number(decimals) !== 18) stop("That token does not count the way Hypha's tokens do.");
await reader
  .readContract({ address: token, abi: [view("isAuthorizedMinter", "bool", [{ name: "", type: "address" }])], functionName: "isAuthorizedMinter", args: [operator] })
  .then((already) => already && stop("The operator's own address may already make this token, with no cap and no brake. Take that right away on Hypha first."))
  .catch(() => stop("That token cannot give a contract the right to mint, so automatic delivery cannot work with it."));

// An address with code is a contract and acts by its own rules. A key that lent itself code for a while (0xef0100) is still a key.
const codes = await Promise.all(stewards.map((address) => reader.getCode({ address }).catch(() => stop(`The chain did not say what ${address} is.`))));
const contracts = stewards.filter((_, i) => codes[i] && codes[i] !== "0x" && !codes[i].startsWith("0xef0100"));

const constructorArgs = [token, operator, stewards, BigInt(threshold), cap, BigInt(hours * 3600)];
const data = encodeDeployData({ abi: bridge.abi, bytecode: bridge.bytecode, args: constructorArgs });
const [gas, fees, money] = await Promise.all([
  reader.estimateGas({ account: account.address, data }),
  reader.estimateFeesPerGas(),
  reader.getBalance({ address: account.address }),
]);

console.log(`
Token       ${name} (${symbol}), space ${spaceId}, ${token}
Operator    ${operator}
Stewards    ${stewards.join("\n            ")}
Changes     take ${threshold} of ${stewards.length} stewards. Any one of them can pause it
Cap         ${capText} ${symbol} in any ${hours} hours
Chain       ${chainId}
You pay     about ${formatEther(gas * fees.maxFeePerGas)} ether from ${account.address}, which holds ${formatEther(money)}

This contract has had no outside review.`);
if (threshold === 1 && stewards.length > 1) console.log("CARE: with a threshold of 1, any single steward can raise the cap and change the operator alone.");
if (threshold === stewards.length) console.log("CARE: every steward is needed for a change. If one key is lost nothing can ever be changed, and the space has to take the minting right away.");
for (const one of contracts) console.log(`CARE: the steward ${one} is a contract, not a person's key. If it acts only after a vote, it cannot pause the bridge at once.`);
if (cap === 0n) console.log("CARE: a cap of 0 makes nothing until the stewards raise it.");

if (!args.includes("--yes")) {
  console.log("\nEverything checks out. Nothing was sent. Run it again with --yes to deploy.");
  process.exit(0);
}
if (money < gas * fees.maxFeePerGas) stop("Your key does not hold enough ether to pay for this.");

const hash = await createWalletClient({ account, chain, transport: http(rpc) }).sendTransaction({ data, gas: (gas * 12n) / 10n });
console.log(`\nSent ${hash}. Waiting for a block...`);
const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 180_000 });
if (receipt.status !== "success" || !receipt.contractAddress) {
  console.error("The chain refused it. Nothing was deployed.");
  process.exit(1);
}
console.log(`
Done. Give these two to the stewards, for the Hypha module, Automatic delivery:

  Contract      ${getAddress(receipt.contractAddress)}
  Transaction   ${hash}

They put the contract there first. Then the space votes on Hypha to add it to the token's authorized minters.
Your own key has no power over it.`);
