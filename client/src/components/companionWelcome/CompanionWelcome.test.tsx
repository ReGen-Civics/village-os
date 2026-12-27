// @vitest-environment jsdom
/**
 * MEET YOUR COMPANION (approved design, 14 Nov 2026): the egg beats save what
 * the member chose through their own routes, a lens is stored only with a yes,
 * Skip for now keeps the beat, and the tour lights real sections and drops one
 * the page does not show.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import type { CompanionView } from "@shared/companionItems";
import type { WelcomePayload } from "@shared/companionPersona";
import { visitorFacts, yourPathAll, type PathFacts } from "@shared/yourPath";
import type { PathView } from "@/lib/usePath";

const calls: { path: string; method: string; body: any }[] = [];
vi.mock("@/lib/gameApi", () => ({
  gameFetch: async (path: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ path, method: String(init.method ?? "GET"), body });
    const lenses = path.includes("companion-lenses") && init.method === "PUT" ? [{ lens: "own", data: body.data, note: "x", updatedAt: "" }] : [];
    return { ok: true, json: async () => ({ lenses, state: null }) } as Response;
  },
}));
vi.mock("@/components/MicButton", () => ({ default: () => null }));

import CompanionWelcome from "./CompanionWelcome";

i18n.load("en", {});
i18n.activate("en");
const render = (ui: ReactElement) => rtlRender(<I18nProvider i18n={i18n}>{ui}</I18nProvider>);

const companion = (over: Partial<CompanionView>): CompanionView =>
  ({
    id: "c1",
    scope: "personal",
    scopeId: "",
    provider: "village",
    engine: "Maia",
    engineConnected: true,
    chatEngine: "Maia",
    outsideEngine: "Sera",
    name: "Pip",
    scopeLine: "Personal companion",
    look: { source: "choose", pet: "horns", tint: "gold" },
    lookUrl: null,
    persona: null,
    dailyCap: 3,
    status: "active",
    sortOrder: 0,
    questions: [],
    drafts: [],
    heldCount: 0,
    doneThisWeek: [],
    ...over,
  }) as CompanionView;

const payload: WelcomePayload = { state: null, lenses: [], geneKeys: null };
const army = [companion({}), companion({ id: "r1", scope: "role", scopeId: "treasurer", name: "Ledger", scopeLine: "Treasurer companion", look: { source: "choose", pet: "star", tint: "leaf" } })];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const saved = (beat: number, status: string) => calls.some((c) => c.path === "/api/me/companion-welcome" && c.method === "PUT" && c.body.beat === beat && c.body.status === status);

/** The member's path at one moment, as the page hands it over. */
const pathWith = (over: Partial<PathFacts>): PathView => {
  const all = yourPathAll({ ...visitorFacts(new Date("2026-12-23T18:00:00Z"), "UTC"), person: { kind: "account", role: "user", founderPowerStands: false, proposals: [] }, ...over });
  return { ...all[0], today: "2026-12-23", also: all.slice(1), dates: {}, visitor: false };
};
const day = (title: string, who?: string) => ({ title, dueOn: "2026-12-23", day: 1, ...(who === undefined ? {} : { with: who }) });
const firstDay = (title: string, who?: string) => pathWith({ onboarding: { title: "Our first 14 days", dueOn: "2027-01-05", next: day(title, who) } });

