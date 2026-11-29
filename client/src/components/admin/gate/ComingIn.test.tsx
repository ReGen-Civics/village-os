// @vitest-environment jsdom
/** Coming in, the Gate's first page: by role and by stage, in the order they arrived, and no number about applicants. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ComingIn from "./ComingIn";

const DESK = {
  proposals: [
    { id: "p3", name: "Cy Late", confirmedAt: "2026-11-25T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "received", who: "Ops", next: "Send the applicant a first reply." } },
    { id: "p1", name: "Ana Early", confirmedAt: "2026-11-18T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }, { roleId: "r-com", name: "Community Steward" }], stage: { key: "review", who: "Community", next: "Talk with them, then write it up." } },
    { id: "p2", name: "Ben Middle", confirmedAt: "2026-11-20T12:00:00Z", roles: [{ roleId: "r-com", name: "Community Steward" }], stage: { key: "review", who: "Ops", next: "Add your scorecard." } },
    { id: "p4", name: "Tess Talk", confirmedAt: "2026-11-22T12:00:00Z", roles: [], kind: "conversation", stage: { key: "received", who: "Ops", next: "Read it and reply." } },
  ],
};
const WAITING = { openProposals: [{ id: "p2" }] };

let answers: Record<string, () => Response | Promise<Response>>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  answers = { "/api/admin/open-proposals": () => json(DESK), "/api/governance/waiting-on-me": () => json(WAITING) };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (answers[url] ? answers[url]() : json({}, 404))));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Coming in", () => {
  it("says what it is, and what is true of scores: no software scores, ranks or counts anyone, and people's scorecards are theirs", async () => {
    render(<ComingIn token="t" />);
    expect(await screen.findByRole("heading", { name: "Coming in" })).toBeTruthy();
    expect(screen.getByText(/No software scores, ranks or counts anyone here; people's scorecards are theirs./)).toBeTruthy();
  });

  it("draws one band per role and each application under its stage, oldest first", async () => {
    const { container } = render(<ComingIn token="t" />);
    await screen.findByText("Operations Steward");
    const bands = Array.from(container.querySelectorAll("[data-gate-band]")).map((b) => b.getAttribute("data-gate-band"));
    expect(bands).toEqual(["r-ops", "r-com", "none"]);
    const com = container.querySelector('[data-gate-band="r-com"]') as HTMLElement;
    const names = within(com).getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(names[0]).toContain("Ana Early");
    expect(names[1]).toContain("Ben Middle");
    // An application that names two roles stands under each of them.
    expect(within(container.querySelector('[data-gate-band="r-ops"]') as HTMLElement).getByText("Ana Early")).toBeTruthy();
    expect(within(container.querySelector('[data-gate-band="none"]') as HTMLElement).getByText("Tess Talk")).toBeTruthy();
  });

  it("puts the application that waits on this reader on the card, with the walkthrough's own sentence and a door to its path in the Gate", async () => {
    const { container } = render(<ComingIn token="t" />);
    const card = (await waitFor(() => { const c = container.querySelector("[data-kit-your-move]"); if (!c) throw new Error("no card"); return c; })) as HTMLElement;
    expect(card.textContent).toContain("Ben Middle for Community Steward");
    expect(card.textContent).toContain("Add your scorecard.");
    expect((within(card).getByRole("link", { name: /Open Ben's application/ }) as HTMLAnchorElement).getAttribute("href")).toBe("/admin?place=gate&view=application&id=op-p2");
    // Who waits on someone else says whose move it is, in the walkthrough's words.
    expect(container.textContent).toContain("Waiting on Community");
  });

  it("opens an application's path in place when a door is pressed, and leaves a modified press to the browser", async () => {
    const open = vi.fn();
    const { container } = render(<ComingIn token="t" onOpenView={open} />);
    await screen.findByText("Operations Steward");
    const ana = within(container.querySelector('[data-gate-band="r-ops"]') as HTMLElement).getByRole("link", { name: /Open Ana's application/ });
    expect(fireEvent.click(ana)).toBe(false); // the press was taken, so the browser does not follow the link
    expect(open).toHaveBeenCalledWith("application", { id: "op-p1" });
    open.mockClear();
    expect(fireEvent.click(ana, { ctrlKey: true })).toBe(true); // a new tab is the browser's
    expect(open).not.toHaveBeenCalled();
  });

  it("says whose move the oldest is when nothing waits on this reader, without a count", async () => {
    answers["/api/governance/waiting-on-me"] = () => json({ openProposals: [] });
    const { container } = render(<ComingIn token="t" />);
    await screen.findByText("Operations Steward");
    expect(container.querySelector("[data-kit-your-move]")).toBeNull();
    expect(container.querySelector("[data-gate-nothing-yours]")?.textContent).toBe("Nothing waits on you right now. The oldest application is Ana's, and it waits on Community.");
  });

  it("draws the page when what waits on this reader cannot be read, with nobody marked as theirs", async () => {
    answers["/api/governance/waiting-on-me"] = () => json({}, 500);
    const { container } = render(<ComingIn token="t" />);
    await screen.findByText("Operations Steward");
    expect(container.querySelector("[data-kit-your-move]")).toBeNull();
    expect(container.textContent).not.toContain("Your move");
  });

  it("holds no number about applicants: no count of anyone, anywhere on the page, only the days they arrived", async () => {
    const { container } = render(<ComingIn token="t" />);
    await screen.findByText("Operations Steward");
    // A day is the only digit a chip may carry, in either order a locale writes it ("Nov 20" or "20 Nov").
    const text = (container.textContent ?? "").replace(/Arrived\s+(?:\d{1,2}\s+[A-Za-z]+|[A-Za-z]+\s+\d{1,2})/g, "Arrived");
    expect(text).not.toMatch(/\d/);
    expect(container.querySelector("[aria-label]")?.getAttribute("aria-label") ?? "").not.toMatch(/\d/);
  });

  it("says the list did not load and offers to read it again, and says nobody is applying when nobody is", async () => {
    answers["/api/admin/open-proposals"] = () => json({ error: "no" }, 403);
    const failed = render(<ComingIn token="t" />);
    expect((await failed.findByRole("alert")).textContent).toContain("The list of people applying did not load. Try again.");
    failed.unmount();
    answers["/api/admin/open-proposals"] = () => json({ proposals: [] });
    render(<ComingIn token="t" />);
    expect(await screen.findByText("Nobody is applying right now.")).toBeTruthy();
  });

  it("reads with the reader's own token and writes nothing", async () => {
    render(<ComingIn token="tok-123" />);
    await screen.findByText("Operations Steward");
    const calls = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls as Array<[string, RequestInit | undefined]>;
    expect(calls.map(([u]) => u).sort()).toEqual(["/api/admin/open-proposals", "/api/governance/waiting-on-me"]);
    for (const [, init] of calls) {
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer tok-123");
      expect(init?.method ?? "GET").toBe("GET");
    }
  });
});
