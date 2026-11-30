// @vitest-environment jsdom
/**
 * /partner is an old address (Rye, 30 Nov 2026: one intake, /work-with-us). It redirects while the village serves that
 * page, and keeps the partner questions when the village has switched it off, so no way to propose is taken away.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

const shown = vi.hoisted(() => ({ on: true }));
const redirected = vi.hoisted(() => ({ to: null as string | null }));
vi.mock("wouter", () => ({ Redirect: ({ to }: { to: string }) => { redirected.to = to; return null; }, Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/gameApi", () => ({ useGameConfig: () => ({ project: { name: "Riverbend" } }) }));
vi.mock("@/lib/brochure", () => ({ useStoryPageShown: () => () => shown.on }));
vi.mock("@/lib/proposals", () => ({ sendProposal: async () => ({ ok: true, idea: null }) }));

import Partner from "./Partner";

afterEach(() => { cleanup(); redirected.to = null; shown.on = true; });

describe("/partner, the old address", () => {
  it("redirects to the intake set up for a partner while the village serves /work-with-us", () => {
    render(<Partner />);
    expect(redirected.to).toBe("/work-with-us?kind=partner");
    expect(document.querySelector("[data-partner-form]")).toBeNull();
  });

  it("CONTROL: keeps the partner questions on its own address when /work-with-us is switched off", () => {
    shown.on = false;
    render(<Partner />);
    expect(redirected.to).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Become a partner" })).toBeTruthy();
    expect(document.querySelector("[data-partner-form]")).toBeTruthy();
  });
});
