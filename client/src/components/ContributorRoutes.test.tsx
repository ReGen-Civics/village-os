// @vitest-environment jsdom
/**
 * FOUR WAYS TO BUILD (the lead, 23 Nov 2026): one component, the same verbs everywhere, each card saying what you
 * bring and what you get back, and the village's one reply promise said once under the group. Join the team and Start
 * a venture land on the founding team and the open ventures of /roles: scrolled to on /roles, linked from elsewhere.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

let config: any = null;
let served = false;
/** Whether the village serves its investor page, the investor sheet (26 Nov 2026). */
let investorShown = false;
vi.mock("@/lib/gameApi", () => ({ useGameConfig: () => config }));
vi.mock("@/lib/brochure", () => ({ useStoryPageShown: () => (href: string) => (served && href === "/work-with-us") || (investorShown && href === "/investor") }));
/** Whether the reader is a member; a newcomer has no new-role door to fall back to (25 Nov 2026). */
let member = true;
vi.mock("@/lib/newcomer", () => ({ useNewcomerOrVisitor: () => !member }));

import ContributorRoutes, { FourWaysSection, StartVentureButton, useFourWaysHeading, useReplyPromise } from "./ContributorRoutes";

afterEach(() => {
  cleanup();
  config = null;
  member = true;
  served = false;
  investorShown = false;
});

function Headed() {
  return <ContributorRoutes heading={useFourWaysHeading()} />;
}

describe("the four cards", () => {
  it("draws the four in order, each with a line, what you bring and what you get back, and no reply promise", () => {
    served = true;
    render(<ContributorRoutes />);
    const cards = Array.from(document.querySelectorAll("[data-route]"));
    expect(cards.map((c) => c.getAttribute("data-route"))).toEqual(["team", "venture", "partner", "quest"]);
    for (const c of cards) {
      expect(within(c as HTMLElement).getByText("You bring")).toBeTruthy();
      expect(within(c as HTMLElement).getByText("You get back")).toBeTruthy();
      expect(c.querySelector("[data-route-promise]")).toBeNull();
    }
    // No promise before anyone has sent anything (the lead, 24 Nov 2026).
    expect(document.querySelectorAll("[data-route-promise]")).toHaveLength(0);
    // Compensation for a role; "rewarded" is for quests only.
    expect(within(cards[0] as HTMLElement).getByText("The compensation the role's terms set out, agreed together.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Join the Core Team" }).getAttribute("href")).toBe("/roles#founding-team");
    // Start a venture lands on the proposal form set up for a venture (the lead, 24 Nov 2026).
    expect(screen.getByRole("link", { name: "Start a venture" }).getAttribute("href")).toBe("/work-with-us?kind=venture");
    expect(screen.getByRole("link", { name: "Become a partner" }).getAttribute("href")).toBe("/work-with-us?kind=partner");
    expect(screen.getByRole("link", { name: "Propose a quest" }).getAttribute("href")).toBe("/propose-quest");
    expect(screen.getByText("A partnership shaped together, with no role on the team and no lease.")).toBeTruthy();
  });

  // No reply promise before submission (the lead, 24 Nov 2026: "only at submission we want to be careful about overpromising").
  it("names the village in the heading and promises no reply, in any variant", () => {
    config = { applicantReplyDays: 10, replyWindowMoons: 1, project: { name: "Riverbend" } };
    render(<Headed />);
    expect(screen.getByRole("heading", { level: 2, name: "Four ways to build Riverbend" })).toBeTruthy();
    cleanup();
    for (const el of [<ContributorRoutes key="c" />, <ContributorRoutes key="l" variant="links" />, <ContributorRoutes key="t" variant="tiles" />]) {
      render(el);
      expect(document.querySelector("[data-route-promise]")).toBeNull();
      expect(document.body.textContent).not.toMatch(/hear (from us )?within|days\./);
      cleanup();
    }
  });

  it("CONTROL: with no name yet the heading says the village", () => {
    config = { applicantReplyDays: 0, project: { name: "" } };
    render(<Headed />);
    expect(screen.getByRole("heading", { level: 2, name: "Four ways to build the village" })).toBeTruthy();
  });

  it("says the window in moon cycles once someone has sent: one by default, the village's own number when set", () => {
    const Said = () => <p data-said="">{useReplyPromise()}</p>;
    config = {};
    render(<Said />);
    expect(document.querySelector("[data-said]")?.textContent).toBe("You'll hear from us within one moon cycle.");
    cleanup();
    config = { replyWindowMoons: 2 };
    render(<Said />);
    expect(document.querySelector("[data-said]")?.textContent).toBe("You'll hear from us within 2 moon cycles.");
    cleanup();
    config = { replyWindowMoons: 0 };
    render(<Said />);
    expect(document.querySelector("[data-said]")?.textContent).toBe("You'll hear from us within one moon cycle.");
  });

  it("pitches a venture from the Open ventures button on the proposal form while the village serves it, else at the new-role door", () => {
    served = true;
    const { unmount } = render(<StartVentureButton />);
    expect(screen.getByRole("link", { name: "Start a venture" }).getAttribute("href")).toBe("/work-with-us?kind=venture");
    unmount();
    served = false;
    render(<StartVentureButton />);
    expect(screen.getByRole("link", { name: "Start a venture" }).getAttribute("href")).toBe("/role-proposals/new");
  });

  it("draws no pitch button for a newcomer while the proposal form is off: the member's door is closed to them (25 Nov 2026)", () => {
    served = false;
    member = false;
    render(<StartVentureButton />);
    expect(screen.queryByRole("link", { name: "Start a venture" })).toBeNull();
  });
});

