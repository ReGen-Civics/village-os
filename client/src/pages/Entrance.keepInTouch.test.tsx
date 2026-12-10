// @vitest-environment jsdom
/**
 * THE KEEP-IN-TOUCH YES IS AN EXPLICIT "EMAIL ME" (QA, 9 Dec 2026; the lead, 10 Dec 2026). A QA visitor who never
 * ticked a newsletter box read "Updates and opportunities by email: You said yes" on their visitor profile. The
 * only writers of that answer are this step's two buttons and the profile's own; this step blocks the way on
 * until one is pressed, and its question never said email. It now does, in the question and on the yes, and the
 * words stored with the answer are the question as shown. Drawing the step records nothing.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <main id="main">{children}</main> }));
vi.mock("@/hooks/useVillageName", () => ({ useVillageName: () => "Hollow Oak" }));
vi.mock("@/lib/gameApi", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useVillageLinks: () => ({ siteUrl: "", eventsUrl: "", contactEmail: "", mailTo: () => "" }),
}));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ default: () => null }));

import { KeepInTouch } from "./Entrance";

let sent: Array<{ url: string; body: any }>;
const assign = vi.fn();

beforeEach(() => {
  sent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }),
  );
  vi.stubGlobal("location", { ...window.location, assign });
  vi.stubGlobal("scrollTo", () => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  assign.mockReset();
});

describe("the keep-in-touch step", () => {
  it("asks about email in so many words, and drawing it records nothing", () => {
    render(<KeepInTouch village="Hollow Oak" goTo="/roles" />);
    expect(screen.getByRole("heading").textContent).toBe("Do you want us to email you updates, and news of opportunities from Hollow Oak?");
    expect(screen.getByRole("button", { name: "Yes, email me" })).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it("a press of Yes, email me records yes with the question as shown, then goes on", async () => {
    render(<KeepInTouch village="Hollow Oak" goTo="/roles" />);
    fireEvent.click(screen.getByRole("button", { name: "Yes, email me" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/roles"));
    expect(sent).toEqual([{ url: "/api/entrance/updates", body: { answer: "yes", words: "Do you want us to email you updates, and news of opportunities from Hollow Oak?" } }]);
  });

  it("a press of No records no, and goes on the same way", async () => {
    render(<KeepInTouch village="Hollow Oak" goTo="/roles" />);
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/roles"));
    expect(sent.map((s) => s.body.answer)).toEqual(["no"]);
  });
});
