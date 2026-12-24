// @vitest-environment jsdom
/**
 * The Work With Us page: its page fields (Admin, Pages, Work With Us), and
 * what an empty list of reciprocity options means.
 *
 * A founder who deleted every option in Make it yours, Work With Us saved an
 * empty list, and the page read the list's LENGTH, found zero and drew the
 * four compiled options straight back: the exact words just removed. Worse,
 * the form then demanded one of them be chosen. An empty list is an answer:
 * none, and nothing to choose.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/gameApi", () => ({
  authToken: () => null,
  fetchConfigCached: () => Promise.resolve({ project: { name: "Willowbrook" } }),
  useGameConfig: () => ({ project: { name: "Willowbrook" }, currency: { name: "Thanks" } }),
}));
// Who is looking: null is a signed-out visitor. Reset before every test.
const viewer = vi.hoisted(() => ({ user: null as null | { name: string; email: string; role?: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: viewer.user }), useOptionalAuth: () => ({ user: viewer.user }) }));
// The guide's props, so a test can see what the page asked of it.
const chat = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock("@/components/GuideChat", () => ({
  default: (p: Record<string, unknown>) => {
    chat.props = p;
    return null;
  },
}));
vi.mock("@/components/comms/PathConsentBox", () => ({ default: () => null, FORM_CONSENT_FIELD: "commsConsent" }));
const sent = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock("@/lib/proposals", () => ({
  submitProposal: async (...args: unknown[]) => {
    sent.calls.push(args);
    return true;
  },
}));
// What GET /api/content/page-work-with-us answers (null = never saved).
const saved = vi.hoisted(() => ({ page: null as unknown }));
vi.mock("@/hooks/useVillageContent", () => ({
  readVillageSection: () => Promise.resolve(saved.page),
}));

import WorkWithUs from "./WorkWithUs";
import { WORK_WITH_US_PAGE } from "@shared/pageContent/workWithUs";
import { markerDocument } from "@shared/pageContent/resolve";

let config: { ok: boolean; body: Record<string, unknown> };
let assistantOn = false;

beforeEach(() => {
  window.history.replaceState(null, "", "/work-with-us");
  chat.props = null;
  viewer.user = null;
  assistantOn = false;
  saved.page = null;
  sent.calls = [];
  localStorage.clear();
  config = {
    ok: true,
    body: {
      intro: "Bring what you have.",
      assistantName: "Guide",
      assistantGreeting: "",
      reciprocityOptions: [{ value: "Barter", title: "Barter", desc: "Goods for goods." }],
    },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("/api/work-with-us-config")) {
        return { ok: config.ok, status: config.ok ? 200 : 500, json: async () => config.body };
      }
      if (String(url).includes("/api/assistant/status")) return { ok: true, status: 200, json: async () => ({ available: assistantOn }) };
      return { ok: false, status: 404, json: async () => ({}) };
    }) as unknown as typeof fetch,
  );
});
afterEach(() => vi.unstubAllGlobals());

const FALLBACK_TITLES = ["Financial: Cash", "Tokens", "Joint Venture", "Memorandum of Understanding"];

/** Every required box, so a send gets as far as the reciprocity rule. */
const fillRequired = () => {
  const type = (id: string, value: string) => fireEvent.change(document.getElementById(id) as HTMLElement, { target: { value } });
  type("work-name", "Ana");
  type("work-email", "ana@example.test");
  for (const key of ["work", "serves", "materialsCost", "timeToImplement", "needsFromUs", "maintenance"]) type(`work-${key}`, "Something real.");
  answerPlace();
};
/** The three questions on every proposal (the lead, 30 Nov 2026), answered: nearby, 5 years, yes. */
const answerPlace = () => {
  fireEvent.click(document.querySelector('[data-place-question="location"] input[value="nearby"]') as HTMLElement);
  fireEvent.change(document.querySelector('[data-place-question="experienceYears"] input[type=range]') as HTMLElement, { target: { value: "5" } });
  fireEvent.click(document.querySelector('[data-place-question="wouldLive"] input[value="yes"]') as HTMLElement);
};
const send = () => fireEvent.click(screen.getByRole("button", { name: /Make proposal/ }));

