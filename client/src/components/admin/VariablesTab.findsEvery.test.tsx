// @vitest-environment jsdom
/**
 * Game Mechanics' search finds every dial, and a refused save opens the way to propose (the Admin Garden overseer's
 * Greenhouse design, D2 and D5, 28 Nov 2026).
 *
 * The tab draws only the dials no module owns. Its search used to run over those alone, so a word that names a
 * module's dial found nothing, and the count beside it divided the few it listed by every dial the server sent. Now
 * the search runs over every dial: a module's dial is listed under the cards with a link to its card, a dial only core
 * modules own links to the proposal page, and the count is every match over every dial.
 *
 * A dial the village now decides is refused with `proposeInstead: true` (server/lib/dialWrite.ts). The tab showed the
 * sentence in the save bar and nothing else; the dial's card now keeps it with the link to propose the change.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import VariablesTab from "./VariablesTab";

const dial = (key: string, label: string, category: string, modules: string[], description = "") => ({
  key, label, description, category, modules, type: "integer", value: "1", default: "1", isDefault: true,
});

const ANSWER = {
  categories: [
    { name: "Ledger", variables: [dial("ledger.admin_mint_cycle_cap", "Issuance cap per lunar cycle", "Ledger", [], "The most this village issues in a cycle.")] },
    { name: "Governance", variables: [dial("governance.vote_days", "How long a vote stays open", "Governance", ["governance"], "Days a vote runs.")] },
    { name: "Gratitude", variables: [dial("gratitude.pool_per_cycle", "Gratitude pool per cycle", "Gratitude", ["gratitude"], "What the pool holds; a vote can change it.")] },
  ],
  moduleSettings: [
    { id: "governance", name: "Governance", core: false, lifecycle: "members", keys: ["governance.vote_days"] },
    { id: "gratitude", name: "Gratitude", core: true, lifecycle: "public", keys: ["gratitude.pool_per_cycle"] },
  ],
};

function serve(put?: (key: string) => { status: number; body: unknown }) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (init?.method === "PUT" && put) {
      const r = put(decodeURIComponent(url.split("/").pop() ?? ""));
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify(ANSWER), { status: 200, headers: { "content-type": "application/json" } });
  }));
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Game Mechanics' search", () => {
  it("finds a module's dial and a core module's dial, links each to where it is changed, and counts every match over every dial", async () => {
    serve();
    render(<VariablesTab password="tok" />);
    const box = await screen.findByRole("searchbox", { name: "Search game variables" });
    fireEvent.change(box, { target: { value: "vote" } });
    // Two dials say "vote", neither of them drawn on this page: one on the Governance card, one only a proposal changes.
    expect(screen.getByRole("status").textContent).toBe("2 of 3 dials match");
    expect(document.getElementById("variable-ledger.admin_mint_cycle_cap")).toBeNull();
    const elsewhere = document.querySelector("[data-dials-elsewhere]") as HTMLElement;
    expect(within(elsewhere).getByRole("heading").textContent).toBe("2 matches are changed on other pages");
    expect(within(elsewhere).getByRole("link", { name: "How long a vote stays open" }).getAttribute("href")).toBe("/modules/governance#setting-governance.vote_days");
    expect(within(elsewhere).getByRole("link", { name: "Gratitude pool per cycle" }).getAttribute("href")).toBe("/game-mechanics?dial=gratitude.pool_per_cycle");
  });

  it("still draws a dial no module owns as a card here, and counts it over every dial", async () => {
    serve();
    render(<VariablesTab password="tok" />);
    const box = await screen.findByRole("searchbox", { name: "Search game variables" });
    fireEvent.change(box, { target: { value: "issuance" } });
    expect(screen.getByRole("status").textContent).toBe("1 of 3 dials matches");
    expect(document.getElementById("variable-ledger.admin_mint_cycle_cap")).not.toBeNull();
    expect(document.querySelector("[data-dials-elsewhere]")).toBeNull();
  });
});

describe("a save the server answers with propose instead", () => {
  const SENTENCE = "The village started its Game, so how much it may issue is the village's to decide. Raise it as a proposal.";

  it("keeps the sentence on the dial with the way to propose, and lets it go on Discard", async () => {
    serve(() => ({ status: 409, body: { error: SENTENCE, code: "vote_rule_dial_closed_at_launch", proposeInstead: true } }));
    render(<VariablesTab password="tok" />);
    const card = await waitFor(() => {
      const el = document.getElementById("variable-ledger.admin_mint_cycle_cap");
      if (!el) throw new Error("not drawn yet");
      return el;
    });
    fireEvent.change(card.querySelector("input")!, { target: { value: "500" } });
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    const door = await within(card).findByRole("link", { name: "Propose the change to the village" });
    expect(door.getAttribute("href")).toBe("/game-mechanics?dial=ledger.admin_mint_cycle_cap");
    expect(card.querySelector("[data-propose-instead]")?.textContent).toContain(SENTENCE);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    fireEvent.click(screen.getByRole("button", { name: "Throw away" }));
    await waitFor(() => expect(card.querySelector("[data-propose-instead]")).toBeNull());
  });

  it("offers no door for an ordinary refusal", async () => {
    serve(() => ({ status: 400, body: { error: "Must be 0 or more" } }));
    render(<VariablesTab password="tok" />);
    const card = await waitFor(() => {
      const el = document.getElementById("variable-ledger.admin_mint_cycle_cap");
      if (!el) throw new Error("not drawn yet");
      return el;
    });
    fireEvent.change(card.querySelector("input")!, { target: { value: "-1" } });
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    await screen.findByText(/Must be 0 or more/);
    expect(card.querySelector("[data-propose-instead]")).toBeNull();
  });
});
