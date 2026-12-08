// @vitest-environment jsdom
/**
 * THE NEXT ACT'S WORDS SAY WHERE IT GOES. A visitor whose proposal is in review is sent to their own list of
 * applications (shared/yourPath.ts, VISITOR_APPLICATIONS_PATH), never to /quests, a member's page; the button
 * that takes them there must not say "Open the quests".
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { VISITOR_APPLICATIONS_PATH } from "@shared/yourPath";

vi.mock("wouter", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLocation: () => ["/path", () => {}],
}));

import NextAct from "./NextAct";

beforeEach(() => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const act = () => document.querySelector("[data-next-act]") as HTMLAnchorElement;

describe("the next act's words", () => {
  it("sends a visitor in review to follow their proposal, in those words", () => {
    render(<NextAct state="in-review" href={VISITOR_APPLICATIONS_PATH} />);
    expect(act().getAttribute("href")).toBe(VISITOR_APPLICATIONS_PATH);
    expect(act().textContent).toContain("Follow your proposal");
    expect(act().textContent).not.toContain("quests");
  });

  it("keeps a member in review on the quests", () => {
    render(<NextAct state="in-review" href="/quests" />);
    expect(act().getAttribute("href")).toBe("/quests");
    expect(act().textContent).toContain("Open the quests");
  });
});
