// @vitest-environment jsdom
/**
 * A venture's cash-out fee, on the card that asks for the payment. Three things, each pinned:
 *
 *   1. With the fee at 0 the card says what it said before there was a fee, and nothing about one.
 *   2. With a fee, the venture reads the worth, the fee and the payment, and the ask carries the fee it was shown.
 *   3. When the fee has moved since the form opened, the ask is refused, the venture reads why, and the form shows
 *      the new figures without being opened again.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/gameApi", () => ({ authToken: () => "a-session" }));
const user = { id: "u-1" };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/components/form/MicInput", () => ({ default: (p: any) => <input {...p} /> }));
vi.mock("@/components/form/GrowingTextField", () => ({ default: (p: any) => <textarea {...p} /> }));

import VentureAccountsCard from "./VentureAccountsCard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const account = { orgRoleId: "mill", label: "The Mill", balances: { credits: 5000 }, decimals: { credits: 2 }, tokenNames: { credits: "Village Credits" } };
const terms = (feePct: number) => ({
  open: true, canSealDetails: true, confirmers: 1, currencies: ["USD"], pegCurrency: "USD", pegRate: 1,
  capCredits: 100, usedCredits: 0, leftCredits: 100, feePct, rateMinor: { USD: 100 },
});

/** The village's answers. `fee` is the dial, which a test may move while the form is open. */
function village(fee: { pct: number }) {
  const asks: any[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const answer = (status: number, json: unknown) => ({ ok: status < 400, status, json: async () => json });
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      asks.push(body);
      if (body.feePct !== fee.pct) return answer(409, { error: "The fee has moved.", code: "org.redemptionFeeMoved" });
      return answer(201, { redemption: { grossText: "$10.00", netText: fee.pct ? "$9.50" : "$10.00" } });
    }
    if (url === "/api/org-accounts/mine") return answer(200, { accounts: [{ account, history: [] }] });
    return answer(200, { terms: terms(fee.pct), ventures: [{ orgRoleId: "mill", label: "The Mill", history: [], redeemed: [] }], tokens: [{ slug: "credits", name: "Village Credits", decimals: 2 }], mayConfirm: false });
  }));
  return asks;
}

async function askForTen() {
  render(<VentureAccountsCard />);
  fireEvent.click(await screen.findByRole("button", { name: "Redeem" }));
  fireEvent.change(screen.getByLabelText("How many credits"), { target: { value: "10" } });
  fireEvent.change(screen.getByPlaceholderText("The account, and the name on it"), { target: { value: "Bank 0001" } });
}

describe("a venture asks to be paid", () => {
  it("says nothing about a fee while the fee is 0", async () => {
    const asks = village({ pct: 0 });
    await askForTen();
    expect(screen.getByText("The Treasury pays $10.00.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/fee/i);
    fireEvent.click(screen.getByRole("button", { name: "Ask to redeem" }));
    expect(await screen.findByText(/The Treasury pays \$10\.00 to where you said/)).toBeTruthy();
    expect(asks).toHaveLength(1);
  });

  it("shows the fee before the ask, and shows the new one when it has moved", async () => {
    const fee = { pct: 2 };
    const asks = village(fee);
    await askForTen();
    expect(screen.getByText("Worth $10.00. The village keeps a fee of $0.20 (2%), so the Treasury pays $9.80.")).toBeTruthy();
    fee.pct = 5;
    fireEvent.click(screen.getByRole("button", { name: "Ask to redeem" }));
    expect((await screen.findByRole("alert")).textContent).toContain("The fee has moved.");
    expect(await screen.findByText("Worth $10.00. The village keeps a fee of $0.50 (5%), so the Treasury pays $9.50.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ask to redeem" }));
    await waitFor(() => expect(asks.map((a) => a.feePct)).toEqual([2, 5]));
    expect(await screen.findByText(/The Treasury pays \$9\.50 to where you said/)).toBeTruthy();
  });
});
