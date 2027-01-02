/**
 * What a steward's assistant is told. The field names are Hypha's, so each shape
 * is written out whole here: a renamed field would be refused there, in front of
 * the steward, with nothing red on this side.
 */
import { describe, expect, it } from "vitest";
import { handoffFields, handoffText, type HandOff } from "./hyphaHandoff";

const T = "0x" + "c2".repeat(20);
const A = "0x" + "a1".repeat(20);
const B = "0x" + "b3".repeat(20);
const said = { title: "River, moves 3 to 4", text: "Two people take River to their wallets." };
const airdrop = (over: object = {}): HandOff => ({ kind: "airdrop", ...said, token: T, lines: [{ address: A, amount: "12.5" }, { address: A, amount: "12.5" }], ...over }) as HandOff;

describe("the fields Hypha's forms take", () => {
  it("an airdrop mints, keeps the amounts as written, and keeps two equal lines as two", () => {
    expect(handoffFields(airdrop())).toEqual({
      title: said.title, description: said.text,
      airdrop: { method: "mint", token: T, recipients: [{ recipient: A, amount: "12.5" }, { recipient: A, amount: "12.5" }] },
    });
  });

  it("a new token is one the bridge can link: limited, sendable, no auto-minting, no extra minter unless named", () => {
    const made = handoffFields({ kind: "issue-new-token", ...said, name: " River ", symbol: "RIVER", maxSupply: 5000 });
    expect(made).toMatchObject({
      name: "River", symbol: "RIVER", type: "community_currency", enableLimitedSupply: true, maxSupply: 5000, maxSupplyType: { value: "updatable" },
      enableProposalAutoMinting: false, transferable: true, enableAdvancedTransferControls: false, isVotingToken: false, enableTokenPrice: false, enableMutualCredit: false, authorizedMinters: [],
    });
    expect(handoffFields({ kind: "issue-new-token", ...said, name: "River", symbol: "RIVER", maxSupply: 5000, minters: [B] })).toMatchObject({ authorizedMinters: [B] });
  });

  it("a burn names an amount for each address and never a whole balance", () => {
    expect(handoffFields({ kind: "token-burning", ...said, token: T, burns: [{ address: A, amount: "4.25", type: "space" }, { address: B, amount: "1" }] })).toEqual({
      title: said.title, description: said.text,
      tokenBurning: { token: T, burns: [{ type: "space", address: A, amount: "4.25", allBalance: false }, { type: "member", address: B, amount: "1", allBalance: false }] },
    });
  });

  it("an agreement is its title and its words", () => {
    expect(handoffFields({ kind: "collective-agreement", ...said })).toEqual({ title: said.title, description: said.text });
  });

  it("gives nothing where Hypha's form would refuse, and cuts no text to make it fit", () => {
    const bad: HandOff[] = [
      airdrop({ title: "x".repeat(51) }), airdrop({ title: "  " }), airdrop({ text: "x".repeat(4001) }), airdrop({ text: "" }),
      airdrop({ token: "" }), airdrop({ lines: [] }), airdrop({ lines: Array(51).fill({ address: A, amount: "1" }) }),
      airdrop({ lines: [{ address: "0x12", amount: "1" }] }), airdrop({ lines: [{ address: A, amount: "0" }] }), airdrop({ lines: [{ address: A, amount: "1,000" }] }), airdrop({ lines: [{ address: A, amount: "1e3" }] }),
      { kind: "issue-new-token", ...said, name: "River", symbol: "", maxSupply: 5000 },
      { kind: "issue-new-token", ...said, name: "River", symbol: "River", maxSupply: 5000 },
      // Hypha reads 0 as no limit at all.
      { kind: "issue-new-token", ...said, name: "River", symbol: "RIVER", maxSupply: 0 },
      { kind: "issue-new-token", ...said, name: "River", symbol: "RIVER", maxSupply: 5, minters: ["somebody"] },
      { kind: "token-burning", ...said, token: T, burns: [] },
    ];
    for (const h of bad) {
      expect(handoffFields(h), JSON.stringify(h).slice(0, 120)).toBeNull();
      expect(handoffText(h, "river")).toBeNull();
    }
    expect(handoffFields(airdrop({ title: "x".repeat(50), text: "x".repeat(4000), lines: Array(50).fill({ address: A, amount: "1" }) }))).not.toBeNull();
  });
});

describe("the instruction", () => {
  it("names the tool, carries the exact values as JSON, and leaves publishing to the person", () => {
    const text = handoffText(airdrop(), "river")!;
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    expect(json).toEqual({ spaceSlug: "river", proposalType: "airdrop", fields: handoffFields(airdrop()) });
    expect(text).toContain("hypha_create_proposal_draft once");
    expect(text).toContain("hypha_get_proposal_draft");
    expect(text).toContain("it holds 2 recipients");
    expect(text).toContain("Submit nothing");
    expect(text).not.toContain("hypha_list_spaces");
  });

  it("has the assistant ask which space when the village has not said", () => {
    const text = handoffText(airdrop(), null)!;
    expect(text).toContain("1. Call hypha_list_spaces");
    expect(text).toContain('"spaceSlug": ""');
  });

  it("says who adds the token's picture, because a draft cannot hold one", () => {
    expect(handoffText({ kind: "issue-new-token", ...said, name: "River", symbol: "RIVER", maxSupply: 5000 }, "river")).toContain("token icon, which I add there");
  });
});
