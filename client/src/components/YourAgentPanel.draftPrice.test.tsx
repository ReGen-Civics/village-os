// @vitest-environment jsdom
/**
 * A draft waiting for your yes names the price before you say yes: in Your agent, and on the companion's card. The sentence is the
 * server's, the yes carries the price the card shows, and a refused yes reads the card again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { i18n } from "@lingui/core";
import YourAgentPanel from "./YourAgentPanel";
import YourCompanions from "./profileDash/YourCompanions";

vi.mock("@/components/voice/VoiceArea", () => ({ default: () => null }));

const TWELVE = { seatPrice: 12, seatToken: "credits", seatTokenName: "Credits", priceSentence: "El precio es 12 Credits." };
const TWENTY = { ...TWELVE, seatPrice: 20, priceSentence: "El precio es 20 Credits." };
const CHANGED = "The price changed, so nothing was taken. Read it as it is now, or open this page again to see it, then answer.";
const SETUP = { origin: "https://village.example.org", skillsUrl: "", openapiUrl: "", tokenEnvVar: "VILLAGE_AGENT_TOKEN", scopes: [], readScopes: [], intentsOpen: false, memberSecrets: true, memberSecretsSentence: "", providers: [], signatureHeader: "" };
const COMPANION = {
  id: "c1", scope: "personal", scopeId: "", provider: "village", engine: "the village guide", engineConnected: true, chatEngine: "the village guide",
  outsideEngine: "", name: "Scarlet", scopeLine: "Your companion", look: { source: "nature", art: "scarlet-macaw" }, lookUrl: null, persona: null,
  dailyCap: 3, status: "active", sortOrder: 0, questions: [], heldCount: 0, doneThisWeek: [],
};

type Price = typeof TWELVE;
/** What the gathering asks as the server answers it; the yes is refused when the price sent is another one. */
let asks: Price | undefined;
let decided: boolean;
let sent: Array<{ url: string; body: string }>;

const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;
function answer(url: string, init?: RequestInit): Response {
  if (init?.method === "POST" && /\/(confirm|reject|decline)$/.test(url)) {
    sent.push({ url, body: String(init.body) });
    if (url.endsWith("/confirm") && JSON.parse(String(init.body)).price?.seatPrice !== asks?.seatPrice) return reply({ error: CHANGED, reason: "price_changed" }, 409);
    decided = true;
    return reply({ success: true });
  }
  const price = asks ? { price: asks } : {};
  if (url === "/api/agent/setup") return reply(SETUP);
  if (url === "/api/agent/drafts") {
    return reply({ drafts: decided ? [] : [{ id: "mdr-1", kind: "event_rsvp", payload: { eventId: "ev-1", status: "going" }, source: "assistant", status: "proposed", createdAt: "2027-01-02T10:00:00Z", event: { id: "ev-1", title: "Long supper", startsAt: "2027-01-08T19:00:00Z", status: "scheduled" }, ...price }] });
  }
  if (url === "/api/agent/profile") return reply({ profile: { aboutMe: "", aboutTier: "private", matchingConsent: false }, consentSentence: "" });
  if (url === "/api/me/companions") {
    const draft = {
      id: "it-1", type: "draft", kind: "rsvp", status: "open", title: "Answer Going to Long supper", body: null, detail: ["Your answer: going.", asks?.priceSentence].filter(Boolean).join("\n"),
      onYes: null, yesLabel: "Send my answer", editable: ["status"], payload: { eventId: "ev-1", status: "going" }, source: "Source: the gathering's page.", blocking: false, dueOn: null, dayKey: "2027-01-02", answer: null, outcomeRef: null, ...price,
    };
    return reply({ companions: [{ ...COMPANION, drafts: decided ? [] : [draft] }], ceiling: 3, today: "2027-01-02", consent: null });
  }
  return reply({});
}

beforeEach(() => {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  asks = TWELVE;
  decided = false;
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => answer(String(url), init)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** True when `a` is read before `b`. */
const before = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("the draft in Your agent", () => {
  const open = async () => {
    render(<YourAgentPanel person="u-1" />);
    const setUp = screen.queryByRole("button", { name: "Set up" });
    if (setUp) fireEvent.click(setUp);
    return screen.findByRole("button", { name: "Yes, send it" });
  };

  it("says the server's sentence before the yes, and the yes carries that price", async () => {
    const yes = await open();
    expect(before(screen.getByText("El precio es 12 Credits."), yes)).toBe(true);
    fireEvent.click(yes);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].url).toBe("/api/agent/drafts/mdr-1/confirm");
    expect(JSON.parse(sent[0].body)).toEqual({ price: TWELVE });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Yes, send it" })).toBeNull());
  });

  it("sends one answer for quick presses: the first is answered, and the card read again, before another goes", async () => {
    const yes = await open();
    fireEvent.click(yes);
    fireEvent.click(yes);
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Yes, send it" })).toBeNull());
    expect(sent.map((s) => s.url)).toEqual(["/api/agent/drafts/mdr-1/confirm"]);
  });

  it("takes the next press after a yes that did not arrive", async () => {
    const yes = await open();
    const answers = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => { if (String(url).endsWith("/confirm")) throw new TypeError("offline"); return answers(url, init); });
    fireEvent.click(yes);
    expect(await screen.findByText("Could not decide that draft")).toBeTruthy();
    vi.mocked(fetch).mockImplementation(answers);
    await waitFor(() => { fireEvent.click(yes); expect(sent).toHaveLength(1); });
  });

  it("when the price moved, says so, shows the new price, and the next yes is for that one", async () => {
    const yes = await open();
    asks = TWENTY;
    fireEvent.click(yes);
    expect(await screen.findByText("El precio es 20 Credits.")).toBeTruthy();
    expect(screen.queryByText("El precio es 12 Credits.")).toBeNull();
    expect(screen.getByText(CHANGED)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yes, send it" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(JSON.parse(sent[1].body)).toEqual({ price: TWENTY });
    // The sentence about the earlier yes is gone once a new one is sent.
    await waitFor(() => expect(screen.queryByText(CHANGED)).toBeNull());
  });

  it("a free gathering's card says nothing about a price, and its yes sends the same empty body", async () => {
    asks = undefined;
    const yes = await open();
    expect(screen.queryByText(/precio|price/i)).toBeNull();
    fireEvent.click(yes);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toBe("{}");
  });
});

describe("the draft on a companion's card", () => {
  const open = async () => {
    render(<YourCompanions />);
    return screen.findByRole("button", { name: "Send my answer" });
  };

  it("shows the price above the yes, sends it with the yes, and shows the new one after a refusal", async () => {
    const yes = await open();
    expect(before(screen.getByText(/El precio es 12 Credits\./), yes)).toBe(true);
    asks = TWENTY;
    fireEvent.click(yes);
    expect(await screen.findByText(/El precio es 20 Credits\./)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(CHANGED);
    fireEvent.click(screen.getByRole("button", { name: "Send my answer" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent.map((s) => JSON.parse(s.body))).toEqual([{ price: TWELVE }, { price: TWENTY }]);
  });

  it("an edited answer carries the price beside the edit, and a free one sends the same empty body", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Edit first" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, with my changes" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(JSON.parse(sent[0].body)).toEqual({ edits: { status: "going" }, price: TWELVE });
    cleanup();
    asks = undefined;
    decided = false;
    fireEvent.click(await open());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].body).toBe("{}");
  });
});