describe("every field in the Work With Us spec reaches the page", () => {
  it("renders a distinct marker typed into each field a visitor sees", async () => {
    const doc = markerDocument(WORK_WITH_US_PAGE) as Record<string, Record<string, string>>;
    saved.page = doc;
    render(<WorkWithUs />);

    // The lede shares its paragraph with "Select any that fit.", so match within it.
    expect(await screen.findByText(doc.reciprocity.lede, { exact: false })).toBeTruthy();
    fillRequired();
    fireEvent.click(await screen.findByRole("button", { name: /Barter/ }));
    send();

    expect(await screen.findByRole("heading", { level: 1, name: doc.thanks.heading })).toBeTruthy();
    expect(screen.getByText(doc.thanks.body)).toBeTruthy();
    // The `email` section is the acknowledgement email, which no page draws:
    // server/lib/workWithUsAck.test.ts follows those two markers into it.
  });

  it("says today's words until the village writes its own", async () => {
    render(<WorkWithUs />);
    expect(
      await screen.findByText(/^Willowbrook is built on reciprocity, and there's more than one way to be valued here\./),
    ).toBeTruthy();
    expect(screen.getByText(/Select any that fit\./)).toBeTruthy();
    fillRequired();
    // Each form of reciprocity is a toggle a screen reader hears as pressed or not (applicant journey QA, 30 Nov 2026).
    const barter = screen.getByRole("button", { name: /Barter/ });
    expect(barter.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(barter);
    expect(barter.getAttribute("aria-pressed")).toBe("true");
    send();
    expect(await screen.findByRole("heading", { level: 1, name: "Your proposal is with us" })).toBeTruthy();
    // When they hear back, said once it is sent (the lead, 24 Nov 2026).
    expect(document.querySelector("[data-route-promise]")?.textContent).toBe("You'll hear from us within one moon cycle.");
    const thanks = WORK_WITH_US_PAGE.sections.find((s) => s.id === "thanks")!.fields.find((f) => f.key === "body")!.default;
    expect(screen.getByText(thanks.replace("{village}", "Willowbrook"))).toBeTruthy();
    // A reply time is a promise only a village can make, so the starter makes none.
    expect(thanks).not.toMatch(/month|week|day|hour/i);
  });
});

describe("a village that deleted every reciprocity option", () => {
  beforeEach(() => {
    config.body.reciprocityOptions = [];
  });

  it("shows none, never the compiled four", async () => {
    render(<WorkWithUs />);
    await screen.findByText(/is built on reciprocity/);
    await waitFor(() => expect(screen.queryByText(/Select any that fit/)).toBeNull());
    for (const title of FALLBACK_TITLES) expect(screen.queryByText(title), title).toBeNull();
  });

  it("lets a person send without choosing one, since there is nothing to choose", async () => {
    render(<WorkWithUs />);
    await screen.findByText(/is built on reciprocity/);
    fillRequired();
    send();
    await screen.findByRole("heading", { level: 1, name: "Your proposal is with us" });
    expect(sent.calls).toHaveLength(1);
  });
});

describe("a village whose options could not be read", () => {
  it("falls back to the compiled four, so the form still offers something", async () => {
    config.ok = false;
    render(<WorkWithUs />);
    for (const title of FALLBACK_TITLES) expect(await screen.findByText(title)).toBeTruthy();
  });
});

describe("a village that lists options", () => {
  it("still asks for one before sending", async () => {
    render(<WorkWithUs />);
    await screen.findByRole("button", { name: /Barter/ });
    fillRequired();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose at least one form of reciprocity that fits.");
    expect(sent.calls).toHaveLength(0);
  });
});

/*
 * THE VILLAGE'S OWN GUIDE, or a neutral label. "Maia" is one village's guide,
 * and this page used to fall back to it for every village that had not named
 * its own (Rye, 2026-10-22). An unnamed guide is never hidden: "the village
 * guide" to visitors and members, "your village guide" to a founder or admin,
 * and only a founder is asked to name it.
 */
describe("the guide's name on Work With Us", () => {
  const talkButton = () => screen.findByRole("button", { name: /Talk it through with/ });
  const prompt = () => screen.queryByRole("link", { name: /Name your guide/ });

  beforeEach(() => {
    assistantOn = true;
    config.body.assistantName = "";
  });

  it("calls an unnamed guide 'the village guide' on the public page, and asks a visitor nothing", async () => {
    render(<WorkWithUs />);
    expect((await talkButton()).textContent?.trim()).toBe("Talk it through with the village guide");
    expect(document.body.textContent).not.toContain("Maia");
    expect(prompt()).toBeNull();
  });

  it("says the same to a signed-in member", async () => {
    viewer.user = { name: "Ana", email: "ana@example.test", role: "member" };
    render(<WorkWithUs />);
    expect((await talkButton()).textContent?.trim()).toBe("Talk it through with the village guide");
    expect(prompt()).toBeNull();
  });

  it("says 'your village guide' to an admin, without the founder's prompt", async () => {
    viewer.user = { name: "Ana", email: "ana@example.test", role: "admin" };
    render(<WorkWithUs />);
    expect((await talkButton()).textContent?.trim()).toBe("Talk it through with your village guide");
    expect(prompt()).toBeNull();
  });

  it("asks a founder to name the guide, and links to the field that does it", async () => {
    viewer.user = { name: "Ana", email: "ana@example.test", role: "founder" };
    render(<WorkWithUs />);
    expect((await talkButton()).textContent?.trim()).toBe("Talk it through with your village guide");
    expect(await screen.findByText("Your village guide has no name yet")).toBeTruthy();
    expect(prompt()).toHaveAttribute("href", "/admin?tab=work-with-us");
  });

  it("uses the village's own name once it has one, and stops asking", async () => {
    config.body.assistantName = "Juniper";
    viewer.user = { name: "Ana", email: "ana@example.test", role: "founder" };
    render(<WorkWithUs />);
    expect((await talkButton()).textContent?.trim()).toBe("Talk it through with Juniper");
    expect(prompt()).toBeNull();
  });

  it("does not ask while the guide is not on the page at all", async () => {
    assistantOn = false;
    viewer.user = { name: "Ana", email: "ana@example.test", role: "founder" };
    render(<WorkWithUs />);
    await screen.findByText(/is built on reciprocity/);
    expect(screen.queryByText(/Talk it through with/)).toBeNull();
    expect(prompt()).toBeNull();
  });
});

/*
 * START A VENTURE LANDS ON A VENTURE (the lead, 24 Nov 2026). Every Start a venture link goes to
 * /work-with-us?kind=venture: the heading says Start a venture, one line says what a venture is in the village's own
 * name, the venture's three questions come first and fill the keys the proposal already has, and what is sent keeps
 * its type and says `kind: "venture"`. Without the query the page is what it was.
 */
describe("set up for a venture", () => {
  const labels = () => Array.from(document.querySelectorAll("form textarea[id^='work-']")).map((el) => document.querySelector(`label[for='${el.id}']`)?.textContent?.replace(/\s*\*\s*$/, "").trim());
  const type = (id: string, value: string) => fireEvent.change(document.getElementById(id) as HTMLElement, { target: { value } });

  it("says Start a venture at the top, with one line on what a venture is in the village's name", async () => {
    window.history.replaceState(null, "", "/work-with-us?kind=venture");
    render(<WorkWithUs />);
    expect(await screen.findByRole("heading", { level: 1, name: "Start a venture" })).toBeTruthy();
    await waitFor(() => expect(document.querySelector("[data-venture-line]")?.textContent).toBe("A venture is your own business on the land. You run it and keep its upside; Willowbrook shares in it through a lease or profit share."));
    // The general intro is not said beside it.
    await screen.findByText(/is built on reciprocity/);
    expect(screen.queryByText("Bring what you have.")).toBeNull();
  });

  it("asks the venture's three questions first, then the rest in their usual order", async () => {
    window.history.replaceState(null, "", "/work-with-us?kind=venture");
    render(<WorkWithUs />);
    await screen.findByRole("heading", { level: 2, name: "Your venture" });
    expect(labels()).toEqual([
      "What the business is",
      "What it needs from the land and the village",
      "How it gives back",
      "Cost of materials",
      "Time to implement",
      "Maintenance & longevity",
      "Tell us more about the exchange you're proposing",
    ]);
    // Each question fills the key the proposal already has, so the inbox reads a venture as it reads any offer.
    expect(["work-work", "work-needsFromUs", "work-serves"].map((id) => document.querySelector(`label[for='${id}']`)?.textContent)).toEqual([
      "What the business is *",
      "What it needs from the land and the village *",
      "How it gives back *",
    ]);
  });

  it("sends the proposal as work-with-us with kind: venture beside the answers", async () => {
    window.history.replaceState(null, "", "/work-with-us?kind=venture");
    render(<WorkWithUs />);
    await screen.findByRole("button", { name: /Barter/ });
    type("work-name", "Ana");
    type("work-email", "ana@example.test");
    type("work-work", "A bakery with a wood oven.");
    type("work-needsFromUs", "A small plot near the road, water and power.");
    type("work-serves", "Bread for the village and a share of the takings.");
    for (const key of ["materialsCost", "timeToImplement", "maintenance"]) type(`work-${key}`, "Something real.");
    fireEvent.click(screen.getByRole("button", { name: /Barter/ }));
    answerPlace();
    send();
    await screen.findByRole("heading", { level: 1, name: "Your proposal is with us" });
    expect(sent.calls).toHaveLength(1);
    const [formType, data] = sent.calls[0] as [string, Record<string, unknown>];
    expect(formType).toBe("work-with-us");
    expect(data).toMatchObject({ kind: "venture", work: "A bakery with a wood oven.", needsFromUs: "A small plot near the road, water and power.", serves: "Bread for the village and a share of the takings." });
  });

  it("opens the guide on the venture", async () => {
    assistantOn = true;
    window.history.replaceState(null, "", "/work-with-us?kind=venture");
    render(<WorkWithUs />);
    await waitFor(() => expect(chat.props).not.toBeNull());
    expect(chat.props).toMatchObject({ kind: "work-with-us", venture: true });
  });

  it("CONTROL: without the query the page is the one it always was, and sends no kind", async () => {
    assistantOn = true;
    render(<WorkWithUs />);
    expect(await screen.findByRole("heading", { level: 1, name: "Build and grow alongside Willowbrook" })).toBeTruthy();
    expect(await screen.findByText("Bring what you have.")).toBeTruthy();
    expect(document.querySelector("[data-venture-line], [data-venture-heading]")).toBeNull();
    await waitFor(() => expect(chat.props).not.toBeNull());
    expect(chat.props?.venture).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Fill the form yourself/ }));
    expect(await screen.findByRole("heading", { level: 2, name: "Your proposal" })).toBeTruthy();
    expect(labels().slice(0, 3)).toEqual(["The work", "How it serves the community", "Cost of materials"]);
    fillRequired();
    fireEvent.click(screen.getByRole("button", { name: /Barter/ }));
    send();
    await screen.findByRole("heading", { level: 1, name: "Your proposal is with us" });
    const [, data] = sent.calls[0] as [string, Record<string, unknown>];
    expect(data).not.toHaveProperty("kind");
  });

  it("CONTROL: another kind in the query is not a venture", async () => {
    window.history.replaceState(null, "", "/work-with-us?kind=quest");
    render(<WorkWithUs />);
    expect(await screen.findByRole("heading", { level: 1, name: "Build and grow alongside Willowbrook" })).toBeTruthy();
  });
});

