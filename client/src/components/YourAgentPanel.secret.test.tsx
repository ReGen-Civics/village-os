// @vitest-environment jsdom
/**
 * "Mint token" copies the token, says so, and brings it into view; a refusal is said where the person pressed, and a
 * copy the browser refused is never called "Copied" (lib/secretCopy).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { i18n } from "@lingui/core";
import YourAgentPanel from "./YourAgentPanel";

vi.mock("@/components/voice/VoiceArea", () => ({ default: () => null }));
const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const SETUP = { origin: "https://village.example.org", skillsUrl: "", openapiUrl: "", tokenEnvVar: "VILLAGE_AGENT_TOKEN", scopes: ["moon.read"], readScopes: ["moon.read"], intentsOpen: false, memberSecrets: true, memberSecretsSentence: "", providers: [], signatureHeader: "X-Sig" };
const NEW_TOKEN = "vos_test_abc";

let mintAnswer: { status: number; body: unknown };
let finishMint: () => void;
/** What the clipboard holds, and what was asked of it. */
let held: string;
let asked: string[];
let refuse: boolean;

const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

beforeEach(() => {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  held = "what was there before";
  asked = [];
  refuse = false;
  mintAnswer = { status: 201, body: { token: NEW_TOKEN } };
  for (const f of Object.values(toast)) f.mockClear();
  vi.stubGlobal("ClipboardItem", class { constructor(public data: Record<string, Promise<Blob>>) {} });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      write: async ([item]: Array<{ data: Record<string, Promise<Blob>> }>) => {
        asked.push("write");
        const blob = await item.data["text/plain"];
        if (refuse) throw new Error("refused");
        held = await new Promise<string>((done) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.readAsText(blob); });
      },
      writeText: async (text: string) => {
        asked.push("writeText");
        if (refuse) throw new Error("refused");
        held = text;
      },
    },
  });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/agent/setup") return reply(SETUP);
    if (url === "/api/agent/tokens" && init?.method === "POST") {
      await new Promise<void>((done) => { finishMint = done; });
      return reply(mintAnswer.body, mintAnswer.status);
    }
    if (url === "/api/agent/tokens") return reply({ tokens: [] });
    if (url === "/api/agent/inbox") return reply({ inbox: null, deliveries: [] });
    if (url === "/api/agent/key") return reply({ key: null });
    if (url === "/api/agent/profile") return reply({ profile: { aboutMe: "", aboutTier: "private", matchingConsent: false }, consentSentence: "" });
    if (url === "/api/agent/statements") return reply({ statements: [] });
    return reply({ drafts: [] });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const mintButton = () => screen.getByRole("button", { name: "Mint token" });
const nameBox = () => screen.getByPlaceholderText(/A name you will recognise/);

async function draw() {
  render(<YourAgentPanel person="u-1" startOpen />);
  await screen.findByRole("checkbox", { name: /moon\.read/ });
}
async function press() {
  fireEvent.change(nameBox(), { target: { value: "laptop" } });
  fireEvent.click(mintButton());
}

describe("minting a token", () => {
  it("says why the button is grey", async () => {
    await draw();
    expect(mintButton()).toBeDisabled();
    expect(mintButton()).toHaveAccessibleDescription("Name it first.");
    fireEvent.change(nameBox(), { target: { value: "laptop" } });
    for (const box of screen.getAllByRole("checkbox")) if ((box as HTMLInputElement).checked && box.closest("#make-your-token")) fireEvent.click(box);
    expect(mintButton()).toHaveAccessibleDescription("Tick at least one thing it may do.");
  });

  it("asks for the copy inside the press, then copies, says so, and brings the card into view", async () => {
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function () { scrolled.push(this); };
    await draw();
    await press();
    // Before the server has answered: the browser only takes a copy during the press.
    expect(asked).toEqual(["write"]);
    finishMint();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Copied. Your token for laptop is on your clipboard.", { duration: 6000 }));
    expect(held).toBe(NEW_TOKEN);
    const card = screen.getByRole("group", { name: /Already copied/ });
    expect(document.activeElement).toBe(card);
    expect(scrolled).toContain(card);
    expect(screen.getByRole("button", { name: "Copy again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I have copied it" })).toBeInTheDocument();
  });

  it("leaves the clipboard alone when the mint is refused, and says why beside the button", async () => {
    mintAnswer = { status: 400, body: { error: "That name is taken." } };
    await draw();
    await press();
    finishMint();
    expect(await screen.findByRole("alert")).toHaveTextContent("That name is taken.");
    expect(screen.getByRole("alert").parentElement).toContainElement(mintButton());
    expect(toast.error).toHaveBeenCalledWith("That name is taken.", { duration: 6000 });
    expect(toast.success).not.toHaveBeenCalled();
    expect(held).toBe("what was there before");
  });

  it("never says Copied when the browser refuses", async () => {
    refuse = true;
    await draw();
    await press();
    finishMint();
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith("Your token is ready. Press Copy: this browser would not copy it for you.", { duration: 6000 }));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: /would not copy it/ })).toHaveTextContent(/Press Copy/);
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Select it and copy it yourself.");
    expect(screen.queryByText("Copied")).toBeNull();
  });
});
