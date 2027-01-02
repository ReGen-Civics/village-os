// @vitest-environment jsdom
/**
 * What the Propose a Quest page says once an idea has been sent.
 *
 * THE DEFECT: an idea past the open-idea allowance, or carrying an email
 * address in its words, is stored in the team's inbox and never reaches the
 * review queue (server/lib/publicForms.ts). The page said "Your Quest idea is
 * in." for those too, so a person waited on a queue their idea was never in.
 * `POST /api/forms/submit` now answers where the idea went, and these hold the
 * page to saying it, with the reason in words its sender can act on.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ now: { user: null } as { user: { name: string; email: string } | null } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.now, useOptionalAuth: () => auth.now }));
vi.mock("@/lib/gameApi", () => ({
  authToken: () => null,
  fetchConfigCached: async () => ({ project: { name: "Sample Village" } }),
  // The registry's names by slug, as GET /api/game/config serves them.
  useGameConfig: () => ({
    currency: { name: "Gratitude", names: { gratitude: "Gratitude", credits: "Village Credits", "earned-equity": "Earned Equity" } },
  }),
}));
vi.mock("@/hooks/useTokenNames", () => ({ useTokenName: () => "Gratitude" }));
// The guided chat is its own component and is not offered here: the assistant answers unavailable.
vi.mock("@/components/GuideChat", () => ({ default: () => null }));

import ProposeQuest from "./ProposeQuest";

const fetchMock = vi.fn();

/** Serve the page's reads, and answer the submission with `answer`. */
function serve(answer: unknown) {
  fetchMock.mockImplementation(async (url: string) => {
    const body =
      url === "/api/forms/submit" ? answer : url === "/api/assistant/status" ? { available: false } : {};
    return { ok: true, status: 200, json: async () => body };
  });
}

/** Fill the three required fields and send. */
async function send() {
  render(<ProposeQuest />);
  fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: "Ada Wren" } });
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "ada@example.test" } });
  fireEvent.change(screen.getByLabelText(/What do you want to do/), {
    target: { value: "Turn the old bookcase into a seed library." },
  });
  fireEvent.click(screen.getByRole("button", { name: /Send your Quest proposal/ }));
}

