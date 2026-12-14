// @vitest-environment jsdom
/**
 * "Hear when a role opens" (the lead, 19 Nov 2026): each coming-soon card has its anchor and the approved notice,
 * "Join the waitlist" opens the form, and `#waitlist-<id>` opens that role's form on arrival. Since 21 Nov 2026 the
 * group is "Upcoming roles", the third on /roles, each card its own framed panel.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ComingSoonRoles from "./ComingSoonRoles";

vi.mock("@/lib/natureArt", () => ({ useRoleArt: () => (id: string | null | undefined) => (id ? `/images/nature/${id}.webp` : null) }));

const ROLES = [{ id: "garden", name: "Garden Steward", aim: "Grow food" }, { id: "kitchen", name: "Kitchen Steward" }];

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/roles");
  vi.unstubAllGlobals();
});

describe("the coming-soon roles", () => {
  it("draws each card with its anchor and the notice, in its own frame, and opens the form on Join the waitlist", async () => {
    render(<ComingSoonRoles roles={ROLES} />);
    expect(screen.getByRole("heading", { level: 2, name: "Upcoming roles (2)" })).toBeTruthy();
    const garden = document.getElementById("role-garden") as HTMLElement;
    expect(garden.textContent).toContain("This role is not open yet, and the card may change before it opens.");
    // One framed panel per role (the lead, 21 Nov 2026).
    expect(garden.className).toContain("rounded-2xl");
    expect(garden.className).toContain("border");
    expect(garden.className).toContain("shadow-sm");
    expect(garden.querySelector('[data-apply-early="garden"]')?.getAttribute("href")).toBe("/propose-a-role?role=garden&early=1");
    // "Apply early" alone on the button, the role is on the card; a screen reader still hears which role (the lead, 21 Nov 2026).
    const early = garden.querySelector('[data-apply-early="garden"]') as HTMLElement;
    expect(early.textContent).toBe("Make an early proposal: Garden Steward");
    expect(early.querySelector(".sr-only")?.textContent).toBe(": Garden Steward");
    expect(within(garden).getByRole("link", { name: "Make an early proposal: Garden Steward" })).toBe(early);
    // The two cards in a row stretch to one height, with their buttons along the bottom.
    expect(document.querySelector("[data-soon-grid]")?.className).not.toContain("items-start");
    expect(early.parentElement?.className).toContain("mt-auto");
    expect(within(document.getElementById("role-kitchen") as HTMLElement).getByRole("button", { name: "Join the waitlist: Kitchen Steward" })).toBeTruthy();
    expect(document.querySelector("[data-waitlist-form]")).toBeNull();
    fireEvent.click(document.querySelector('[data-waitlist-open="kitchen"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector("[data-waitlist-form]")).toBeTruthy());
    expect((screen.getByLabelText("Kitchen Steward") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Garden Steward") as HTMLInputElement).checked).toBe(false);
  });

  it("opens the named role's form from the hash with the consent tick TICKED, and promises the letter the card promised (the lead, 10 Dec 2026)", async () => {
    window.history.replaceState(null, "", "/roles#waitlist-garden");
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ComingSoonRoles roles={ROLES} />);
    await waitFor(() => expect(document.querySelector("[data-waitlist-form]")).toBeTruthy());
    expect((screen.getByLabelText("Garden Steward") as HTMLInputElement).checked).toBe(true);
    // Joining the waitlist is the consent: the tick starts ticked.
    const tick = screen.getByLabelText(/Yes, write to me about this role/) as HTMLInputElement;
    expect(tick.checked).toBe(true);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ben@example.org" } });
    fireEvent.click(screen.getByRole("button", { name: "Notify me" }));
    await waitFor(() => expect(document.querySelector("[data-waitlist-done]")?.textContent).toBe("Thank you. Your details are saved. We will write when the role opens."));
    expect(JSON.parse(String((fetchMock.mock.calls[0] as any)[1].body))).toEqual({ email: "ben@example.org", whatsapp: "", roleIds: ["garden"], consent: true, locale: "en" });
  });

  it("a person who unticks the box still joins, sends consent false, and is told plainly no letter comes", async () => {
    window.history.replaceState(null, "", "/roles#waitlist-garden");
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ComingSoonRoles roles={ROLES} />);
    await waitFor(() => expect(document.querySelector("[data-waitlist-form]")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.org" } });
    const tick = screen.getByLabelText(/Yes, write to me about this role/) as HTMLInputElement;
    fireEvent.click(tick);
    expect(tick.checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Notify me" }));
    await waitFor(() => expect(document.querySelector("[data-waitlist-done]")).toBeTruthy());
    expect(document.querySelector("[data-waitlist-done]")?.textContent).toBe("Thank you. Your details are saved. You unticked the box, so we will not write to you, even when the role opens.");
    expect(JSON.parse(String((fetchMock.mock.calls[0] as any)[1].body)).consent).toBe(false);
  });

  it("trades the full-height painting strip for a 3:4 portrait beside the name once the waitlist opens", async () => {
    render(<ComingSoonRoles roles={ROLES} />);
    const kitchen = document.getElementById("role-kitchen") as HTMLElement;
    const strip = kitchen.querySelector("[data-role-art]") as HTMLImageElement;
    expect(strip.className).toContain("absolute inset-0");
    fireEvent.click(kitchen.querySelector('[data-waitlist-open="kitchen"]') as HTMLElement);
    await waitFor(() => expect(kitchen.querySelector("[data-waitlist-form]")).toBeTruthy());
    const art = kitchen.querySelectorAll("[data-role-art]");
    expect(art).toHaveLength(1);
    expect(art[0]!.className).toContain("aspect-[3/4]");
    expect(art[0]!.className).not.toContain("absolute");
    // The closed panel beside it keeps its strip.
    expect((document.getElementById("role-garden") as HTMLElement).querySelector("[data-role-art]")!.className).toContain("absolute inset-0");
  });
});