describe("the three questions on every proposal (the lead, 30 Nov 2026)", () => {
  it("holds Send until each is answered, then sends them in the reviewers' shape with the city and country", async () => {
    render(<WorkWithUs />);
    await screen.findByText(/Select any that fit\./);
    const type = (id: string, value: string) => fireEvent.change(document.getElementById(id) as HTMLElement, { target: { value } });
    type("work-name", "Test Applicant");
    type("work-email", "test-applicant@example.com");
    for (const key of ["work", "serves", "materialsCost", "timeToImplement", "needsFromUs", "maintenance"]) type(`work-${key}`, "Something real.");
    fireEvent.click(screen.getByRole("button", { name: /Barter/ }));
    send();
    expect(await screen.findByText(/^Choose where you live/)).toBeTruthy();
    expect(sent.calls).toHaveLength(0);
    answerPlace();
    type("work-place", "Uvita, Costa Rica");
    send();
    await waitFor(() => expect(sent.calls).toHaveLength(1));
    const data = (sent.calls[0] as unknown[])[1];
    expect(data).toMatchObject({ location: { choice: "nearby", place: "Uvita, Costa Rica" }, experienceYears: 5, wouldLive: "yes" });
    expect(data).not.toHaveProperty("place");
  });
});

describe("the one intake for business with the village (Rye, 30 Nov 2026)", () => {
  afterEach(() => window.history.replaceState(null, "", "/work-with-us"));

  it("asks what is being proposed, with the three kinds and the page's own kind marked", async () => {
    window.history.replaceState(null, "", "/work-with-us");
    render(<WorkWithUs />);
    const kinds = await waitFor(() => {
      const found = Array.from(document.querySelectorAll("[data-kind-chooser] a[data-kind]"));
      expect(found).toHaveLength(3);
      return found;
    });
    expect(kinds.map((a) => [a.getAttribute("data-kind"), a.getAttribute("href")])).toEqual([
      ["venture", "/work-with-us?kind=venture"],
      ["partner", "/work-with-us?kind=partner"],
      ["offer", "/work-with-us"],
    ]);
    expect(kinds.filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.getAttribute("data-kind"))).toEqual(["offer"]);
  });

  it("says what happens next before sending, and promises no reply time", async () => {
    render(<WorkWithUs />);
    const next = await waitFor(() => {
      const el = document.querySelector("[data-next-steps]");
      expect(el).toBeTruthy();
      return el as HTMLElement;
    });
    expect(next.textContent).toContain("A person in the village reads it.");
    expect(next.textContent).toContain("No software ranks or scores it.");
    expect(document.body.textContent).not.toMatch(/moon cycle/);
    expect(document.body.textContent).not.toMatch(/within \d+ days/);
  });

  it("?kind=partner draws the partner questions here, and the form sends as a partner", async () => {
    window.history.replaceState(null, "", "/work-with-us?kind=partner");
    render(<WorkWithUs />);
    expect(await screen.findByRole("heading", { level: 1, name: "Become a partner" })).toBeTruthy();
    expect(document.querySelector("[data-partner-form]")).toBeTruthy();
    expect(screen.getByLabelText("Your project or business")).toBeTruthy();
    // The partner kind has no guide conversation and no switch to one.
    expect(screen.queryByText("Fill the form yourself")).toBeNull();
    expect(document.querySelector('[data-kind="partner"]')?.getAttribute("aria-current")).toBe("page");
  });

  it("tells a signed-in reader their details are filled in, and a signed-out one that no account is needed", async () => {
    viewer.user = { name: "Ana", email: "ana@example.org" };
    const { unmount } = render(<WorkWithUs />);
    expect((await screen.findByText("You are signed in, so your name and email are filled in for you.")).textContent).toBeTruthy();
    unmount();
    viewer.user = null;
    render(<WorkWithUs />);
    expect(await screen.findAllByText("No account needed.")).toBeTruthy();
  });

  it("says make proposal on the send button, with the contractor tooltip (Rye, 30 Nov 2026)", async () => {
    render(<WorkWithUs />);
    const button = await screen.findByRole("button", { name: /Make proposal/ });
    expect(button.getAttribute("title")).toBe("As a contractor you're making a proposal for the work you want to bring.");
    expect(screen.queryByRole("button", { name: /Send proposal/ })).toBeNull();
  });
});

