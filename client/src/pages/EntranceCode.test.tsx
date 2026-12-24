// @vitest-environment jsdom
/**
 * The code step leads back to the page they were opening, a saved application's private link included: its address
 * carries `#resume=`, and a browser that is already on that page would load nothing (pages/Entrance.tsx, `openAfresh`).
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <main id="main">{children}</main> }));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ default: () => null }));

import EntranceCode from "./EntranceCode";

const LINK = `/propose-a-role#resume=${"a".repeat(43)}`;
const assign = vi.fn();
const reload = vi.fn();

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  assign.mockReset();
  reload.mockReset();
});

async function type(next: string, answer: { ok: boolean }) {
  vi.stubGlobal("scrollTo", () => {});
  vi.stubGlobal("location", { ...window.location, href: `http://localhost:3000${LINK}`, assign, reload });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(answer.ok ? { ok: true } : { message: "That code is not right." }), { status: answer.ok ? 200 : 400 })));
  render(<EntranceCode sentTo="ana@example.org" next={next} onChangeEmail={() => {}} />);
  fireEvent.change(screen.getByLabelText("Your code"), { target: { value: "123 456" } });
  fireEvent.click(screen.getByRole("button", { name: "Keep exploring" }));
}

it("a right code loads the saved application's own link again", async () => {
  await type(LINK, { ok: true });
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  expect(assign).toHaveBeenCalledWith(LINK);
});

it("a right code goes on to any other page once", async () => {
  await type("/circles", { ok: true });
  await waitFor(() => expect(assign).toHaveBeenCalledWith("/circles"));
  expect(reload).not.toHaveBeenCalled();
});

it("a wrong code stays where it is and says so", async () => {
  await type(LINK, { ok: false });
  expect((await screen.findByRole("alert")).textContent).toBe("That code is not right.");
  expect(assign).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
});
