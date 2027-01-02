// @vitest-environment jsdom
/** Decisions on the setup page: where a choice is saved, and who is asked to read. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AdminDecisions, HyphaRecordView } from "@shared/hyphaDecisions";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";
import RecordedOnHypha from "../RecordedOnHypha";
import DecisionsPart from "./DecisionsPart";

const record = (over: Partial<HyphaRecordView> = {}): HyphaRecordView => ({
  id: "r1", kind: "ballot", state: "prepared", waits: true, title: "A change VABCDEFG", text: "The whole text", document: "The kept text", code: "VABCDEFG", digest: "d", path: "/governance/decisions/b1",
  proposalId: null, proposalUrl: null, seen: null, boundBy: null, matchedBy: null, alone: false, note: null, createdAt: "2027-01-02T00:00:00Z", mayMatch: false, assistant: "hypha_create_proposal_draft", ...over,
});
const state = (over: Partial<AdminDecisions> = {}): AdminDecisions => ({
  home: "both", confirm: "structural", moduleOn: true, spaceId: "7", createUrl: "https://app.hypha.earth/en/dho/v/agreements/create", stewards: 2, records: [], ...over,
});

let sent: Array<{ url: string; method: string; body: any }>;
const draw = async (data: AdminDecisions, answer: (url: string) => { status?: number; body: any } = () => ({ body: {} })) => {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!init?.method) return { ok: true, status: 200, json: async () => data };
    sent.push({ url: String(url), method: init.method, body: init.body ? JSON.parse(String(init.body)) : null });
    const a = answer(String(url));
    return { ok: (a.status ?? 200) < 400, status: a.status ?? 200, json: async () => a.body };
  }));
  render(<DecisionsPart />);
  await screen.findByRole("group", { name: "Where does the village decide on its rules?" });
};

describe("DecisionsPart", () => {
  beforeEach(() => { sent = []; });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

  it("saves Hypha as the way the village votes, and nothing beside it", async () => {
    await draw(state());
    await userEvent.click(screen.getByRole("radio", { name: /^Hypha/ }));
    await waitFor(() => expect(sent).toEqual([{ url: "/api/admin/variables/governance.default_method", method: "PUT", body: { value: "hypha" } }]));
  });

  it("says what the village gives up, before anybody chooses Hypha", async () => {
    await draw(state({ home: "village" }));
    expect(screen.getByText(/What the village gives up with Hypha/).textContent).toMatch(/no steward here can stop what passes/);
    expect(screen.getByText(/Constitutional changes are still voted here/)).toBeTruthy();
  });

  it("coming back, stops at the first refusal and says it in the server's words", async () => {
    await draw(state({ home: "hypha" }), () => ({ status: 409, body: { error: "This dial changes only by the village's vote now." } }));
    await userEvent.click(screen.getByRole("radio", { name: /^The village/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This dial changes only by the village's vote now."));
    expect(sent.map((s) => s.url)).toEqual(["/api/admin/variables/hypha.decisions_home"]);
  });

  it("offers Hypha only once the space's address and number are known", async () => {
    await draw(state({ home: "village", spaceId: null }));
    expect(screen.getByRole("radio", { name: /^Both/ })).toHaveProperty("disabled", true);
    expect(screen.getByRole("radio", { name: /^Hypha/ })).toHaveProperty("disabled", true);
    expect(screen.getByText(/First give this module/)).toBeTruthy();
  });

  it("hands over the words, and takes the proposal's number", async () => {
    await draw(state({ records: [record()] }));
    expect(screen.getByRole("link", { name: /Write it on Hypha/ }).getAttribute("href")).toBe("https://app.hypha.earth/en/dho/v/agreements/create");
    expect(screen.getByRole("button", { name: "Hand this to your Claude" })).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Or its number or address"), "41");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent[0]).toEqual({ url: "/api/admin/hypha/decisions/r1/bind", method: "POST", body: { proposal: "41" } }));
  });

  it("asks only somebody else whether the words match", async () => {
    await draw(state({ records: [record({ state: "bound", boundBy: "Ana", proposalId: "41" })] }));
    expect(screen.queryByRole("button", { name: "The words match" })).toBeNull();
    expect(screen.getByText(/Ana named proposal 41/)).toBeTruthy();
    cleanup();
    await draw(state({ records: [record({ state: "bound", boundBy: "Ana", proposalId: "41", mayMatch: true })] }));
    await userEvent.click(screen.getByRole("button", { name: "They differ" }));
    await waitFor(() => expect(sent[0].body).toEqual({ proposalId: "41", matches: false }));
  });
});

describe("the line on a decision's page", () => {
  afterEach(cleanup);
  it("says whether the decision waits, and links only to a proposal that is known", () => {
    const { rerender } = render(<RecordedOnHypha record={{ state: "prepared", waits: true, url: null, proposalId: null, digest: "c0de", document: "Every word of it" }} />);
    expect(screen.getByText("Every word of it")).toBeTruthy();
    expect(screen.getByText("c0de")).toBeTruthy();
    expect(screen.getByTestId("recorded-on-hypha").textContent).toContain("takes effect once it passes on Hypha too");
    expect(screen.queryByRole("link")).toBeNull();
    rerender(<RecordedOnHypha record={{ state: "confirmed", waits: false, url: "https://app.hypha.earth/x", proposalId: "41", digest: "c0de", document: null }} />);
    expect(screen.queryByText("c0de"), "a reader the document is kept from").toBeNull();
    expect(screen.getByRole("link", { name: "Proposal 41 on Hypha" }).getAttribute("href")).toBe("https://app.hypha.earth/x");
    rerender(<RecordedOnHypha record={{ state: "refused", waits: true, url: null, proposalId: "41", digest: "c0de", document: null }} />);
    expect(screen.getByTestId("recorded-on-hypha").textContent).toContain("It does not take effect");
  });
});
