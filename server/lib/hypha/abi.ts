/**
 * EVERY HYPHA CONTRACT FRAGMENT THIS PLATFORM READS, in one file.
 *
 * Read calls and one event. There is no write call here because the village
 * signs nothing. The shapes come from Hypha's own published source; the sources
 * themselves are not copied into this repository.
 *
 * Plain data, no import: this file is on the boot path and viem is not
 * (`scripts/check-boot-imports.mjs`).
 */

const uint = [{ name: "", type: "uint256" }] as const;
const bool = [{ name: "", type: "bool" }] as const;
const text = [{ name: "", type: "string" }] as const;
const address = [{ name: "", type: "address" }] as const;

/** Where Hypha's contracts live on Base. The platform defaults of the two address settings. */
export const BASE_PROPOSALS_ADDRESS = "0x001bA7a00a259Fb12d7936455e292a60FC2bef14";
export const BASE_SPACE_FACTORY_ADDRESS = "0xc8B8454D2F9192FeCAbc2C6F5d88F6434A2a9cd9";
/** The contract that makes Hypha's ordinary tokens, and no other kind. */
export const BASE_TOKEN_FACTORY_ADDRESS = "0x95A33EC94de2189893884DaD63eAa19f7390144a";

/** A space token: the standard reads and the settings a link is checked against. */
export const SPACE_TOKEN_ABI = [
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: text },
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: text },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint8" }] },
  { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: uint },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: uint },
  { type: "function", name: "transferable", stateMutability: "view", inputs: [], outputs: bool },
  { type: "function", name: "useTransferWhitelist", stateMutability: "view", inputs: [], outputs: bool },
  { type: "function", name: "archived", stateMutability: "view", inputs: [], outputs: bool },
  { type: "function", name: "autoMinting", stateMutability: "view", inputs: [], outputs: bool },
  { type: "function", name: "executor", stateMutability: "view", inputs: [], outputs: address },
  { type: "function", name: "spaceId", stateMutability: "view", inputs: [], outputs: uint },
  { type: "function", name: "defaultCreditLimit", stateMutability: "view", inputs: [], outputs: uint },
  { type: "function", name: "tokensForSale", stateMutability: "view", inputs: [], outputs: uint },
  // Only Hypha's other kinds of token answer these two (`tokenKind.ts`).
  { type: "function", name: "decayPercentage", stateMutability: "view", inputs: [], outputs: uint },
  { type: "function", name: "ownershipSpacesContract", stateMutability: "view", inputs: [], outputs: address },
] as const;

export const TOKEN_FACTORY_ABI = [
  { type: "function", name: "isTokenDeployedByFactory", stateMutability: "view", inputs: [{ name: "token", type: "address" }], outputs: bool },
] as const;

/** The standard transfer event. A mint comes from the zero address, a burn goes to it. */
export const TRANSFER_EVENT = {
  type: "event",
  name: "Transfer",
  inputs: [
    { name: "from", type: "address", indexed: true },
    { name: "to", type: "address", indexed: true },
    { name: "value", type: "uint256", indexed: false },
  ],
} as const;

export const SPACE_FACTORY_ABI = [
  { type: "function", name: "getSpaceExecutor", stateMutability: "view", inputs: [{ name: "_spaceId", type: "uint256" }], outputs: address },
] as const;

export const PROPOSALS_ABI = [
  { type: "function", name: "proposalCounter", stateMutability: "view", inputs: [], outputs: uint },
  { type: "function", name: "isProposalWithdrawn", stateMutability: "view", inputs: [{ name: "_proposalId", type: "uint256" }], outputs: bool },
  {
    type: "function",
    name: "getProposalCore",
    stateMutability: "view",
    inputs: [{ name: "_proposalId", type: "uint256" }],
    outputs: [
      { name: "spaceId", type: "uint256" },
      { name: "startTime", type: "uint256" },
      { name: "endTime", type: "uint256" },
      { name: "executed", type: "bool" },
      { name: "expired", type: "bool" },
      { name: "yesVotes", type: "uint256" },
      { name: "noVotes", type: "uint256" },
      { name: "totalVotingPowerAtSnapshot", type: "uint256" },
      { name: "creator", type: "address" },
      {
        name: "transactions",
        type: "tuple[]",
        components: [
          { name: "target", type: "address" },
          { name: "value", type: "uint256" },
          { name: "data", type: "bytes" },
        ],
      },
    ],
  },
] as const;

/** The first four bytes of a call: which function it asks for. */
export const MINT_SELECTOR = "0x40c10f19"; // mint(address,uint256)
export const TRANSFER_SELECTOR = "0xa9059cbb"; // transfer(address,uint256)
