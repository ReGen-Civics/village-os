import { describe, expect, it } from "vitest";
import { makeFirst, moveConversation, movableRoles, orderChanged, readConversationOrder, ORDER_WORDS } from "./conversationOrder";

// The founding team's shape: Human Operations 60, CRM 30, Source Steward 30 and final.
const LIST = [{ roleId: "ops" }, { roleId: "crm" }, { roleId: "source", final: true }];
const FOUR = [{ roleId: "ops" }, { roleId: "crm" }, { roleId: "build" }, { roleId: "source", final: true }];
const ids = (l: ReadonlyArray<{ roleId: string }>) => l.map((c) => c.roleId);

describe("the inviter's order of one applicant's conversations", () => {
  it("absent, null or the card's own order keeps the card's order", () => {
    expect(readConversationOrder(undefined, LIST)).toEqual({ ok: true, order: null });
    expect(readConversationOrder(null, LIST)).toEqual({ ok: true, order: null });
    expect(readConversationOrder(["ops", "crm"], LIST)).toEqual({ ok: true, order: null });
    expect(readConversationOrder(["ops", "crm", "source"], LIST)).toEqual({ ok: true, order: null });
  });

  it("CRM first is read as CRM first, with or without the final one named at the end", () => {
    expect(readConversationOrder(["crm", "ops"], LIST)).toEqual({ ok: true, order: ["crm", "ops"] });
    expect(readConversationOrder(["crm", "ops", "source"], LIST)).toEqual({ ok: true, order: ["crm", "ops"] });
    expect(readConversationOrder([" crm ", "ops"], LIST)).toEqual({ ok: true, order: ["crm", "ops"] });
  });

  it("refuses anything that is not each movable conversation once: missing, repeated, foreign, or the final one moved", () => {
    expect(readConversationOrder("crm first", LIST)).toEqual({ ok: false, problem: ORDER_WORDS.notAList });
    expect(readConversationOrder(["crm", 3], LIST)).toEqual({ ok: false, problem: ORDER_WORDS.notAList });
    for (const bad of [["crm"], ["crm", "crm"], ["crm", "ops", "other"], ["source", "crm", "ops"], ["crm", "source", "ops"], []]) {
      expect(readConversationOrder(bad, LIST), JSON.stringify(bad)).toEqual({ ok: false, problem: ORDER_WORDS.notTheSame });
    }
  });

  it("the moves: up, down, make first, and never the final one or past an end", () => {
    expect(ids(moveConversation(LIST, 1, -1))).toEqual(["crm", "ops", "source"]);
    expect(ids(moveConversation(LIST, 0, 1))).toEqual(["crm", "ops", "source"]);
    expect(ids(moveConversation(LIST, 1, 1))).toEqual(["ops", "crm", "source"]);
    expect(ids(moveConversation(LIST, 2, -1))).toEqual(["ops", "crm", "source"]);
    expect(ids(moveConversation(LIST, 0, -1))).toEqual(["ops", "crm", "source"]);
    expect(ids(makeFirst(FOUR, 2))).toEqual(["build", "ops", "crm", "source"]);
    expect(ids(makeFirst(FOUR, 3))).toEqual(["ops", "crm", "build", "source"]);
    expect(movableRoles(FOUR)).toEqual(["ops", "crm", "build"]);
  });

  it("knows when the shown order differs from the card's", () => {
    expect(orderChanged(LIST, ["ops", "crm"])).toBe(false);
    expect(orderChanged(moveConversation(LIST, 1, -1), ["ops", "crm"])).toBe(true);
  });
});
