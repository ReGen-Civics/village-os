// @vitest-environment jsdom
/**
 * THE SWITCHES, SAID FIRST (design STAGE.md 2.5, step 3 of 5.3). Every switch that shows something public asks once,
 * listing exactly what will appear, and sends nothing until the yes; hiding runs at once with its line said first; a
 * page's own switch while the story pages are off asks nothing, because nothing becomes public. Every press goes
 * through the one route that has always changed them, as the person.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

let config: Record<string, unknown> | null = null;
vi.mock("@/lib/gameApi", async (original) => ({
  ...(await original<typeof import("@/lib/gameApi")>()),
  useGameConfig: () => config,
  useConfigFailed: () => false,
  refreshGameConfig: async () => null,
  useCatalyst: () => ({ aName: "Ada" }),
}));

import { View } from "./panel";

type Call = { url: string; method: string; body: unknown };
let calls: Call[] = [];
let answer: { status: number; body: unknown } = { status: 200, body: {} };

beforeEach(() => {
  localStorage.clear();
  calls = [];
  answer = { status: 200, body: {} };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method !== "GET") {
        calls.push({ url: String(url), method, body: JSON.parse(String(init?.body ?? "null")) });
        return new Response(JSON.stringify(answer.body), { status: answer.status });
      }
      return new Response(JSON.stringify({ categories: [{ variables: [{ key: "investors.gate", value: true }] }] }), { status: 200 });
    }),
  );
});
afterEach(cleanup);

const draw = () => render(<View view="face" params={{}} token="tok" onOpenTab={vi.fn()} onOpenView={vi.fn()} />);
const writes = () => calls.filter((c) => c.url.endsWith("/api/admin/brochure-pages"));

describe("showing the story pages", () => {
  beforeEach(() => {
    config = { brochurePages: false, brochureHidden: ["/housing"], brochureOpen: [] };
  });

  it("asks first, listing exactly what anyone can then open, and sends nothing until the yes", async () => {
    answer = { status: 200, body: { enabled: true, hidden: ["/housing"] } };
    draw();
    fireEvent.click(screen.getAllByRole("button", { name: "Show the story pages" })[0]);
    const ask = screen.getByRole("dialog", { name: "Show the story pages to everyone?" });
    const items = within(ask.querySelector("[data-stage-ask-list]") as HTMLElement).getAllByRole("listitem").map((li) => li.textContent);
    expect(items[0]).toMatch(/Your home page, in place of the welcome page/);
    expect(items).toContain("Investor journey");
    expect(items).toContain("Team");
    expect(items).not.toContain("Housing");
    expect(items.some((t) => /Village board's own address/.test(t ?? ""))).toBe(true);
    // Home, fifteen pages (sixteen less Housing) and the board's address.
    expect(items).toHaveLength(17);
    expect(ask.textContent).toMatch(/1 page stays hidden by its own switch: Housing\./);
    // The kit's full consequence panel: what this does, and who is told.
    expect(ask.querySelector("[data-kit-act='lets-in'] [data-kit-tells]")).toBeTruthy();
    expect(ask.textContent).toMatch(/Who is told/);
    expect(ask.textContent).toMatch(/Nobody is sent a message\./);
    // The investor gate's line, once its dial has been read.
    await waitFor(() => expect(screen.getByRole("dialog").textContent).toMatch(/only its welcome and form until you let someone in/));
    expect(writes()).toHaveLength(0);
    fireEvent.click(within(ask).getByRole("button", { name: "Yes, show them to everyone" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: "PUT", body: { enabled: true } });
    await waitFor(() => expect(screen.getByText("Thanks. Your story pages are showing. Visitors now open your home page and 15 more.")).toBeTruthy());
  });

  it("Not yet sends nothing", () => {
    draw();
    fireEvent.click(screen.getAllByRole("button", { name: "Show the story pages" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Not yet" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes()).toHaveLength(0);
  });

  it("control: with the story pages on, the list of pages stays open", async () => {
    config = { brochurePages: true, brochureHidden: [], brochureOpen: [] };
    const { container } = draw();
    expect((container.querySelector("[data-stage-pages-fold]") as HTMLDetailsElement).open).toBe(true);
  });

  it("a page's own switch while the story pages are off asks nothing, and says nothing changes for visitors", async () => {
    answer = { status: 200, body: { enabled: false, hidden: [] } };
    const { container } = draw();
    const row = container.querySelector('[data-stage-page="/housing"]') as HTMLElement;
    expect(row.getAttribute("data-stage-page-state")).toBe("hidden");
    const team = container.querySelector('[data-stage-page="/team"]') as HTMLElement;
    // One line a page: its state, and an act named for what it does while the story pages are off.
    expect(team.querySelector("[data-stage-page-word]")?.textContent).toBe("Off with the rest");
    expect(within(team).getByRole("button", { name: "Leave it out when they come on" })).toBeTruthy();
    expect(within(team).queryByRole("button", { name: "Hide this page" })).toBeNull();
    // What the states mean is said once, above the list, never on every row.
    expect(container.querySelectorAll("[data-stage-list-meaning]")).toHaveLength(1);
    // With the story pages off the rows fold away (admin phone pass, 7 Dec 2026); their switches still work inside.
    expect((container.querySelector("[data-stage-pages-fold]") as HTMLDetailsElement).open).toBe(false);
    // True to what a press does (end test on built11): a page shown to visitors on its own opens at once, while the rest stay off.
    expect(container.textContent?.match(/A page you show to visitors on its own opens to them at once\./g)).toHaveLength(1);
    expect(container.textContent).not.toContain("changes nothing for visitors");
    fireEvent.click(within(row).getByRole("button", { name: "Show it when they come on" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0].body).toEqual({ pages: { "/housing": true } });
  });

  it("opening the Love Letter to visitors asks once", async () => {
    const { container } = draw();
    const row = container.querySelector('[data-stage-page="/love-letter"]') as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Show it to visitors" }));
    const ask = screen.getByRole("dialog");
    expect(ask.textContent).toMatch(/Anyone can then read the letter your members sign\./);
    expect(writes()).toHaveLength(0);
    fireEvent.click(within(ask).getByRole("button", { name: "Yes, show it" }));
    await waitFor(() => expect(writes()[0]?.body).toEqual({ open: { "/love-letter": true } }));
  });
});

describe("with the story pages showing", () => {
  beforeEach(() => {
    config = { brochurePages: true, brochureHidden: ["/housing"], brochureOpen: [] };
  });

  it("hiding them runs at once, with what it does said before the press", async () => {
    answer = { status: 200, body: { enabled: false, hidden: ["/housing"] } };
    draw();
    // The one line under the act, and "more" for the full panel: what it does and who is told.
    expect(screen.getByText(/Visitors get the welcome page, and every story page answers not found\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "more" }));
    expect(screen.getByText(/Hiding them sends visitors to the welcome page\./)).toBeTruthy();
    expect(screen.getByText(/Nobody is sent a message\. Visitors meet the change on their next visit\./)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Hide the story pages" })[0]);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(writes()[0]?.body).toEqual({ enabled: false }));
  });

  it("showing a page hidden by its own switch asks once; hiding a page runs at once", async () => {
    const { container } = draw();
    const housing = container.querySelector('[data-stage-page="/housing"]') as HTMLElement;
    fireEvent.click(within(housing).getByRole("button", { name: "Show this page" }));
    expect(screen.getByRole("dialog", { name: "Show Housing to everyone?" })).toBeTruthy();
    expect(writes()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Not yet" }));
    const team = container.querySelector('[data-stage-page="/team"]') as HTMLElement;
    expect(container.querySelector("[data-stage-list-meaning]")?.textContent).toMatch(/its address answers not found/);
    fireEvent.click(within(team).getByRole("button", { name: "Hide this page" }));
    await waitFor(() => expect(writes()[0]?.body).toEqual({ pages: { "/team": false } }));
  });

  it("a refused switch says the server's own sentence and that nothing moved", async () => {
    answer = { status: 403, body: { error: "forbidden", message: "You need the story power." } };
    draw();
    fireEvent.click(screen.getAllByRole("button", { name: "Hide the story pages" })[0]);
    await waitFor(() => expect(screen.getByText("That switch didn't save: You need the story power. It is back where it was.")).toBeTruthy());
  });
});

/** The view's lines, each true in all three states (the Love Letter shown on its own is the one page that opens while the rest stay off). */
describe("every line on How we appear is true in each state", () => {
  const story = (c: HTMLElement) => c.querySelector("[data-stage-story]")?.textContent ?? "";
  const meaning = (c: HTMLElement) => c.querySelector("[data-stage-list-meaning]")?.textContent ?? "";

  it("off, with no page shown on its own: nothing answers, and the list says visitors see none", () => {
    config = { brochurePages: false, brochureHidden: [], brochureOpen: [] };
    const { container } = draw();
    expect(story(container)).toMatch(/no story page answers/);
    expect(meaning(container)).toMatch(/visitors see none of the pages below/);
    expect(container.textContent).not.toContain("Open to them on their own");
  });

  it("off, with the Love Letter shown on its own: the lines name it and never say none answers", () => {
    config = { brochurePages: false, brochureHidden: [], brochureOpen: ["/love-letter"] };
    const { container } = draw();
    expect(story(container)).toContain("Open to them on their own: Love Letter.");
    expect(story(container)).not.toMatch(/no story page answers/);
    expect(meaning(container)).toMatch(/except the ones marked Showing to visitors/);
    expect(meaning(container)).not.toMatch(/visitors see none of the pages below while/);
    const row = container.querySelector('[data-stage-page="/love-letter"]') as HTMLElement;
    expect(row.textContent).toContain("Showing to visitors");
  });

  it("on, with the Love Letter open: hiding says the letter stays open, not that every page answers not found", () => {
    config = { brochurePages: true, brochureHidden: [], brochureOpen: ["/love-letter"] };
    const { container } = draw();
    expect(story(container)).toMatch(/Your story pages are showing/);
    expect(container.textContent).toContain("every other story page answers not found. Open to visitors on their own: Love Letter.");
    expect(container.textContent).not.toMatch(/Visitors get the welcome page, and every story page answers not found\./);
  });

  it("on, with nothing open on its own: the plain hiding line stands", () => {
    config = { brochurePages: true, brochureHidden: [], brochureOpen: [] };
    const { container } = draw();
    expect(container.textContent).toMatch(/Visitors get the welcome page, and every story page answers not found\./);
  });
});
