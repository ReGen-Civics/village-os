/**
 * THE ROOM'S NAMES (the integration gap wave): a steward reading an offer sees people, not account ids. The rule is
 * `stewardNamesOf`, pure, so it is held here without a database; the routes that serve it, behind
 * `crowdpool.manage`, are held in crowdpoolVillage.test.ts.
 */
import { describe, expect, it } from "vitest";
import { stewardNamesOf } from "./crowdpoolAdmin";

const accounts: Record<string, string> = { "u-wren": "Wren Halloway", "u-sam": "  Sam Steward  ", "u-blank": "   " };
const nameOf = (id: string) => accounts[id] ?? null;

describe("stewardNamesOf", () => {
  it("names the maker by their account, and each holder by what the maker typed beside the account's own name", () => {
    const names = stewardNamesOf(
      { userId: "u-wren", holders: [{ ref: "self", userId: "u-wren", name: "Wren" }, { ref: "h2", userId: "u-sam", name: "Sam" }, { ref: "h3", userId: null, name: "Partner" }] },
      nameOf,
    );
    expect(names).toEqual({
      maker: "Wren Halloway",
      holders: [
        { ref: "self", name: "Wren", accountName: "Wren Halloway" },
        { ref: "h2", name: "Sam", accountName: "Sam Steward" },
        { ref: "h3", name: "Partner", accountName: null },
      ],
    });
  });

  it("names a maker with no account by the name they typed for themselves, and a blank is no name", () => {
    expect(stewardNamesOf({ userId: null, holders: [{ ref: "self", userId: null, name: "Visitor Name" }] }, nameOf).maker).toBe("Visitor Name");
    expect(stewardNamesOf({ userId: "u-blank", holders: [{ ref: "self", userId: "u-blank", name: "  " }] }, nameOf)).toEqual({
      maker: null,
      holders: [{ ref: "self", name: null, accountName: null }],
    });
  });

  it("asks for an account name only for an account, never for a holder known by address alone", () => {
    const asked: string[] = [];
    stewardNamesOf({ userId: null, holders: [{ ref: "h2", userId: null, name: "By address" }] }, (id) => (asked.push(id), null));
    expect(asked).toEqual([]);
  });
});
