// @vitest-environment jsdom
/** The delete panel and the departure page say what stays while an address is not confirmed, and offer the letter that confirms it. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import AddressNotConfirmed from "./AddressNotConfirmed";

vi.mock("@/lib/gameApi", () => ({ authToken: () => "tok-member" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const answering = (addressToConfirm: string | null) =>
  vi.fn(async (url: string) =>
    new Response(JSON.stringify(url === "/api/profile/leaving-notices" ? { notices: [], addressToConfirm } : { success: true, emailed: true }), { status: 200 }),
  );

describe("an address not confirmed yet", () => {
  it("is named before the account closes, with the button that confirms it", async () => {
    const f = answering("ana@example.test");
    vi.stubGlobal("fetch", f);
    render(<AddressNotConfirmed />);
    expect(await screen.findByText("ana@example.test")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send a confirmation email" }));
    expect((await screen.findByRole("status")).textContent).toContain("Open the link in that email");
    expect(f.mock.calls.map((c) => c[0])).toContain("/api/auth/verify-email/send");
  });

  it("says nothing to a member whose address counts already", async () => {
    const f = answering(null);
    vi.stubGlobal("fetch", f);
    const { container } = render(<AddressNotConfirmed />);
    await vi.waitFor(() => expect(f).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(container.textContent).toBe("");
  });

  it("reads nothing while the panel is shut", () => {
    const f = answering("ana@example.test");
    vi.stubGlobal("fetch", f);
    render(<AddressNotConfirmed open={false} />);
    expect(f).not.toHaveBeenCalled();
  });
});