beforeEach(() => {
  window.localStorage.clear();
  auth.now = { user: null };
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("what the form offers as compensation", () => {
  // Rye, 2026-11-01: "Gratitude ONLY for the recognition token and NOT for the
  // credit or earned equity tokens". Gratitude never pays work, so the example
  // answer names the village's pay tokens by their registry names.
  it("names Credits and the contribution token, never equity, and never offers Gratitude", () => {
    render(<ProposeQuest />);
    const asked = screen.getByLabelText(/What compensation, if any, do you want\?/) as HTMLTextAreaElement;
    expect(asked.placeholder).not.toMatch(/gratitude/i);
    expect(asked.placeholder).toContain("Village Credits");
    // The village has no word of its own and its registry says equity, so members read the platform default (the lead, 19 Nov 2026).
    expect(asked.placeholder).toContain("Contribution tokens");
    expect(asked.placeholder).not.toMatch(/equity/i);
  });
});

describe("after a Quest idea is sent", () => {
  it("says it is in when it reached the review queue", async () => {
    serve({ success: true, id: "s1", idea: { queued: true } });
    await send();
    expect(await screen.findByText("Your Quest idea is in.")).toBeTruthy();
    // When they hear back, said once it is sent (the lead, 24 Nov 2026).
    expect(document.querySelector("[data-route-promise]")?.textContent).toBe("You'll hear from us within one moon cycle.");
  });

  it("says a member's idea past the allowance was held, how many is the allowance, and what to do", async () => {
    serve({ success: true, id: "s2", idea: { queued: false, held: "over_allowance", member: true, allowance: 3 } });
    await send();
    expect(await screen.findByText("Your Quest idea is saved, and held back from review.")).toBeTruthy();
    expect(screen.queryByText("Your Quest idea is in.")).toBeNull();
    expect(screen.getByText(/It is in the Sample Village team's inbox\. It is not in the queue a steward reads/)).toBeTruthy();
    expect(screen.getByText(/You already have 3 Quest ideas waiting for a steward/)).toBeTruthy();
    expect(screen.getByText(/When a steward decides on one of yours, send this one again\./)).toBeTruthy();
  });

  it("names the visitors' shared allowance to a visitor, and the way past it", async () => {
    serve({ success: true, id: "s3", idea: { queued: false, held: "over_allowance", member: false, allowance: 10 } });
    await send();
    expect(await screen.findByText(/10 ideas from visitors are already waiting for a steward/)).toBeTruthy();
    expect(screen.getByText(/sign in and send it again/)).toBeTruthy();
  });

  it("says an idea carrying an email address was held, and sends its sender back to the form with their words kept", async () => {
    serve({ success: true, id: "s4", idea: { queued: false, held: "contained_an_email", member: false, allowance: null } });
    await send();
    expect(await screen.findByText(/Its words carry an email address/)).toBeTruthy();
    expect(screen.getByText(/Take the address out of the title and your answers, and send it again/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Change it and send again" }));
    const what = (await screen.findByLabelText(/What do you want to do/)) as HTMLTextAreaElement;
    expect(what.value).toBe("Turn the old bookcase into a seed library.");
  });

  it("reads an answer with no receipt as in, which is what an older server sends", async () => {
    serve({ success: true, id: "s5" });
    await send();
    await waitFor(() => expect(screen.getByText("Your Quest idea is in.")).toBeTruthy());
  });
});

describe("each answer's limit (the ops request of 19 Nov 2026)", () => {
  it("counts every answer, keeps a long one whole, and holds the send with the reason", async () => {
    serve({ ok: true });
    render(<ProposeQuest />);
    fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: "Ada Wren" } });
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "ada@example.test" } });
    const what = screen.getByLabelText(/What do you want to do/) as HTMLTextAreaElement;
    const long = "s".repeat(8000 + 12);
    fireEvent.change(what, { target: { value: long } });
    expect(what.value).toBe(long);
    expect(document.querySelectorAll("[data-limit-signs]").length).toBe(5);
    expect(document.querySelector('[data-limit-signs="over"] [data-limit-notice]')?.textContent).toBe("12 characters over the limit. Trim 12 characters to send. Everything you wrote is kept.");
    fireEvent.click(screen.getByRole("button", { name: /Send your Quest proposal/ }));
    expect(await screen.findByText("One answer is longer than its box holds. Trim the answer marked under its box, then send.")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/forms/submit")).toBe(false);
  });
});

describe("their words and their file", () => {
  /** The bare name is from before every name said who wrote. */
  const DRAFT = "propose-quest-draft";
  const OUT = `${DRAFT}:by:@:`;
  const what = () => screen.getByLabelText(/What do you want to do/) as HTMLTextAreaElement;

  it("keeps what they typed when they leave and come back", () => {
    serve({ success: true });
    const page = render(<ProposeQuest />);
    fireEvent.change(what(), { target: { value: "A seed library in the old bookcase." } });
    page.unmount();
    render(<ProposeQuest />);
    expect(what().value).toBe("A seed library in the old bookcase.");
  });

  it("forgets the draft once the idea is in the queue, and keeps it while the idea is held", async () => {
    serve({ success: true, idea: { queued: false, held: "contained_an_email" } });
    await send();
    await screen.findByText(/held back from review/);
    expect(window.localStorage.getItem(OUT)).toContain("seed library");
    fireEvent.click(screen.getByRole("button", { name: /Change it and send again/ }));
    serve({ success: true, idea: { queued: true } });
    fireEvent.click(screen.getByRole("button", { name: /Send your Quest proposal/ }));
    await screen.findByText(/Your Quest idea is in/);
    await waitFor(() => expect(window.localStorage.getItem(OUT)).toBeNull());
  });

  it("clears only on a second press", () => {
    serve({ success: true });
    render(<ProposeQuest />);
    fireEvent.change(what(), { target: { value: "A seed library." } });
    fireEvent.click(screen.getByRole("button", { name: "Clear them" }));
    expect(what().value).toBe("A seed library.");
    expect(window.localStorage.getItem(OUT)).toContain("A seed library.");
    fireEvent.click(screen.getByRole("button", { name: "Yes, clear every answer" }));
    expect(what().value).toBe("");
    expect(window.localStorage.getItem(OUT)).toBeNull();
  });

  it("sends a PDF ahead and names it on the idea", async () => {
    const name = `proposal-${Date.now()}-ab12c.pdf`;
    fetchMock.mockImplementation(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => (url === "/api/work-with-us/attachment" ? { filename: name, originalName: "x.pdf" } : url === "/api/assistant/status" ? { available: false } : { success: true, idea: { queued: true } }),
    }));
    const { container } = render(<ProposeQuest />);
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [new File(["%PDF-1.7"], "my plan.pdf", { type: "application/pdf" })] } });
    await screen.findByText("my plan.pdf");
    fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: "Ada Wren" } });
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "ada@example.test" } });
    fireEvent.change(what(), { target: { value: "A seed library." } });
    fireEvent.click(screen.getByRole("button", { name: /Send your Quest proposal/ }));
    await screen.findByText(/Your Quest idea is in/);
    const sent = fetchMock.mock.calls.find(([url]) => url === "/api/forms/submit")!;
    expect(JSON.parse(sent[1].body).data).toMatchObject({ attachment: name, attachmentName: "my plan.pdf" });
  });

  it("says when a file cannot go, before sending anything", async () => {
    serve({ success: true });
    const { container } = render(<ProposeQuest />);
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [new File(["x"], "setup.exe")] } });
    expect((await screen.findByRole("alert")).textContent).toContain("setup.exe");
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/work-with-us/attachment")).toBe(false);
  });

  it("asks for a file again when the draft is older than the server keeps one", () => {
    serve({ success: true });
    window.localStorage.setItem(DRAFT, JSON.stringify({ savedAt: new Date().toISOString(), whatYouWantToDo: "A seed library.", attachment: `proposal-${Date.now() - 3 * 86_400_000}-ab12c.pdf`, attachmentName: "my plan.pdf" }));
    render(<ProposeQuest />);
    expect(what().value).toBe("A seed library.");
    expect(screen.getByText(/We no longer have my plan.pdf/)).toBeTruthy();
  });
});