describe("Start a venture lands on the venture form (the lead, 24 Nov 2026)", () => {
  const ventureHref = () => document.querySelector('[data-route-door="venture"]')?.getAttribute("href");

  it("sends every list and card to /work-with-us?kind=venture: the home page's cards, the thank-you pages' lists, the founding register", () => {
    served = true;
    for (const el of [
      <ContributorRoutes key="cards" />,
      <ContributorRoutes key="gift" except={["team"]} heading="Don't see your gift in a role? Consider these:" />,
      <ContributorRoutes key="links" variant="links" except={["team"]} />,
      <ContributorRoutes key="founding" variant="links" register="founding" except={["team"]} />,
    ]) {
      render(el);
      expect(ventureHref()).toBe("/work-with-us?kind=venture");
      cleanup();
    }
  });

  it("keeps the compact tile at the top of /roles scrolling to the open ventures, and a page's own href still wins", () => {
    served = true;
    render(<ContributorRoutes variant="tiles" />);
    expect(ventureHref()).toBe("/roles#open-ventures");
    cleanup();
    render(<ContributorRoutes variant="tiles" hrefs={{ venture: "/work-with-us?kind=venture" }} />);
    expect(ventureHref()).toBe("/work-with-us?kind=venture");
  });

  it("CONTROL: a village that switched the proposal page off sends a venture to the new-role door, never a page it hid", () => {
    render(<ContributorRoutes variant="links" except={["team"]} />);
    expect(ventureHref()).toBe("/role-proposals/new");
  });

  it("with the proposal page off, sends a newcomer's venture to the open ventures on /roles, never the member's door", () => {
    member = false;
    render(<ContributorRoutes variant="links" except={["team"]} />);
    expect(ventureHref()).toBe("/roles#open-ventures");
  });

  it("leaves out a route the page says this reader cannot open", () => {
    render(<ContributorRoutes variant="links" except={["team"]} hrefs={{ venture: null }} />);
    expect(document.querySelector('[data-route-door="venture"]')).toBeNull();
    expect(document.querySelector('[data-route-door="partner"]')).toBeTruthy();
  });
});

describe("the compact tiles, the application's register and the nonprofit line", () => {
  it("draws the tiles with the verb and a few words only, no promise", () => {
    render(<ContributorRoutes variant="tiles" />);
    expect(Array.from(document.querySelectorAll("[data-route-door]")).map((a) => a.textContent)).toEqual([
      "Join the Core TeamA role on the team, with its own terms.",
      "Start a ventureYour own business on the land.",
      "Become a partnerPartner with us, thrive together.",
      "Propose a questA one-off piece of work, rewarded.",
    ]);
    expect(document.querySelector("[data-route-promise], dt")).toBeNull();
  });

  it("calls the quest route a one-off piece of work in the founding register, with the same link", () => {
    render(<ContributorRoutes variant="links" register="founding" except={["team"]} />);
    const quest = document.querySelector('[data-route-door="quest"]') as HTMLElement;
    expect(quest.textContent).toMatch(/^Offer a one-off piece of work/);
    expect(quest.getAttribute("href")).toBe("/propose-quest");
    expect(document.body.textContent).not.toMatch(/\bquest/i);
  });

  it("says on the partner card that local nonprofits can partner, profits included", () => {
    render(<ContributorRoutes />);
    const notes = Array.from(document.querySelectorAll("[data-route-note]"));
    expect(notes.map((n) => n.closest("[data-route]")?.getAttribute("data-route"))).toEqual(["partner"]);
    expect(notes[0].textContent).toBe("Local nonprofits can partner with the village too, including to share in its profits.");
  });
});

