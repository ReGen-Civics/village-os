/**
 * THE FOUNDER ROW: how many hold the role, how many can sign in, and who is
 * waiting on what.
 *
 * The case that started it is the third one: four founders, one of whom has
 * never signed in. The old row printed three names and stopped, so that
 * village read as having three founders and nobody missing.
 */
import { describe, expect, it } from "vitest";
import { founderRowDetail, namesAndMore } from "./founderRow";
import { launchRollNow } from "./launchRoll";

describe("founderRowDetail", () => {
  it("three or fewer founders who can all sign in read as they always have", () => {
    expect(founderRowDetail(["Mara"], [])).toBe("Founder: Mara");
    expect(founderRowDetail(["Mara", "Wren", "Ida"], [])).toBe("Founder: Mara, Wren, Ida");
  });

  it("past three it says how many there are, and how many more than it names", () => {
    expect(founderRowDetail(["Mara", "Wren", "Ida", "Tam"], [])).toBe("4 hold the founder role, and all of them can sign in: Mara, Wren, Ida and 1 more.");
    // An unlimited number of founders (Mara, 2026-11-28): the row counts them all and never stops at a number.
    const many = Array.from({ length: 40 }, (_, i) => `F${i + 1}`);
    expect(founderRowDetail(many, [])).toBe("40 hold the founder role, and all of them can sign in: F1, F2, F3 and 37 more.");
  });

  it("FOUR FOUNDERS, ONE OF WHOM HAS NEVER SIGNED IN: both numbers, and the one thing that puts her on the roll", () => {
    expect(founderRowDetail(["Mara", "TEST account", "Wren Ashby"], [{ name: "Ida", reason: "not_signed_in" }])).toBe(
      "4 hold the founder role, and 3 of them can sign in: Mara, TEST account and Wren Ashby. Ida has never signed in, so that account is not on the roll yet. Signing in puts it there.",
    );
  });

  it("names several who are waiting, and says a founder who left does not count", () => {
    expect(
      founderRowDetail(["Mara"], [
        { name: "Ida", reason: "not_signed_in" },
        { name: "Wren", reason: "not_signed_in" },
        { name: "Sol", reason: "left" },
      ]),
    ).toBe("4 hold the founder role, and 1 of them can sign in: Mara. Ida and Wren have never signed in, so those accounts are not on the roll yet. Signing in puts them there. Sol has left the village, so that account does not count.");
  });

  it("says so when nobody who holds the role can sign in", () => {
    expect(founderRowDetail([], [{ name: "Ida", reason: "not_signed_in" }])).toBe(
      "1 hold the founder role, and none of them can sign in. Ida has never signed in, so that account is not on the roll yet. Signing in puts it there.",
    );
  });

  it("namesAndMore cuts at three and counts the rest", () => {
    expect(namesAndMore([])).toBe("");
    expect(namesAndMore(["A", "B"])).toBe("A and B");
    expect(namesAndMore(["A", "B", "C"])).toBe("A, B and C");
    expect(namesAndMore(["A", "B", "C", "D", "E"])).toBe("A, B, C and 2 more");
  });
});

describe("the row is built from the launch roll's own lists", () => {
  it("four founder accounts, one never signed in: the roll holds three and names the fourth with its reason", async () => {
    const people = [
      { id: "u-1", name: "Mara", role: "founder", present: true },
      { id: "u-2", name: "TEST account", role: "founder", present: true },
      { id: "u-3", name: "Wren Ashby", role: "founder", present: true },
      { id: "u-4", name: "Ida", role: "founder", present: false },
      { id: "u-5", name: "Tam", role: "member", present: true },
    ];
    const roll = await launchRollNow(
      {
        members: async () => people,
        isPresent: (u) => (u as { present?: boolean }).present === true,
        withoutFormer: async (list) => [...list],
        shortName: (n) => n,
        votingRoll: async () => people.filter((p) => p.present).map((p) => p.id),
      },
      "founders",
    );
    expect(roll.founders.map((f) => f.name)).toEqual(["Mara", "TEST account", "Wren Ashby"]);
    expect(roll.notOnTheRoll).toEqual([{ id: "u-4", name: "Ida", reason: "not_signed_in" }]);
    expect(founderRowDetail(roll.founders.map((f) => f.name), roll.notOnTheRoll)).toBe(
      "4 hold the founder role, and 3 of them can sign in: Mara, TEST account and Wren Ashby. Ida has never signed in, so that account is not on the roll yet. Signing in puts it there.",
    );
  });
});
