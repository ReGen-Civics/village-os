// @vitest-environment jsdom
/** Choosing where a token lives: the amounts come first, a start needs the name typed, and a refusal leaves the button shut. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { HomePreview, HomesView } from "@shared/hyphaHomes";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "a-session" }));
vi.mock("../HyphaBridgePanel", () => ({ default: () => <p>the bridge</p> }));

import TokensPart from "./TokensPart";

const none = { people: 0, units: 0 };
const view = (over: Partial<HomesView["tokens"][number]> = {}, rest: Partial<HomesView> = {}): HomesView => ({
  newTokens: "village",
  tokens: [{ slug: "beans", name: "Beans", decimals: 2, home: "both", state: "linked", onlyThere: false, waits: none, kept: none, keptBy: [], ...over }],
  watch: [],
  ...rest,
});
const preview = (over: Partial<HomePreview> = {}): HomePreview => ({
  slug: "beans", name: "Beans", decimals: 2, from: "both", to: "hypha", starts: true, members: { people: 3, units: 60_00 }, goes: { people: 2, units: 40_00 },
  waits: { people: 1, units: 20_00 }, kept: none, elsewhere: none, prices: [], refused: null, ...over,
});

let sent: Array<{ method: string; url: string; body: any }>;
function serve(state: HomesView, p: HomePreview = preview()) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") {
      sent.push({ method: init.method, url: String(url), body: JSON.parse(String(init.body)) });
      return { ok: true, status: 200, json: async () => ({ success: true }) };
    }
    return { ok: true, status: 200, json: async () => (String(url).includes("/preview") ? { preview: p } : state) };
  }));
}

describe("TokensPart", () => {
  beforeEach(() => { sent = []; });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("shows the people and amounts before anything is sent, and starts only on the typed name", async () => {
    serve(view(), preview({ prices: ["1 gathering(s) asking a seat fee"] }));
    render(<TokensPart />);
    await userEvent.click(await screen.findByRole("button", { name: "Beans: Hypha only" }));
    const shown = await screen.findByTestId("home-preview");
    expect(within(shown).getByText(/40.*held by 2/)).toBeInTheDocument();
    expect(within(shown).getByText(/20.*held by 1/)).toBeInTheDocument();
    expect(screen.getByText(/Nobody could pay for these any more.*1 gathering/)).toBeInTheDocument();
    const go = screen.getByRole("button", { name: "Choose this" });
    expect(go).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Type Beans to start"), "bean");
    expect(go).toBeDisabled();
    expect(sent).toEqual([]);
    await userEvent.type(screen.getByLabelText("Type Beans to start"), "s");
    await userEvent.click(go);
    await waitFor(() => expect(sent).toEqual([{ method: "POST", url: "/api/admin/hypha/homes/beans", body: { home: "hypha", confirm: "beans" } }]));
  });

  it("keeps the button shut on a refusal, and says why", async () => {
    serve(view(), preview({ refused: "1 stay(s) are being charged in Beans" }));
    render(<TokensPart />);
    await userEvent.click(await screen.findByRole("button", { name: "Beans: Hypha only" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("1 stay(s)");
    expect(screen.getByRole("button", { name: "Choose this" })).toBeDisabled();
  });

  it("asks no name on the way back to the village", async () => {
    serve(view({ home: "hypha", onlyThere: true, waits: { people: 4, units: 5_00 }, kept: { people: 1, units: 1_00 }, keptBy: [{ userId: "u1", name: "Ana" }] }), preview({ from: "hypha", to: "village", starts: false }));
    render(<TokensPart />);
    expect(await screen.findByText(/waits here for a Hypha wallet. People: 4/)).toBeInTheDocument();
    expect(screen.getByText(/came home or a move was taken back. People: 1/)).toBeInTheDocument();
    expect(screen.queryByText("Start it")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Send Ana's on to Hypha" }));
    await waitFor(() => expect(sent).toEqual([{ method: "POST", url: "/api/admin/hypha/homes/beans/send-on", body: { userId: "u1" } }]));
    sent = [];
    await userEvent.click(screen.getByRole("button", { name: "Beans: The village" }));
    await userEvent.click(await screen.findByRole("button", { name: "Choose this" }));
    await waitFor(() => expect(sent[0].body).toMatchObject({ home: "village" }));
  });

  it("offers the start for a token that was chosen for Hypha and never begun", async () => {
    serve(view({ home: "hypha" }));
    render(<TokensPart />);
    expect(await screen.findByText(/Chosen, and not running/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Beans: Hypha only" })).toHaveTextContent("Start it");
  });

  it("writes the dial for new tokens, and says what the daily look found", async () => {
    serve(view({}, { watch: [{ subject: "token:beans", checkedAt: "2027-01-02T00:00:00Z", findings: [{ code: "new-code", detail: "0xbad" }] }, { subject: "space:7", checkedAt: null, findings: [] }] }));
    render(<TokensPart />);
    expect(await screen.findByText(/contract was replaced/)).toBeInTheDocument();
    expect(screen.getByText("Space 7")).toBeInTheDocument();
    expect(screen.getByText("As it should be.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /The village/ })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: /Hypha only/ }));
    await waitFor(() => expect(sent).toEqual([{ method: "PUT", url: "/api/admin/variables/hypha.tokens_home", body: { value: "hypha" } }]));
  });
});
