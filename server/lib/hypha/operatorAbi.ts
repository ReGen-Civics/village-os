/**
 * THE VILLAGE'S OWN BRIDGE CONTRACT, as the server knows it: the calls it
 * makes, the event it reads, and the hash of the code we publish.
 *
 * The source is ops/hypha/VillageBridge.sol and the compiled form beside it is
 * VillageBridge.json. `operatorAbi.test.ts` holds the three together, so an
 * edited source, a recompiled artifact and this file cannot drift apart.
 *
 * Plain data, no import: this file is on the boot path and viem is not.
 */
const uint = [{ name: "", type: "uint256" }] as const;
const bool = [{ name: "", type: "bool" }] as const;
const address = [{ name: "", type: "address" }] as const;
const view = { type: "function", stateMutability: "view" } as const;

/** keccak256 of the code every deployed bridge has. It holds no constructor value, so it is one hash for every village. */
export const BRIDGE_CODE_HASH = "0x4e79186727d6246abf2cc1c66d65d7c1a123816383563a2e81fa443698db154a";
/**
 * keccak256 of the bytes that deploy it, before the constructor's own values.
 * The code alone does not prove what the constructor wrote: another deployer
 * can leave the same code with a hidden steward in its storage.
 */
export const BRIDGE_CREATION_HASH = "0x52ed403ccfbb0ff777a0baf72624523ea21d525cae33ca054e0f208de9ea2426";
export const BRIDGE_CREATION_BYTES = 7087;

export const BRIDGE_ABI = [
  {
    type: "function", name: "mintMove", stateMutability: "nonpayable", outputs: [],
    inputs: [{ name: "moveNo", type: "uint256" }, { name: "to", type: "address" }, { name: "amount", type: "uint256" }],
  },
  { ...view, name: "token", inputs: [], outputs: address },
  { ...view, name: "operator", inputs: [], outputs: address },
  { ...view, name: "period", inputs: [], outputs: uint },
  { ...view, name: "mintCapPerPeriod", inputs: [], outputs: uint },
  { ...view, name: "capLeft", inputs: [], outputs: uint },
  { ...view, name: "threshold", inputs: [], outputs: uint },
  { ...view, name: "paused", inputs: [], outputs: bool },
  { ...view, name: "stewards", inputs: [], outputs: [{ name: "", type: "address[]" }] },
  { ...view, name: "moveDone", inputs: [{ name: "", type: "uint256" }], outputs: bool },
  { type: "error", name: "NotOperator", inputs: [] },
  { type: "error", name: "IsPaused", inputs: [] },
  { type: "error", name: "BadAddress", inputs: [] },
  { type: "error", name: "BadAmount", inputs: [] },
  { type: "error", name: "TokenDidNotObey", inputs: [] },
  { type: "error", name: "MoveAlreadyMade", inputs: [{ name: "moveNo", type: "uint256" }] },
  { type: "error", name: "OverCap", inputs: [{ name: "asked", type: "uint256" }, { name: "left", type: "uint256" }] },
] as const;

/** One move, made. The token's own Transfer comes just before it in the same transaction. */
export const MOVE_MINTED_EVENT = {
  type: "event",
  name: "MoveMinted",
  inputs: [
    { name: "moveNo", type: "uint256", indexed: true },
    { name: "to", type: "address", indexed: true },
    { name: "amount", type: "uint256", indexed: false },
  ],
} as const;

export const MINTER_ABI = [
  { ...view, name: "isAuthorizedMinter", inputs: [{ name: "", type: "address" }], outputs: bool },
] as const;