describe("the other three, beside a role", () => {
  it("leaves out the one named, as a quiet list with no promise, and keeps a same-page anchor a plain link", () => {
    render(<ContributorRoutes variant="links" except={["team"]} heading="Don't see your gift in a role? Consider these:" />);
    expect(Array.from(document.querySelectorAll("[data-route-door]")).map((a) => a.getAttribute("data-route-door"))).toEqual(["venture", "partner", "quest"]);
    expect(screen.getByText("Don't see your gift in a role? Consider these:")).toBeTruthy();
    expect(document.querySelectorAll("[data-route-promise]")).toHaveLength(0);
    cleanup();
    render(<ContributorRoutes hrefs={{ team: "/roles/select" }} />);
    expect(screen.getByRole("link", { name: "Join the Core Team" }).getAttribute("href")).toBe("/roles/select");
  });
});

describe("the in-page anchors on /roles", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/");
  });

  it("scrolls Join the team and Start a venture down the page, focuses the section's heading and keeps the address", () => {
    window.history.replaceState(null, "", "/roles");
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element, opts?: ScrollIntoViewOptions | boolean) {
      scrolled.push(`${this.id}:${typeof opts === "object" ? opts.behavior : ""}`);
    } as typeof Element.prototype.scrollIntoView;
    render(
      <>
        <ContributorRoutes variant="tiles" />
        <section id="founding-team">
          <h1 data-section-focus="" tabIndex={-1}>Join the founding team</h1>
        </section>
        <section id="open-ventures">
          <h2 data-section-focus="" tabIndex={-1}>Open ventures</h2>
        </section>
      </>,
    );
    const team = document.querySelector('[data-route-door="team"]') as HTMLAnchorElement;
    expect(team.getAttribute("href")).toBe("#founding-team");
    fireEvent.click(team);
    expect(scrolled).toEqual(["founding-team:smooth"]);
    expect(document.activeElement?.textContent).toBe("Join the founding team");
    expect(window.location.pathname + window.location.hash).toBe("/roles#founding-team");
    fireEvent.click(document.querySelector('[data-route-door="venture"]') as HTMLElement);
    expect(scrolled[1]).toBe("open-ventures:smooth");
    expect(document.activeElement?.textContent).toBe("Open ventures");
    // Partner and quest still leave for their own pages.
    expect(document.querySelector('[data-route-door="partner"]')?.getAttribute("href")).toBe("/partner");
  });

  it("scrolls at once when the reader asks for less motion, and focuses a section with no marked heading", () => {
    window.history.replaceState(null, "", "/roles");
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
    const seen: unknown[] = [];
    Element.prototype.scrollIntoView = function (opts?: ScrollIntoViewOptions | boolean) {
      seen.push(typeof opts === "object" ? opts.behavior : opts);
    } as typeof Element.prototype.scrollIntoView;
    render(
      <>
        <ContributorRoutes variant="tiles" />
        <section id="founding-team" />
      </>,
    );
    fireEvent.click(document.querySelector('[data-route-door="team"]') as HTMLElement);
    expect(seen).toEqual(["auto"]);
    expect(document.activeElement?.id).toBe("founding-team");
    window.matchMedia = mm;
  });
});

describe("the top of /roles, where the reader is already on the team's page", () => {
  it("puts the investor's door to the cap table first, in place of Join the Core Team (the lead, 26 Nov 2026)", () => {
    investorShown = true;
    render(<FourWaysSection />);
    const doors = Array.from(document.querySelectorAll("[data-route-door]"));
    expect(doors.map((a) => a.getAttribute("data-route-door"))).toEqual(["investor", "venture", "partner", "quest"]);
    expect(screen.getByRole("link", { name: /Join the cap table/ }).getAttribute("href")).toBe("/investor");
    expect(screen.queryByRole("link", { name: /Join the Core Team/ })).toBeNull();
  });

  it("keeps Join the Core Team when the village switched its investor page off", () => {
    render(<FourWaysSection />);
    const doors = Array.from(document.querySelectorAll("[data-route-door]"));
    expect(doors.map((a) => a.getAttribute("data-route-door"))).toEqual(["team", "venture", "partner", "quest"]);
  });
});
