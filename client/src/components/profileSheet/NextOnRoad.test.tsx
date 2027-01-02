// @vitest-environment jsdom
/**
 * YOUR NEXT STEP ON TODAY: the path's one step, said once, when it is the reader's own to take, with a door to the
 * Road. An applicant's step is their application card's, so it draws nothing there.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { visitorFacts, yourPathAll, type PathFacts } from "@shared/yourPath";

vi.mock("wouter", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLocation: () => ["/profile", () => {}],
}));

import NextOnRoad from "./NextOnRoad";
import type { PathView } from "@/lib/usePath";

i18n.load("en", {});
i18n.activate("en");

const NOW = new Date("2026-11-11T18:00:00Z");
const view = (over: Partial<PathFacts>): PathView => {
  const all = yourPathAll({
    ...visitorFacts(NOW, "UTC"),
    person: { kind: "account", role: "user", founderPowerStands: false, proposals: [] },
    member: { trained: false, joining: "unsigned", claims: [], budget: { remaining: 100, total: 100 } },
    commitment: "Love Letter",
    ...over,
  });
  return { ...all[0], today: "2026-11-11", also: all.slice(1), dates: {}, visitor: false };
};
const draw = (path: PathView | null, onRoad = () => {}) =>
  render(
    <I18nProvider i18n={i18n}>
      <NextOnRoad path={path} onRoad={onRoad} />
    </I18nProvider>,
  );

beforeEach(() => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("your next step on Today", () => {
  it("says the reader's own step once, with the path's button and a door to the Road", () => {
    const path = view({});
    expect(path.whose).toBe("yours");
    const roads: number[] = [];
    draw(path, () => roads.push(1));
    expect(screen.getByText("Your next step")).toBeTruthy();
    expect(document.querySelector("[data-next-act]")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "See your road" }));
    expect(roads).toEqual([1]);
  });

  it("stands above the plate below the two-column width and beside it from lg up, each with its own heading", () => {
    const path = view({});
    render(
      <I18nProvider i18n={i18n}>
        <NextOnRoad path={path} onRoad={() => {}} place="phone" />
        <NextOnRoad path={path} onRoad={() => {}} />
      </I18nProvider>,
    );
    const phone = document.querySelector('[data-place="phone"]')!;
    const wide = document.querySelector('[data-place="wide"]')!;
    expect(phone.className).toContain("lg:hidden");
    expect(wide.className).toContain("hidden lg:block");
    expect(phone.getAttribute("aria-labelledby")).not.toBe(wide.getAttribute("aria-labelledby"));
    expect(document.getElementById(phone.getAttribute("aria-labelledby")!)).toBeTruthy();
    expect(document.getElementById(wide.getAttribute("aria-labelledby")!)).toBeTruthy();
  });

  it("draws nothing with no path, or with a step that is not the reader's", () => {
    draw(null);
    expect(document.querySelector("[data-next-on-road]")).toBeNull();
    cleanup();
    draw({ ...view({}), whose: "ours" });
    expect(document.querySelector("[data-next-on-road]")).toBeNull();
  });

  it("says on the first day who welcomes them, and what is theirs to do after", () => {
    draw(
      view({
        onboarding: {
          title: "Our first 14 days", dueOn: "2026-11-24",
          next: { title: "A welcome from the Welcomers", dueOn: "2026-11-11", day: 1, with: "Wren" },
          then: { title: "Talk through the tools", dueOn: "2026-11-13", day: 3 },
        },
      }),
    );
    expect(screen.getByRole("heading", { name: "A welcome from the Welcomers" })).toBeTruthy();
    expect(screen.getByText("Our move")).toBeTruthy();
    expect(screen.queryByText("Your next step")).toBeNull();
    expect(document.querySelector("[data-path-after]")?.textContent).toBe("With Wren today, day 1 of our first 14 days. Then, by Friday: Talk through the tools.");
    expect(document.querySelector("[data-next-act]")?.getAttribute("href")).toBe("#onboarding");
  });

  it("leaves an applicant's step to their application card", () => {
    const path = view({});
    draw({ ...path, step: { ...path.step, href: "/application-status/op-1" } });
    expect(document.querySelector("[data-next-on-road]")).toBeNull();
  });
});
