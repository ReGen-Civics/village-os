// @vitest-environment jsdom
/**
 * The inviter's order in the decide panel (the lead, 11 Dec 2026): Earlier, Later and Make first move a conversation,
 * the final one stays last, focus stays with the conversation that moved, and the panel warns when the conversation
 * that would come first has no booking link. Controls: break `makeFirst` or drop the warning paragraph and these fail.
 */
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ConversationOrder, { type OrderRow } from "./ConversationOrder";

afterEach(cleanup);

const CARD: OrderRow[] = [
  { roleId: "ops", role: "Human Operations & Onboarding Lead Steward", minutes: 60, booking: true },
  { roleId: "crm", role: "CRM & Hiring Coordination Steward", minutes: 30, booking: false },
  { roleId: "source", role: "Source Steward", minutes: 30, booking: false, final: true },
];

let shown: OrderRow[] = [];
function Panel() {
  const [list, setList] = useState<OrderRow[]>(CARD);
  shown = list;
  return <ConversationOrder list={list} cardOrder={["ops", "crm"]} onChange={setList} busy={false} />;
}

const rowsInOrder = () => Array.from(document.querySelectorAll("[data-order-role]")).map((el) => el.getAttribute("data-order-role"));

describe("the conversations, in the inviter's order", () => {
  it("Make first puts CRM first, keeps focus on it, says where it went, and warns that CRM has no booking link", () => {
    render(<Panel />);
    expect(rowsInOrder()).toEqual(["ops", "crm", "source"]);
    expect(document.querySelector("[data-order-no-booking]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Make CRM & Hiring Coordination Steward the first conversation" }));
    expect(rowsInOrder()).toEqual(["crm", "ops", "source"]);
    expect(shown.map((c) => c.roleId)).toEqual(["crm", "ops", "source"]);
    expect(document.activeElement?.closest("[data-order-role]")?.getAttribute("data-order-role")).toBe("crm");
    expect(document.querySelector("[data-order-said]")?.textContent).toBe("CRM & Hiring Coordination Steward is now conversation 1.");
    expect(document.querySelector("[data-order-no-booking]")?.textContent).toBe("CRM & Hiring Coordination Steward has no booking link: the applicant will be told someone will write with times.");
    expect(screen.getByText("This order is for this applicant only. The role card keeps its own.")).toBeTruthy();
  });

  it("Earlier and Later move one place, never past the final one, and the card's order comes back", () => {
    render(<Panel />);
    const later = screen.getByRole("button", { name: "Move Human Operations & Onboarding Lead Steward later" });
    fireEvent.click(later);
    expect(rowsInOrder()).toEqual(["crm", "ops", "source"]);
    // Ops is now just above the final one: Later is off for it, and the final one has no moves at all.
    expect((screen.getByRole("button", { name: "Move Human Operations & Onboarding Lead Steward later" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /Move Source Steward/ })).toBeNull();
    expect(screen.getByText("The final approval, so it stays last.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Move Human Operations & Onboarding Lead Steward earlier" }));
    expect(rowsInOrder()).toEqual(["ops", "crm", "source"]);
    fireEvent.click(screen.getByRole("button", { name: "Make CRM & Hiring Coordination Steward the first conversation" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to the role card's order" }));
    expect(rowsInOrder()).toEqual(["ops", "crm", "source"]);
    expect(screen.queryByRole("button", { name: "Back to the role card's order" })).toBeNull();
  });

  it("one movable conversation draws no moves", () => {
    render(<ConversationOrder list={[CARD[0], CARD[2]]} cardOrder={["ops"]} onChange={() => {}} busy={false} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