describe("whose words come back, and for how long", () => {
  const DRAFT = "propose-quest-draft";
  const ANA = { name: "Ana Wren", email: "ana@example.test" };
  const BEN = { name: "Ben Field", email: "ben@example.test" };
  const box = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;
  const said = () => [box(/Your name/).value, box(/^Email/).value, box(/What do you want to do/).value];
  const KEPT = "We kept your words from last time.";
  const SAVES = "Your words save on this device as you go.";
  const keep = (over: Record<string, string> = {}, key = DRAFT) =>
    window.localStorage.setItem(key, JSON.stringify({ savedAt: new Date().toISOString(), name: ANA.name, email: ANA.email, whatYouWantToDo: "A seed library.", ...over }));
  beforeEach(() => serve({ success: true }));

  it("another person signed in on the same browser finds their own name on a blank form, and the first finds theirs again", () => {
    auth.now = { user: ANA };
    const first = render(<ProposeQuest />);
    fireEvent.change(box(/What do you want to do/), { target: { value: "A seed library." } });
    first.unmount();
    auth.now = { user: BEN };
    const second = render(<ProposeQuest />);
    expect(said()).toEqual([BEN.name, BEN.email, ""]);
    expect(screen.queryByText(KEPT)).toBeNull();
    second.unmount();
    auth.now = { user: null };
    const third = render(<ProposeQuest />);
    expect(said()).toEqual(["", "", ""]);
    third.unmount();
    auth.now = { user: ANA };
    render(<ProposeQuest />);
    expect(said()).toEqual([ANA.name, ANA.email, "A seed library."]);
    expect(screen.getByText(KEPT)).toBeTruthy();
  });

  it("words written before signing in come back to the person whose address is on them, and to nobody else signed in", () => {
    keep();
    auth.now = { user: BEN };
    const ben = render(<ProposeQuest />);
    expect(said()).toEqual([BEN.name, BEN.email, ""]);
    ben.unmount();
    auth.now = { user: ANA };
    render(<ProposeQuest />);
    expect(said()[2]).toBe("A seed library.");
  });

  it("signing out with the page open leaves nothing of theirs on it, and no idea under nobody's name", async () => {
    const readAgain = vi.fn();
    const real = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: new Proxy({} as Location, { get: (_t, k) => { const v = k === "reload" ? readAgain : (real as any)[k]; return typeof v === "function" && k !== "reload" ? v.bind(real) : v; } }) });
    try {
      auth.now = { user: ANA };
      const page = render(<ProposeQuest />);
      fireEvent.change(box(/What do you want to do/), { target: { value: "A seed library." } });
      auth.now = { user: null };
      page.rerender(<ProposeQuest />);
      expect(screen.queryByLabelText(/What do you want to do/)).toBeNull();
      expect(document.body.textContent).not.toContain("Ana");
      expect(readAgain).toHaveBeenCalledTimes(1);
      await new Promise((r) => setTimeout(r, 30));
      expect(Object.keys(window.localStorage).filter((k) => k.startsWith(DRAFT))).toEqual([`${DRAFT}:by:ana%40example.test:`]);
      page.unmount();
      const next = render(<ProposeQuest />);
      expect(said()).toEqual(["", "", ""]);
      next.unmount();
      auth.now = { user: ANA };
      render(<ProposeQuest />);
      expect(said()[2]).toBe("A seed library.");
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: real });
    }
  });

  it("an idea begun before signing in goes under its writer's name as soon as we know them, so nobody signed out meets it after", () => {
    keep();
    auth.now = { user: ANA };
    render(<ProposeQuest />).unmount();
    expect(Object.keys(window.localStorage)).toEqual([`${DRAFT}:by:ana%40example.test:`]);
    auth.now = { user: null };
    render(<ProposeQuest />);
    expect(said()).toEqual(["", "", ""]);
  });

  it("an idea written before signing in, with no address on it, is shown when asked for, and is theirs from then on", async () => {
    const SHOW = { name: "Show what was written" };
    keep({ name: "", email: "" });
    auth.now = { user: ANA };
    const page = render(<ProposeQuest />);
    expect(said()).toEqual([ANA.name, ANA.email, ""]);
    fireEvent.click(screen.getByRole("button", SHOW));
    expect(said()).toEqual([ANA.name, ANA.email, "A seed library."]);
    expect(document.activeElement?.textContent).toContain(KEPT);
    expect(Object.keys(window.localStorage)).toEqual([`${DRAFT}:by:ana%40example.test:`]);
    page.unmount();
    // Control: with an idea of their own, or signed out, there is nothing to ask for.
    keep({ name: "", email: "" });
    const again = render(<ProposeQuest />);
    expect(screen.queryByRole("button", SHOW)).toBeNull();
    again.unmount();
    auth.now = { user: null };
    render(<ProposeQuest />);
    expect(screen.queryByRole("button", SHOW)).toBeNull();
  });

  it("one under a name that does not say who, beside somebody's own, is offered to nobody signed out and is not deleted", () => {
    keep();
    keep({}, `${DRAFT}:by:ben%40example.test:`);
    render(<ProposeQuest />);
    expect(said()).toEqual(["", "", ""]);
    expect(window.localStorage.getItem(DRAFT)).toContain("A seed library.");
  });

  it("the line at the top clears another person's words, their name and address with them, on the second press", async () => {
    keep();
    render(<ProposeQuest />);
    expect(screen.getByText(KEPT)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Not yours? Clear them." }));
    expect(said()[2]).toBe("A seed library.");
    fireEvent.click(screen.getByRole("button", { name: "Yes, clear every answer" }));
    expect(said()).toEqual(["", "", ""]);
    expect(window.localStorage.getItem(DRAFT)).toBeNull();
    expect(screen.queryByText(KEPT)).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(box(/Your name/)));
  });

  it("goes after thirty days, and opening it is no change to its date", () => {
    const old = new Date(Date.now() - 20 * 86_400_000).toISOString();
    keep({ savedAt: old });
    const page = render(<ProposeQuest />);
    expect(said()[2]).toBe("A seed library.");
    expect(JSON.parse(window.localStorage.getItem(DRAFT)!).savedAt).toBe(old);
    page.unmount();
    keep({ savedAt: new Date(Date.now() - 31 * 86_400_000).toISOString() });
    render(<ProposeQuest />);
    expect(said()).toEqual(["", "", ""]);
    expect(window.localStorage.getItem(DRAFT)).toBeNull();
  });

  it("says the words are saved only when this browser took them", () => {
    render(<ProposeQuest />);
    fireEvent.change(box(/What do you want to do/), { target: { value: "A seed library." } });
    expect(screen.getByText(SAVES)).toBeTruthy();
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    fireEvent.change(box(/What do you want to do/), { target: { value: "A seed library, and a table." } });
    expect(screen.queryByText(SAVES)).toBeNull();
    full.mockRestore();
  });
});
