/**
 * THE ROOM'S NAMES (the integration gap wave, walk 3's W17): a steward reading an offer sees people and how to reach
 * them, not account ids. The rule is `stewardNamesOf`, pure, so it is held here without a database; the routes that
 * serve it, behind `crowdpool.manage`, are held in crowdpoolVillage.test.ts and crowdpoolValueVersion.test.ts.
 */
import { describe, expect, it } from "vitest";
import { stewardNamesOf, type StewardAccount } from "./crowdpoolAdmin";

const accounts: Record<string, StewardAccount> = {
  "u-wren": { name: "Wren Halloway", email: "wren@example.test" },
  "u-sam": { name: "  Sam Steward  ", email: "sam@example.test" },
  "u-blank": { name: "   ", email: "  " },
  "u-mira": { name: "Mira Solano", email: "mira@example.test" },
};
const accountOf = (id: string) => accounts[id] ?? null;

describe("stewardNamesOf", () => {
  it("names the maker by their account, and each holder by what the maker typed beside the account's own name", () => {
    const names = stewardNamesOf(
      {
        userId: "u-wren",
        emailKey: null,
        holders: [
          { ref: "self", userId: "u-wren", name: "Wren", emailKey: null },
          { ref: "h2", userId: "u-sam", name: "Sam", emailKey: "sam+cp@example.test" },
          { ref: "h3", userId: null, name: "Partner", emailKey: "partner@example.test" },
        ],
      } as any,
      accountOf,
    );
    expect(names).toEqual({
      maker: "Wren Halloway",
      makerEmail: "wren@example.test",
      holders: [
        { ref: "self", name: "Wren", accountName: "Wren Halloway", email: "wren@example.test" },
        { ref: "h2", name: "Sam", accountName: "Sam Steward", email: "sam@example.test" },
        { ref: "h3", name: "Partner", accountName: null, email: "partner@example.test" },
      ],
    });
  });

  it("W17: a signed-in maker who typed no name is named by their account and reached at its address", () => {
    const names = stewardNamesOf({ userId: "u-mira", emailKey: null, holders: [{ ref: "self", userId: "u-mira", name: null, emailKey: null }] } as any, accountOf);
    expect(names).toEqual({ maker: "Mira Solano", makerEmail: "mira@example.test", holders: [{ ref: "self", name: null, accountName: "Mira Solano", email: "mira@example.test" }] });
  });

  it("names a maker with no account by the name they typed, and reaches them at the address the offer was made with", () => {
    const names = stewardNamesOf({ userId: null, emailKey: "visitor@example.test", holders: [{ ref: "self", userId: null, name: "Visitor Name", emailKey: null }] } as any, accountOf);
    expect(names.maker).toBe("Visitor Name");
    expect(names.makerEmail).toBe("visitor@example.test");
    // With no address on the offer itself, the self holder's address is the one.
    expect(stewardNamesOf({ userId: null, emailKey: null, holders: [{ ref: "self", userId: null, name: null, emailKey: "self@example.test" }] } as any, accountOf).makerEmail).toBe("self@example.test");
  });

  it("a blank is no name and no address", () => {
    expect(stewardNamesOf({ userId: "u-blank", emailKey: null, holders: [{ ref: "self", userId: "u-blank", name: "  ", emailKey: null }] } as any, accountOf)).toEqual({
      maker: null,
      makerEmail: null,
      holders: [{ ref: "self", name: null, accountName: null, email: null }],
    });
  });

  it("asks for an account only for an account, never for a holder known by address alone", () => {
    const asked: string[] = [];
    const names = stewardNamesOf({ userId: null, emailKey: null, holders: [{ ref: "h2", userId: null, name: "By address", emailKey: "h2@example.test" }] } as any, (id) => (asked.push(id), null));
    expect(asked).toEqual([]);
    expect(names.holders).toEqual([{ ref: "h2", name: "By address", accountName: null, email: "h2@example.test" }]);
  });
});