/*
 * WHOSE OFFER COMES BACK. Several people use one browser: each is offered their own offer and nobody else's by name. One
 * written signed out bears no name, so whoever comes next is offered it with the way out beside it.
 */
describe("whose offer comes back", () => {
  const DRAFT = "amora-work-with-us-draft"; // brand-ok: the form's real key
  const ANA = { name: "Ana", email: "ana@example.test" };
  const BEN = { name: "Ben", email: "ben@example.test" };
  const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value;
  const type = (id: string, v: string) => fireEvent.change(document.getElementById(id) as HTMLElement, { target: { value: v } });
  /** The page, for this reader. */
  const openAs = async (user: typeof viewer.user) => {
    cleanup();
    viewer.user = user;
    render(<WorkWithUs />);
    await screen.findByRole("heading", { level: 2, name: "Your proposal" });
  };
  const wayOut = () => screen.queryByRole("button", { name: "Not yours? Clear them." });

  it("one written signed in is offered to that person alone, and is there when they come back", async () => {
    await openAs(ANA);
    type("work-work", "A bakery with a wood oven.");
    type("work-phone", "+506 0000 0000");
    await openAs(BEN);
    expect([value("work-name"), value("work-email"), value("work-work"), value("work-phone")]).toEqual(["Ben", "ben@example.test", "", ""]);
    expect(wayOut()).toBeNull();
    await openAs(null);
    expect([value("work-name"), value("work-email"), value("work-work"), value("work-phone")]).toEqual(["", "", "", ""]);
    await openAs(ANA);
    expect([value("work-name"), value("work-work"), value("work-phone")]).toEqual(["Ana", "A bakery with a wood oven.", "+506 0000 0000"]);
  });

  it("one written signed out comes back with the way out, which asks once more and then leaves a blank form and nothing kept", async () => {
    await openAs(null);
    type("work-name", "Rowan");
    type("work-work", "Beekeeping.");
    await openAs(null);
    expect(value("work-work")).toBe("Beekeeping.");
    expect(screen.getByText(/We kept your words from last time\./)).toBeTruthy();
    fireEvent.click(wayOut() as HTMLElement);
    // "No" takes the cursor, so a second tap in the same place keeps them.
    await waitFor(() => expect(document.activeElement?.textContent).toBe("No, keep them"));
    fireEvent.click(screen.getByRole("button", { name: "No, keep them" }));
    expect(value("work-work")).toBe("Beekeeping.");
    fireEvent.click(wayOut() as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Yes, clear them" }));
    expect([value("work-name"), value("work-work")]).toEqual(["", ""]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith(DRAFT))).toEqual([]);
    expect(wayOut()).toBeNull();
    await waitFor(() => expect(document.activeElement?.id).toBe("work-name"));
  });

  it("one written before signing in comes back to the person whose address is on it, and to nobody else signed in", async () => {
    await openAs(null);
    type("work-email", "Ana@Example.test ");
    type("work-work", "Beekeeping.");
    await openAs(BEN);
    expect([value("work-name"), value("work-work")]).toEqual(["Ben", ""]);
    await openAs(ANA);
    expect(value("work-work")).toBe("Beekeeping.");
    expect(wayOut()).toBeTruthy();
  });

  it("one kept before offers bore a name comes back whole", async () => {
    localStorage.setItem(DRAFT, JSON.stringify({ name: "Rowan", email: "rowan@example.test", work: "A nursery.", reciprocity: ["Barter"], experienceYears: 0, place: "Nicoya" }));
    await openAs(null);
    expect([value("work-name"), value("work-work"), value("work-place")]).toEqual(["Rowan", "A nursery.", "Nicoya"]);
    expect((await screen.findByRole("button", { name: /Barter/ })).getAttribute("aria-pressed")).toBe("true");
  });

  it("opens on the form that holds them, even where the guide could talk it through", async () => {
    localStorage.setItem(DRAFT, JSON.stringify({ work: "A nursery." }));
    assistantOn = true;
    await openAs(null);
    await screen.findByRole("button", { name: /Talk it through with/ });
    expect(value("work-work")).toBe("A nursery.");
    expect(chat.props).toBeNull();
  });

  it("only reading them writes nothing, and sending them leaves nothing kept", async () => {
    await openAs(null);
    type("work-email", "ana@example.test");
    type("work-work", "Beekeeping.");
    const before = localStorage.getItem(DRAFT);
    await openAs(ANA);
    expect(Object.keys(localStorage).filter((k) => k.startsWith(DRAFT))).toEqual([DRAFT]);
    expect(localStorage.getItem(DRAFT)).toBe(before);
    fillRequired();
    fireEvent.click(await screen.findByRole("button", { name: /Barter/ }));
    send();
    await screen.findByRole("heading", { level: 1, name: "Your proposal is with us" });
    await waitFor(() => expect(Object.keys(localStorage).filter((k) => k.startsWith(DRAFT))).toEqual([]));
  });

  it("says the answers save only in a browser that takes them", async () => {
    await openAs(null);
    const said = () => document.querySelector("[data-offer-kept]")?.textContent;
    expect(said()).toMatch(/^Your answers save as you go/);
    const refuse = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    try {
      type("work-work", "Beekeeping.");
      await waitFor(() => expect(said()).toBe("Only on this open page. It goes when you close it."));
      await openAs(null);
      expect(said()).toBe("Only on this open page. It goes when you close it.");
    } finally {
      refuse.mockRestore();
    }
  });
});
