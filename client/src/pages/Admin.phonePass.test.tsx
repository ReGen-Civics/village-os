// @vitest-environment jsdom
/**
 * THE ADMIN PHONE PASS (7 Dec 2026), what changed in what a page decides.
 *
 *   ABOVE A ROOM   the connections strip and the two questions are drawn at the Fire's home and setup only, the help is one
 *                  quiet line, and a page beside Admin gets none.
 *   MODULE OFF     one sentence and a "Turn it on" door: the module's leaf in the Greenhouse.
 *   MILESTONES     with none yet, one sentence and the door, said once.
 *   SUMMARY        each item named in words, never by its raw id.
 *   FORMS          an empty list under the role applications says "No other forms yet", never "Nothing is waiting".
 *   LEDGER         the system accounts are folded, and the checks are in plain words.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import { aboveRoom, InvestorSummaryAdminTab, LedgerTab, MilestonesAdminTab, ModuleOff, SubmissionsTab } from "./Admin";

const answering = (route: (url: string) => unknown) =>
  vi.stubGlobal("fetch", vi.fn(async (url: unknown) => ({ ok: true, status: 200, json: async () => route(String(url)) })));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("what stands above an old room", () => {
  it("the strip and the questions at home and setup only, the help as one line", () => {
    expect(aboveRoom("home")).toEqual({ health: true, answers: true, help: true });
    expect(aboveRoom("setup")).toEqual({ health: true, answers: true, help: true });
    for (const tab of ["integrations", "faqs", "ledger", "stays-admin"]) expect(aboveRoom(tab), tab).toEqual({ health: false, answers: false, help: true });
  });

  it("a page beside Admin gets none of the three", () => {
    expect(aboveRoom("outside", true)).toEqual({ health: false, answers: false, help: false });
  });
});

describe("a room whose module is off", () => {
  it("the door opens the module's leaf in the Greenhouse", () => {
    render(<ModuleOff module="stays">The Stays module is off.</ModuleOff>);
    expect(screen.getByRole("link", { name: "Turn it on" }).getAttribute("href")).toBe("/admin?place=greenhouse&view=module&module=stays");
  });
});

describe("milestones", () => {
  it("with none yet: one sentence and the door, and no second Add button in the header", async () => {
    answering(() => []);
    render(<MilestonesAdminTab password="pw" />);
    expect(await screen.findByText("The homepage tracker has no milestones yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Milestone" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add the first milestone" }));
    expect(screen.getByPlaceholderText("Title")).toBeInTheDocument();
  });

  it("with some: the header button, and no empty sentence (the control)", async () => {
    answering(() => [{ id: "m1", phase: "Phase 1", title: "Water", description: "", status: "upcoming", completedDate: null, updateNote: "" }]);
    render(<MilestonesAdminTab password="pw" />);
    expect(await screen.findByRole("button", { name: "Add Milestone" })).toBeInTheDocument();
    expect(screen.queryByText("The homepage tracker has no milestones yet.")).toBeNull();
  });
});

describe("the investor summary", () => {
  it("names each item in words and never shows its raw id", async () => {
    answering(() => ({
      headline: "", intro: "", disclaimer: "", cta_label: "", cta_url: "",
      details: [
        { id: "min-investment", label: "Minimum Investment", value: "", note: "", icon: "" },
        { id: "projected-irr", label: "Projected Return", value: "", note: "", icon: "" },
        { id: "custom-thing", label: "Water rights", value: "", note: "", icon: "" },
        { id: "unnamed-thing", label: "", value: "", note: "", icon: "" },
      ],
    }));
    const { container } = render(<InvestorSummaryAdminTab password="pw" />);
    expect(await screen.findByText("Smallest investment")).toBeInTheDocument();
    expect(screen.getByText("Expected return")).toBeInTheDocument();
    expect(screen.getByText("Water rights")).toBeInTheDocument();
    expect(screen.getByText("Item 4")).toBeInTheDocument();
    for (const raw of ["min-investment", "projected-irr", "custom-thing", "unnamed-thing"]) expect(container.textContent).not.toContain(raw);
    expect(screen.getAllByText("Name")).toHaveLength(4);
  });
});

describe("the forms list", () => {
  it("empty: says no other forms, never that nothing is waiting", async () => {
    answering(() => []);
    render(<SubmissionsTab password="pw" />);
    expect(await screen.findByText("No other forms yet.")).toBeInTheDocument();
    expect(screen.queryByText("Nothing is waiting yet")).toBeNull();
  });
});

describe("the ledger", () => {
  it("folds the system accounts and says the checks in plain words", async () => {
    answering(() => ({
      invariants: { ok: true, problems: [] },
      tokens: [{ tokenType: "voice", name: "Voice", transfers: 3, volume: 30, heldByMembers: 30 }],
      systemAccounts: [{ id: "sys:faucet:voice", label: "Voice faucet", faucet: true, tokenType: "voice", balance: -30, issuedToDate: 30 }],
    }));
    const { container } = render(<LedgerTab password="pw" />);
    await waitFor(() => expect(container.querySelector("[data-system-accounts]")).toBeTruthy());
    expect((container.querySelector("[data-system-accounts]") as HTMLDetailsElement).open).toBe(false);
    expect(container.textContent).toContain("Every token adds up to zero across all accounts");
    expect(container.textContent).not.toContain("conservation");
    expect(container.textContent).not.toContain("sys:faucet:voice");
  });
});