/** Its last words sent everybody to a question that was often not there, and named nothing real to do (VD-1, 23 Dec 2026). */
describe("how the welcome ends", () => {
  const end = (companions: CompanionView[], path: PathView | null, onClose = vi.fn()) => {
    render(<CompanionWelcome firstName="Rowan" companions={companions} payload={payload} startBeat={7} onTab={() => {}} onClose={onClose} path={path} />);
    return onClose;
  };
  const question = { id: "q1", status: "open" } as never;

  it("with a question waiting, sends them to it", () => {
    end([companion({ questions: [question] })], firstDay("Meet your circle"));
    expect(screen.getByText(/My first question is waiting for you in Your companions/)).toBeTruthy();
    expect(document.querySelector("[data-first-step]")).toBeNull();
  });

  it("with none waiting, hands over their own first step, and its button goes there", () => {
    const onClose = end([companion({ questions: [{ id: "q1", status: "answered" } as never] }), army[1]], firstDay("Meet your circle"));
    expect(screen.getByText("That's the whole place, Rowan. Your first step: Meet your circle.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/first question/);
    const act = document.querySelector("[data-first-step] [data-next-act]") as HTMLAnchorElement;
    expect(act.textContent).toContain("Open our first days");
    expect(act.getAttribute("href")).toContain("#onboarding");
    act.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(act);
    expect(saved(7, "done")).toBe(true);
    // The page is on its way to the step: nothing pulls it back to the top.
    expect(onClose).toHaveBeenCalledWith("done", 7, "Pip", true);
  });

  it("says a step of ours is ours", () => {
    end([companion({})], firstDay("A welcome from the Welcomers", "Wren"));
    expect(screen.getByText("That's the whole place, Rowan. First, from us: A welcome from the Welcomers.")).toBeTruthy();
  });

  it("promises nothing where no step is known, and the gold button goes to the profile", () => {
    const onClose = end([companion({})], null);
    expect(screen.getByText("That's the whole place, Rowan! Call me any time, I'm always on your profile.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Go to my profile" }));
    expect(onClose).toHaveBeenCalledWith("done", 7, "Pip");
  });
});

describe("CompanionWelcome", () => {
  it("walks the egg: arrival, a name, a character, and saves each on the member's own rows", async () => {
    render(<CompanionWelcome firstName="Rowan" companions={army} payload={payload} startBeat={0} onTab={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("heading", { name: "Welcome, Rowan." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Speak aloud" }));
    expect(saved(1, "open")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Juniper" }));
    expect(calls.some((c) => c.path === "/api/me/companions/c1" && c.body?.name === "Juniper")).toBe(true);
    expect(screen.getByText("Juniper? Juniper! Oh, I love it. Juniper it is. You can rename me any time.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next: who you'll be" }));

    fireEvent.click(screen.getByRole("button", { name: /Plain Talker/ }));
    expect(screen.getByText("“Two tasks due Friday. Start with the invoice.”")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Never nag" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    const persona = calls.find((c) => c.path === "/api/me/companions/c1" && c.body?.persona)?.body.persona;
    expect(persona).toMatchObject({ character: "plain", help: ["cheer", "no-nag"] });
  });

  // The picker prefers online voices (Edge Natural, Google), so the offer says where the spoken words go (15 Nov 2026).
  it("says the spoken lines may use the browser's online voice wherever speaking aloud is offered", () => {
    render(<CompanionWelcome firstName="Rowan" companions={army} payload={payload} startBeat={0} onTab={() => {}} onClose={() => {}} />);
    const line = screen.getByTestId("speak-line").textContent ?? "";
    expect(line).toContain("online voice");
    expect(line).toContain("sends the words");
    expect(line).not.toMatch(/[–—]|rather than/);
    cleanup();
    // The arrival question asked again on a resumed welcome carries it too.
    render(<CompanionWelcome firstName="Rowan" companions={army} payload={payload} startBeat={1} onTab={() => {}} onClose={() => {}} />);
    expect(screen.getAllByTestId("speak-line").length).toBeGreaterThan(0);
  });

  it("stores a lens only with the yes ticked, and says what it changes first", async () => {
    render(<CompanionWelcome firstName="Rowan" companions={army} payload={payload} startBeat={3} onTab={() => {}} onClose={() => {}} />);
    // Gene Keys is offered only when the module is on (geneKeys non-null).
    expect(screen.queryByRole("button", { name: "Gene Keys" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "In your own words" }));
    fireEvent.change(screen.getByPlaceholderText("Night owl. Short messages. Love metaphors."), { target: { value: "Short messages please" } });
    expect(screen.getByText('I\'ll remember, in your words: "Short messages please"')).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /Yes, use this/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add lens" }));
    expect(screen.getByRole("alert").textContent).toBe("Tick the box to say yes first.");
    expect(calls.some((c) => c.path.startsWith("/api/me/companion-lenses"))).toBe(false);
    fireEvent.click(screen.getByRole("checkbox", { name: /Yes, use this/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add lens" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/api/me/companion-lenses/own" && c.body.consent === true && c.body.data.text === "Short messages please")).toBe(true));
    await waitFor(() => expect(screen.getByRole("button", { name: "Next (1 added)" })).toBeTruthy());
  });

  it("meets the family: each role companion is named, and shares the persona unless told not to", () => {
    render(<CompanionWelcome firstName="Rowan" companions={army} payload={payload} startBeat={4} onTab={() => {}} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Name for the Treasurer companion"), { target: { value: "Tally" } });
    fireEvent.click(screen.getByRole("button", { name: "Start the tour" }));
    const body = calls.find((c) => c.path === "/api/me/companions/r1")?.body;
    expect(body).toMatchObject({ name: "Tally", persona: { character: "sidekick" } });
  });

  it("Skip for now keeps the beat and closes", () => {
    const onClose = vi.fn();
    render(<CompanionWelcome firstName="Rowan" companions={army} payload={payload} startBeat={2} onTab={() => {}} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(saved(2, "skipped")).toBe(true);
    expect(onClose).toHaveBeenCalledWith("skipped", 2, "Pip");
  });

  /** It showed them an XP ring that measures nothing, and called the Powers "Progression" (VD-1). */
  it("the tour says of the portrait and of the powers what is there today", async () => {
    for (const [tag, id] of [["h1", "hero-name"], ["h2", "powers-h"]]) {
      const sec = document.createElement("section");
      sec.appendChild(Object.assign(document.createElement(tag), { id }));
      document.body.appendChild(sec);
    }
    Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return document.body; } });
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    render(<CompanionWelcome firstName="Rowan" companions={army} payload={payload} startBeat={5} onTab={() => {}} onClose={() => {}} />);
    expect(await screen.findByText("This is you, Rowan. Your portrait, your badges, and a card others can read.", {}, { timeout: 3000 })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    expect(await screen.findByText("Powers shows what the village has trusted you with, and what opens next.", {}, { timeout: 3000 })).toBeTruthy();
  });

  it("the tour opens each section's tab, lights what is there and drops what is not", async () => {
    const tabs: string[] = [];
    // Only the companions section is on this page.
    const sec = document.createElement("section");
    sec.id = "companions";
    document.body.appendChild(sec);
    Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return this.id === "companions" ? document.body : null; } });
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    render(<CompanionWelcome firstName="Rowan" companions={army} payload={payload} startBeat={5} onTab={(t) => tabs.push(t)} onClose={() => {}} />);
    await waitFor(() => expect(screen.getByText(/Here's where Pip, Ledger live/)).toBeTruthy(), { timeout: 3000 });
    expect(tabs).toContain("log");
    expect(screen.getByRole("img", { name: "Section 1 of 1" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText(/you're paid for what you truly got done/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(saved(7, "done")).toBe(true);
    expect(screen.getByRole("heading", { name: "Pip is yours." })).toBeTruthy();
  });
});
