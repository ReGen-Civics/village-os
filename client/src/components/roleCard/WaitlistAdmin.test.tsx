// @vitest-environment jsdom
/** The admins' waitlist on /roles: its one press was the height of its words, 24px (22 Dec 2026; the rule is 44px). */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import WaitlistAdmin from "./WaitlistAdmin";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("opens from a target 44px tall: a 24px line with 10px above and below", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ rows: [] }), { status: 200 })));
  render(<WaitlistAdmin />);
  const press = (await screen.findByText("Waitlist for coming-soon roles (0)")).closest("summary") as HTMLElement;
  expect(press.className).toMatch(/(^| )py-2\.5( |$)/);
});
