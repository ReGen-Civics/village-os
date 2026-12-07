// @vitest-environment jsdom
/**
 * THE STORE'S THANKS FOR FIXES (Rye, 4 Dec 2026: "token sending is in the store with a list of which accounts did what
 * changes and how many total tokens"). Every name here is invented. What it holds:
 *
 *   - the settings show their values, and a missing token says nothing can be sent;
 *   - a reader the server says may not send gets no press, and one line saying who sends;
 *   - Send all opens one slip that states the account, the count, the total and the token, and only its press sends;
 *   - after the press, what the server answered is drawn line by line;
 *   - the reader's own account has no press; the place declares the view and its address opens it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ThanksView } from "@shared/fixThanks";
// The village's own name for its recognition token: a village may rename it, and the view reads it, never writes it.
const names = vi.hoisted(() => ({ name: "Gratitude", lower: "gratitude" }));
vi.mock("@/hooks/useTokenNames", () => ({ useTokenName: () => names.name, useTokenNameLower: () => names.lower }));
import FixThanksView from "./FixThanksView";
import { PLACE, storeView } from "./place";
import { pressFigure, readSendAnswer, readThanksView } from "./fixThanks";

const item = (id: string, o: Record<string, unknown> = {}) => ({
  reportId: id, rootId: id, title: `Fix ${id}`, role: "reported", size: "medium", sizeBy: "judge", confirmedAt: "2026-12-01T10:00:00.000Z",
  confirmedHow: "reporter", amount: 5, state: "owed", sentAmount: null, sentToken: null, note: null, mintRequestId: null, ...o,
});
const VIEW = (o: Partial<ThanksView> = {}): ThanksView => ({
  settings: { small: 1, medium: 5, large: 10, token: "gratitude", gratitudeMoonCap: 200 },
  tokenName: "Gratitude",
  blocked: null,
  choices: [{ slug: "gratitude", name: "Gratitude", way: "game_builder" }, { slug: "credits", name: "Village Credits", way: "mint" }],
  accounts: [
    { userId: "u-ana", name: "Ana Torres", owed: 6, sent: {}, items: [item("r1"), item("r2", { role: "also_reported", size: "small", amount: 1 })] as never },
    { userId: "u-me", name: "Me Myself", owed: 1, sent: {}, items: [item("r3", { amount: 1, size: "small" })] as never },
  ],
  waiting: [{ rootId: "r9", title: "Fix r9", liveAt: "2026-12-02T10:00:00.000Z", people: 2 }],
  maySend: true,
  mayConfirm: true,
  whoMaySend: "Thanks are sent by a person who holds the power to mint tokens (token.mint).",
  gameBuilderLeft: 190,
  me: "u-me",
  ...o,
});

let view: ThanksView = VIEW();
let posts: Array<{ url: string; body: any }> = [];

beforeEach(() => {
  view = VIEW();
  posts = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method !== "GET") {
        const body = JSON.parse(String(init?.body ?? "null"));
        posts.push({ url, body });
        if (String(url).endsWith("/admin/fix-thanks/send")) {
          return new Response(JSON.stringify({ sent: 2, pending: 0, stillOwed: 0, summary: "2 sent.", items: [
            { reportId: "r1", userId: "u-ana", outcome: "sent", amount: 5, token: "gratitude", said: "5 Gratitude given by Game Builder." },
            { reportId: "r2", userId: "u-ana", outcome: "sent", amount: 1, token: "gratitude", said: "1 Gratitude given by Game Builder." },
          ] }), { status: 200 });
        }
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(JSON.stringify(view), { status: 200 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the list", () => {
  it("shows the settings with their values, one card per account, and the fixes waiting to be confirmed", async () => {
    const { container } = render(<FixThanksView token="tok" />);
    await waitFor(() => expect(container.querySelector('[data-store-view="fix-thanks"]')).not.toBeNull());
    const small = container.querySelector('[data-store-thanks-dial="feedback.thanks_small"] input') as HTMLInputElement;
    expect(small.value).toBe("1");
    expect((container.querySelector('[data-store-thanks-dial="feedback.thanks_gratitude_moon_cap"]')!.textContent)).toContain("The gratitude each person received decides their share of the moon's pool.");
    expect(container.querySelector('[data-store-thanks-dial="feedback.thanks_token"]')!.textContent).toContain("Given by Game Builder. The village mints it, up to its limit each moon.");
    expect(Array.from(container.querySelectorAll("[data-store-thanks-account]")).map((e) => e.getAttribute("data-store-thanks-account"))).toEqual(["u-ana", "u-me"]);
    expect(screen.getByText("Send all (6 Gratitude)")).toBeTruthy();
    expect(screen.getByText("Confirm it works")).toBeTruthy();
  });

  it("with no token chosen, says nothing can be sent until one is", async () => {
    view = VIEW({ settings: { small: 1, medium: 5, large: 10, token: "", gratitudeMoonCap: 200 }, tokenName: null, blocked: "No token is chosen for thanks yet. Choose which token thanks are paid in, in the Store's settings, then send again." });
    render(<FixThanksView token="tok" />);
    expect(await screen.findByText("Nothing can be sent until you choose how thanks are paid.")).toBeTruthy();
    expect(screen.queryByText(/Send all/)).toBeNull();
  });

  it("a reader who may not send reads the list with one line saying who sends, and no press", async () => {
    view = VIEW({ maySend: false, mayConfirm: false });
    const { container } = render(<FixThanksView token="tok" />);
    expect(await screen.findByText(view.whoMaySend)).toBeTruthy();
    expect(container.querySelector("[data-store-thanks-send-all]")).toBeNull();
    expect(screen.queryByText("Send")).toBeNull();
    expect(screen.queryByText("Confirm it works")).toBeNull();
  });

  it("the reader's own account has no press, and says another holder sends it", async () => {
    const { container } = render(<FixThanksView token="tok" />);
    await waitFor(() => expect(container.querySelector('[data-store-thanks-account="u-me"]')).not.toBeNull());
    const mine = container.querySelector('[data-store-thanks-account="u-me"]')!;
    expect(mine.querySelector("[data-store-thanks-send-all]")).toBeNull();
    expect(mine.textContent).toContain("These are your own reports.");
  });
});

describe("a fix's line: who reported it, its size, and how it was confirmed", () => {
  // Tested on a live village (4 Dec 2026): "Reported it · small, nobody sized it, so it counts as small · ...".
  it("says each way a size was set in one short phrase, and never repeats a word", async () => {
    view = VIEW({
      accounts: [
        {
          userId: "u-ana", name: "Ana Torres", owed: 4, sent: {},
          items: [
            item("p1", { size: "large", sizeBy: "person" }),
            item("b1", { size: "small", sizeBy: "builder" }),
            item("j1", { size: "medium", sizeBy: "judge" }),
            item("n1", { size: "small", sizeBy: "none", confirmedHow: "founder" }),
          ],
        },
      ] as never,
    });
    const { container } = render(<FixThanksView token="tok" />);
    await waitFor(() => expect(container.querySelector('[data-store-thanks-item="n1"]')).not.toBeNull());
    const line = (id: string) => container.querySelector(`[data-store-thanks-item="${id}"] [data-store-thanks-line]`)!.textContent ?? "";
    expect(line("p1")).toContain("Reported it · large, set by a person · ");
    expect(line("b1")).toContain(" · small, from the builder's own count · ");
    expect(line("j1")).toContain(" · medium, the judge's call · ");
    expect(line("n1")).toContain(" · nobody sized it yet, so it counts as small · Confirmed by a founder on ");
    for (const id of ["p1", "b1", "j1", "n1"]) {
      const words: string[] = line(id).toLowerCase().match(/[a-z']+/g) ?? [];
      const twice = words.filter((w, k) => words.indexOf(w) !== k && !["a", "it"].includes(w));
      expect(twice, `${id}: ${line(id)}`).toEqual([]);
    }
  });
});

describe("a village that renamed its recognition token", () => {
  afterEach(() => {
    names.name = "Gratitude";
    names.lower = "gratitude";
  });
  it("reads the village's name in the settings, the room left, the slip and the selector, and never the stock name", async () => {
    names.name = "Kudos";
    names.lower = "kudos";
    view = VIEW({ tokenName: "Kudos", choices: [{ slug: "gratitude", name: "Kudos", way: "game_builder" }, { slug: "credits", name: "Village Credits", way: "mint" }] });
    const { container } = render(<FixThanksView token="tok" />);
    await waitFor(() => expect(container.querySelector('[data-store-view="fix-thanks"]')).not.toBeNull());
    const settings = container.querySelector("[data-store-thanks-settings]")!.textContent ?? "";
    expect(settings).toContain("Most Kudos Game Builder gives in a moon");
    expect(settings).toContain("The most kudos Game Builder gives in one moon. The kudos each person received decides their share of the moon's pool.");
    expect(settings).toContain("Game Builder can still give 190 Kudos this moon.");
    fireEvent.click(await screen.findByText("Send all (6 Kudos)"));
    expect(await screen.findByText("Game Builder gives at most 200 Kudos a moon. Past it, the rest waits for next moon.")).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/Gratitude/);
  });
});

describe("the press", () => {
  it("Send all opens one slip stating the account, the count, the total and the token; only its press sends; the answer is drawn", async () => {
    render(<FixThanksView token="tok" />);
    fireEvent.click(await screen.findByText("Send all (6 Gratitude)"));
    expect(posts).toEqual([]);
    const press = await screen.findByText("Send Ana Torres 2 thanks, 6 Gratitude in all");
    fireEvent.click(press);
    await waitFor(() => expect(posts.map((p) => p.body)).toEqual([{ userId: "u-ana" }]));
    await waitFor(() => expect(screen.getAllByText("2 sent.").length).toBeGreaterThan(0));
    expect(screen.getAllByText("5 Gratitude given by Game Builder.").length).toBeGreaterThan(0);
  });

  it("Skip needs a sentence before it can be pressed", async () => {
    render(<FixThanksView token="tok" />);
    await screen.findByText("Send all (6 Gratitude)");
    fireEvent.click(screen.getAllByText("Skip")[0]);
    const go = screen.getByText("Skip it") as HTMLButtonElement;
    expect(go.disabled).toBe(true);
  });
});

describe("the reads and the place", () => {
  it("a body that is not the list is never read as nobody", () => {
    for (const bad of [null, {}, { settings: {}, accounts: "x" }]) expect(readThanksView(bad)).toBeNull();
    expect(readSendAnswer({ items: [] })).toBeNull();
    expect(pressFigure(VIEW().accounts[0], null)).toMatchObject({ count: 2, total: 6 });
    expect(pressFigure(VIEW().accounts[0], "r2")).toMatchObject({ count: 1, total: 1 });
  });
  it("the Store declares the view and its address opens it", () => {
    expect((PLACE.views ?? []).some((v) => v.key === "fix-thanks")).toBe(true);
    expect(storeView("fix-thanks")).toBe("fix-thanks");
  });
});

describe("on a phone: the work first, the settings folded after it", () => {
  it("draws the accounts before the settings, and folds the settings once a token is chosen", async () => {
    const { container } = render(<FixThanksView token="tok" />);
    await waitFor(() => expect(container.querySelector("[data-store-thanks-account]")).not.toBeNull());
    const settings = container.querySelector("[data-store-thanks-settings]") as HTMLDetailsElement;
    expect(settings.tagName).toBe("DETAILS");
    expect(settings.open).toBe(false);
    const account = container.querySelector("[data-store-thanks-account]")!;
    expect(account.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("opens the settings when nothing can be sent until a token is chosen", async () => {
    view = VIEW({ settings: { small: 1, medium: 5, large: 10, token: "", gratitudeMoonCap: 200 }, tokenName: null });
    const { container } = render(<FixThanksView token="tok" />);
    await screen.findByText("Nothing can be sent until you choose how thanks are paid.");
    expect((container.querySelector("[data-store-thanks-settings]") as HTMLDetailsElement).open).toBe(true);
  });
  it("says why nothing can be sent yet in the notice colour, never the alarm's", async () => {
    view = VIEW({ blocked: "The Game has not started. Nothing can be sent until then." });
    const { container } = render(<FixThanksView token="tok" />);
    await screen.findByText("The Game has not started. Nothing can be sent until then.");
    const line = container.querySelector("[data-store-thanks-blocked]")!;
    expect(line.className).toContain("text-notice");
    expect(line.className).not.toContain("text-destructive");
  });
});
