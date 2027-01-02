import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { CONTACT_NOTICE_PROOFS } from "../../shared/noticeProofs/contact";
import { LIBRARY_NOTICE_PROOFS } from "../../shared/noticeProofs/library";
import { UNSEATED_NOTICE_PROOFS } from "../../shared/noticeProofs/unseated";
import { WALLET_NOTICE_PROOFS } from "../../shared/noticeProofs/wallet";

/**
 * THE CONTACT AND LIBRARY KEYS SAY THE SENTENCE server/index.ts WRITES (shared/noticeProofs/contact.ts and library.ts). Two producers write one template
 * that adds a clause when a value is there (" about <role>"; ", N wear"). Each case is its own whole-sentence key, named under the condition the producer
 * branches on, and the gate (client/src/lib/noticeKeys.gate.test.ts) holds the producer to the exact template text and the condition. This test holds
 * every key's message, filled the way the bell fills it in English, to the sentence the producer writes (copied below word for word) for a value that takes
 * that branch, and the key for one branch out of the other's.
 */

type Params = Record<string, string | number>;

const fill = (key: string, params: Params, part: "title" | "body" = "title"): string =>
  (NOTICE_KEY_MESSAGES[key as NoticeKey][part]?.message ?? "(the key has no such part)").replace(/\{(\w+)(?:,\s*number)?\}/g, (_m, name: string) => {
    const v = params[name];
    return String(v); // an amount is printed exactly as the producer prints it, never grouped or rounded (client/src/lib/noticeKeys.gate.test.ts)
  });

// server/index.ts: the contact request, and the loan that settled at its deadline.
const contact = (name: string, role: { name: string } | null) => `${name} wants to connect${role ? ` about ${role.name}` : ""}`;
const settled = (itemName: string, released: number, wearFee: number) => `"${itemName}" settled at the deadline: ${released} credit(s) released${wearFee ? `, ${wearFee} wear` : ""}`;

// server/index.ts: a member's send, and the vote that took a role back.
const sent = (name: string | null, amount: number, tokenName: string) => `${name ?? "Someone"} sent you ${amount} ${tokenName}`;
const unseated = (member: { name: string } | null, who: string) => `${member ? member.name : "That member"} no longer sits in ${who}.`;

describe("a clause-adding template's keys say what the producer writes", () => {
  it("every proof names a key that exists and the values the key takes", () => {
    for (const [key, proof] of Object.entries({ ...CONTACT_NOTICE_PROOFS, ...LIBRARY_NOTICE_PROOFS, ...WALLET_NOTICE_PROOFS, ...UNSEATED_NOTICE_PROOFS })) {
      expect(key in NOTICE_KEYS, key).toBe(true);
      expect(Object.keys(proof.params).sort(), key).toEqual(Object.keys(NOTICE_KEYS[key as NoticeKey].values).sort());
    }
  });

  it("a member wants to connect: with a role named, and without", () => {
    expect(fill("contact.wantsToConnect", { name: "Ana" })).toBe(contact("Ana", null));
    expect(fill("contact.wantsToConnectAbout", { name: "Ana", roleName: "Gate Keeper" })).toBe(contact("Ana", { name: "Gate Keeper" }));
    expect(fill("contact.wantsToConnect", { name: "Ana" })).not.toBe(contact("Ana", { name: "Gate Keeper" }));
  });

  it("a loan settled at its deadline: with a wear fee kept, and without", () => {
    const item = "Ana's \"ladder\"";
    expect(fill("library.deadlineSettled", { itemName: item, released: 12 })).toBe(settled(item, 12, 0));
    expect(fill("library.deadlineSettledWear", { itemName: item, released: 12, wearFee: 3 })).toBe(settled(item, 12, 3));
    expect(fill("library.deadlineSettled", { itemName: item, released: 12 })).not.toBe(settled(item, 12, 3));
  });

  it("a member sent you something: named, and not", () => {
    for (const amount of [1, 12.5, 1234]) {
      expect(fill("wallet.sentToYou", { name: "Ana", amount, tokenName: "Garden hours" })).toBe(sent("Ana", amount, "Garden hours"));
      expect(fill("wallet.someoneSentToYou", { amount, tokenName: "Garden hours" })).toBe(sent(null, amount, "Garden hours"));
    }
    expect(fill("wallet.someoneSentToYou", { amount: 1, tokenName: "x" })).not.toBe(sent("Ana", 1, "x"));
  });

  it("the vote that took a role back: the member named, and not (the body; the title is the same plain template)", () => {
    expect(fill("governance.villageCarriedNoLongerSits", { title: "t", name: "Ana", who: "Gate Keeper" }, "body")).toBe(unseated({ name: "Ana" }, "Gate Keeper"));
    expect(fill("governance.villageCarriedThatMemberNoLongerSits", { title: "t", who: "Gate Keeper" }, "body")).toBe(unseated(null, "Gate Keeper"));
    expect(fill("governance.villageCarriedNoLongerSits", { title: "T", name: "x", who: "y" })).toBe("The village carried this: T");
    expect(fill("governance.villageCarriedThatMemberNoLongerSits", { title: "T", who: "y" })).toBe("The village carried this: T");
  });
});
